from collections import defaultdict
from collections.abc import Callable, Sequence
from datetime import UTC, date, datetime, timedelta
from functools import partial
from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict
from sigaa_client import (
    AuthenticationFailed,
    ClassroomPost,
    DashboardPost,
    MaterialKind,
    PostType,
)
from sqlalchemy.ext.asyncio import AsyncSession

from api import academic_calendar
from api.cache import Freshness, freshness
from api.db.models import ClassroomPosts, OwnLink, User
from api.logger import log_parse_error
from api.modules.classrooms.posts_repository import PostsRepository
from api.modules.classrooms.repository import ClassroomRepository
from api.modules.classrooms.service import (
    ClassroomServiceDep,
    ParticipantClassroom,
    to_classroom,
)
from api.modules.me.repository import UserRepository
from api.modules.oauth.scopes import Scope
from api.sync import Cached, Context, Item, Sync, SyncDep
from api.sync.engine import GONE_ERRORS, ORIGIN_ERRORS

POSTS_LIST_TTL = timedelta(hours=24)
DASHBOARD_TTL = timedelta(hours=1)
FEED_NEWS_LIMIT = 5


def posts_freshness(link: OwnLink, synced_at: datetime | None) -> Freshness:
    # Listas históricas não vencem.
    return freshness(synced_at, POSTS_LIST_TTL if link.row.current else None)


def dashboard_freshness(synced_at: datetime | None) -> Freshness:
    return freshness(synced_at, DASHBOARD_TTL)


def is_assessment(post_id: str) -> bool:
    return post_id.startswith("assessment:")


def post_detail_freshness(
    link: OwnLink, post_id: str, synced_at: datetime | None
) -> Freshness:
    # Avaliações mudam de data e seguem a validade da lista; o resto não muda.
    if is_assessment(post_id):
        return posts_freshness(link, synced_at)
    return Freshness.FRESH


class FeedPost(BaseModel):
    model_config = ConfigDict(frozen=True)

    classroom: ParticipantClassroom
    post: ClassroomPost


class PostsFeed(BaseModel):
    """Notícias recentes e as próximas avaliações."""

    items: list[FeedPost]
    updating: bool


class CalendarPost(BaseModel):
    """Avaliação ou tarefa com data para o calendário."""

    model_config = ConfigDict(frozen=True)

    id: str
    type: PostType
    material_kind: MaterialKind | None = None
    title: str
    starts_on: date | None = None
    ends_on: date | None = None


class CalendarPosts(BaseModel):
    items: dict[UUID, list[CalendarPost]]
    updating: bool


async def sync_posts(
    ctx: Context[OwnLink], *, home: Sequence[DashboardPost] = ()
) -> None:
    link = ctx.target
    posts = await ctx.client.classrooms.list_classroom_posts(
        link.front_end_id, allow_empty_panel=ctx.sync.retry
    )
    if home:
        deadlines = {
            task.id: task.model_copy(update={"ends_on": activity.ends_on})
            for task, activity in _task_pairs(posts, home)
            if task.ends_on is None and activity.ends_on is not None
        }
        posts = [deadlines.get(post.id, post) for post in posts]
    await ctx.sync.db.write(
        lambda session: PostsRepository(session).save_list(
            link.row.classroom_id,
            posts,
            datetime.now(UTC),
            refresh=ctx.refresh,
        )
    )


def _unique_by[T](posts: Sequence[T], key: Callable[[T], str | None]) -> dict[str, T]:
    groups = defaultdict(list)
    for post in posts:
        if value := key(post):
            groups[value].append(post)
    return {key: group[0] for key, group in groups.items() if len(group) == 1}


def _task_pairs[T: ClassroomPost | ClassroomPosts](
    posts: Sequence[T], home: Sequence[DashboardPost]
) -> list[tuple[T, DashboardPost]]:
    tasks = [
        post
        for post in posts
        if post.type == PostType.MATERIAL and post.material_kind == MaterialKind.ACTION
    ]
    activities = [post for post in home if post.type == PostType.MATERIAL]
    tasks_by_id = _unique_by(tasks, lambda post: post.sigaa_id)
    activities_by_id = _unique_by(activities, lambda post: post.sigaa_id)
    paired_ids = tasks_by_id.keys() & activities_by_id.keys()

    def title(post: ClassroomPost | ClassroomPosts | DashboardPost) -> str:
        return " ".join(post.title.split()).casefold()

    tasks_by_title = _unique_by(
        [task for task in tasks if task.sigaa_id not in paired_ids], title
    )
    activities_by_title = _unique_by(
        [post for post in activities if post.sigaa_id not in paired_ids], title
    )
    return [(tasks_by_id[key], activities_by_id[key]) for key in paired_ids] + [
        (task, activity)
        for key, task in tasks_by_title.items()
        if (activity := activities_by_title.get(key)) is not None
        and not (task.sigaa_id and activity.sigaa_id)
    ]


async def sync_dashboard_posts(ctx: Context[None]) -> None:
    """Lê a home e relê só as turmas atuais com notícia, avaliação ou tarefa fora do cache."""
    await _sync_dashboard(ctx, sync_stale=False)


async def sync_calendar_posts(ctx: Context[None]) -> None:
    """Lê a home e atualiza, na mesma sessão, as turmas atuais com novidade ou vencidas."""
    await _sync_dashboard(ctx, sync_stale=True)


async def _sync_dashboard(ctx: Context[None], *, sync_stale: bool) -> None:
    failed: Exception | None = None
    home: Sequence[DashboardPost] = ()
    try:
        home = await ctx.client.classrooms.list_dashboard_posts()
    except AuthenticationFailed:
        raise
    except ORIGIN_ERRORS as error:
        log_parse_error(error)
        if not sync_stale:
            raise
        failed = error
    user, links = await ctx.sync.db.read(partial(_account_links, ctx.sync.registration))
    if user is None:
        if failed is not None:
            raise failed
        return
    current = {
        link.row.classroom.sigaa_id: link
        for link in links
        if link.row.current and link.row.classroom.sigaa_id is not None
    }
    cached = await ctx.sync.db.read(
        lambda session: PostsRepository(session).dashboard_posts(
            [link.row.classroom_id for link in current.values()]
        )
    )
    cached_by_classroom: dict[UUID, list[ClassroomPosts]] = defaultdict(list)
    for post in cached:
        cached_by_classroom[post.classroom_id].append(post)
    home_by_classroom: dict[int, list[DashboardPost]] = defaultdict(list)
    for post in home:
        if (sigaa_id := post.classroom_sigaa_id) is not None:
            home_by_classroom[sigaa_id].append(post)

    attempted: set[UUID] = set()

    async def sync_one(link: OwnLink, activities: Sequence[DashboardPost] = ()) -> None:
        nonlocal failed
        attempted.add(link.row.classroom_id)
        try:
            await sync_posts(
                Context(ctx.client, ctx.sync, link, ctx.refresh), home=activities
            )
        except AuthenticationFailed:
            raise
        except GONE_ERRORS:
            return
        except ORIGIN_ERRORS as error:
            log_parse_error(error)
            failed = error

    for sigaa_id, activities in home_by_classroom.items():
        link = current.get(sigaa_id)
        if link is None or not _dashboard_changed(
            activities, cached_by_classroom[link.row.classroom_id]
        ):
            continue
        await sync_one(link, activities)
    if sync_stale:
        for link in current.values():
            if (
                link.row.classroom_id not in attempted
                and posts_freshness(link, link.row.classroom.posts_synced_at)
                is Freshness.STALE
            ):
                await sync_one(link)
    if failed is not None:
        raise failed
    await ctx.sync.db.write(partial(_mark_dashboard_synced, user.id))


async def _account_links(
    registration: str, session: AsyncSession
) -> tuple[User | None, list[OwnLink]]:
    user = await UserRepository(session).get_by_registration(registration)
    if user is None:
        return None, []
    return user, await ClassroomRepository(session).list_by_user_id(user.id)


def _dashboard_changed(
    home: Sequence[DashboardPost], cached: Sequence[ClassroomPosts]
) -> bool:
    def event(
        post: DashboardPost | ClassroomPosts,
    ) -> tuple[PostType, str, date | None]:
        day = post.published_on if post.type == PostType.NEWS else post.starts_on
        return post.type, post.title, day

    events = {event(post) for post in cached if post.type != PostType.MATERIAL}
    tasks = {
        post for task, post in _task_pairs(cached, home) if task.ends_on == post.ends_on
    }
    return any(
        post not in tasks
        if post.type == PostType.MATERIAL
        else event(post) not in events
        for post in home
    )


async def _mark_dashboard_synced(user_id: UUID, session: AsyncSession) -> None:
    user = await session.get_one(User, user_id)
    user.dashboard_synced_at = datetime.now(UTC)


async def sync_news_content(ctx: Context[Item]) -> None:
    link, news_id = ctx.target.link, ctx.target.id
    content = await ctx.client.classrooms.get_classroom_news(link.front_end_id, news_id)
    await ctx.sync.db.write(
        lambda session: PostsRepository(session).save_content(
            link.row.classroom_id, content, datetime.now(UTC)
        )
    )


async def calendar_posts(sync: Sync, classroom_ids: set[UUID]) -> CalendarPosts:
    async def load(session: AsyncSession) -> CalendarPosts:
        user, links = await _account_links(sync.registration, session)
        by_id = {
            link.row.classroom_id: link
            for link in links
            if link.row.classroom_id in classroom_ids
        }
        if user is None or not by_id:
            return CalendarPosts(items={}, updating=False)
        if any(not link.row.current for link in by_id.values()):
            sync.access.require(Scope.HISTORY)

        items: dict[UUID, list[CalendarPost]] = {
            classroom_id: []
            for classroom_id, link in by_id.items()
            if link.row.classroom.posts_synced_at is not None
        }
        for item in await PostsRepository(session).calendar_posts(by_id.keys()):
            items.setdefault(item.classroom_id, []).append(
                CalendarPost(
                    id=item.source_id,
                    type=item.type,
                    material_kind=item.material_kind,
                    title=item.title,
                    starts_on=item.starts_on,
                    ends_on=item.ends_on,
                )
            )

        dashboard_stale = (
            any(link.row.current for link in by_id.values())
            and dashboard_freshness(user.dashboard_synced_at) is Freshness.STALE
        )
        updating = dashboard_stale
        if dashboard_stale:
            sync.schedule(sync_calendar_posts, None)
        for link in by_id.values():
            if (not link.row.current or not dashboard_stale) and posts_freshness(
                link, link.row.classroom.posts_synced_at
            ) is Freshness.STALE:
                sync.schedule(sync_posts, link)
                updating = True
        return CalendarPosts(items=items, updating=updating)

    return await sync.db.read(load)


class ClassroomPostsService:
    def __init__(self, sync: SyncDep, classrooms: ClassroomServiceDep) -> None:
        self._sync = sync
        self._classrooms = classrooms

    async def latest_posts(self) -> PostsFeed:
        """O conteúdo de cada notícia segue sob demanda, por `get_post`."""
        links = await self._classrooms.list_links()
        if not links:
            return PostsFeed(items=[], updating=False)
        by_id = {link.row.classroom_id: link for link in links}
        user_id = links[0].row.user_id
        curriculum = await self._classrooms.curriculum()

        async def load(
            session: AsyncSession,
        ) -> tuple[list[FeedPost], datetime | None]:
            posts = await PostsRepository(session).latest_feed(
                by_id.keys(), academic_calendar.today(), FEED_NEWS_LIMIT
            )
            user = await session.get_one(User, user_id)
            items = [
                FeedPost(
                    classroom=to_classroom(by_id[post.classroom_id], curriculum),
                    post=_to_post(
                        post,
                        by_id[post.classroom_id].row.classroom.sigaa_id,
                        detail=True,
                    ),
                )
                for post in posts
            ]
            return items, user.dashboard_synced_at

        items, dashboard_synced_at = await self._sync.db.read(load)
        updating = (
            any(link.row.current for link in links)
            and dashboard_freshness(dashboard_synced_at) is Freshness.STALE
        )
        if updating:
            self._sync.schedule(sync_dashboard_posts, None)
        return PostsFeed(items=items, updating=updating)

    async def list_posts(self, classroom_id: str) -> list[ClassroomPost]:
        link = await self._classrooms.get_link(classroom_id)

        async def load(session: AsyncSession) -> Cached[list[ClassroomPost]] | None:
            classroom = await ClassroomRepository(session).get(link.row.classroom_id)
            if classroom is None or classroom.posts_synced_at is None:
                return None
            posts = await PostsRepository(session).list_by_classroom(
                link.row.classroom_id
            )
            return Cached(
                [_to_post(item, classroom.sigaa_id) for item in posts],
                classroom.posts_synced_at,
                posts_freshness(link, classroom.posts_synced_at),
            )

        return await self._sync.resolve(sync_posts, link, load)

    async def get_post(self, classroom_id: str, post_id: str) -> ClassroomPost:
        link = await self._classrooms.get_link(classroom_id)

        def view(item: ClassroomPosts) -> ClassroomPost:
            return _to_post(item, link.row.classroom.sigaa_id, detail=True)

        async def load_news(session: AsyncSession) -> Cached[ClassroomPost] | None:
            item = await PostsRepository(session).get(link.row.classroom_id, post_id)
            if item is None or item.content_synced_at is None:
                return None
            return Cached(
                view(item),
                item.content_synced_at,
                post_detail_freshness(link, post_id, item.content_synced_at),
            )

        if post_id.startswith("news:"):
            news_id = int(post_id.removeprefix("news:"))
            return await self._sync.resolve(
                sync_news_content, Item(link, news_id), load_news, immutable=True
            )

        assessment = is_assessment(post_id)

        async def load(session: AsyncSession) -> Cached[ClassroomPost] | None:
            classroom = await ClassroomRepository(session).get(link.row.classroom_id)
            if classroom is None or classroom.posts_synced_at is None:
                return None
            item = await PostsRepository(session).get(link.row.classroom_id, post_id)
            if item is None:
                raise HTTPException(404, "Classroom post not found")
            synced_at = (
                classroom.posts_synced_at
                if assessment
                else item.content_synced_at or classroom.posts_synced_at
            )
            return Cached(
                view(item),
                synced_at,
                post_detail_freshness(link, post_id, synced_at),
            )

        return await self._sync.resolve(
            sync_posts, link, load, immutable=not assessment
        )


def _to_post(
    item: ClassroomPosts,
    classroom_sigaa_id: int | None,
    *,
    detail: bool = False,
) -> ClassroomPost:
    include_content = detail or item.type != PostType.NEWS
    return ClassroomPost(
        id=item.source_id,
        type=item.type,
        sigaa_id=item.sigaa_id,
        classroom_sigaa_id=classroom_sigaa_id,
        topic_id=item.topic_id,
        title=item.title,
        published_on=item.published_on,
        published_at=item.published_at if include_content else None,
        content=item.content if include_content else None,
        starts_on=item.starts_on,
        ends_on=item.ends_on,
        starts_at=item.starts_at,
        time_label=item.time_label,
        url=item.url,
        material_kind=item.material_kind,
        attachments=tuple(item.attachments) if include_content else (),
    )


ClassroomPostsServiceDep = Annotated[ClassroomPostsService, Depends()]
