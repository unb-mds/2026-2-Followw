import re
from collections.abc import Collection, Sequence
from datetime import date, datetime
from uuid import UUID

import sigaa_client
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from api.db.models import Classroom, ClassroomPosts

_TOPIC_DEADLINE_RE = re.compile(r"finaliza em\s+\d{2}/\d{2}/\d{4}", re.IGNORECASE)


class PostsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def calendar_posts(
        self, classroom_ids: Collection[UUID]
    ) -> Sequence[ClassroomPosts]:
        return (
            await self._session.scalars(
                select(ClassroomPosts)
                .options(
                    load_only(
                        ClassroomPosts.classroom_id,
                        ClassroomPosts.source_id,
                        ClassroomPosts.type,
                        ClassroomPosts.material_kind,
                        ClassroomPosts.title,
                        ClassroomPosts.starts_on,
                        ClassroomPosts.ends_on,
                    )
                )
                .where(
                    ClassroomPosts.classroom_id.in_(classroom_ids),
                    or_(
                        and_(
                            ClassroomPosts.type == sigaa_client.PostType.ASSESSMENT,
                            ClassroomPosts.starts_on.is_not(None),
                        ),
                        and_(
                            ClassroomPosts.type == sigaa_client.PostType.MATERIAL,
                            ClassroomPosts.material_kind
                            == sigaa_client.MaterialKind.ACTION,
                            ClassroomPosts.ends_on.is_not(None),
                        ),
                    ),
                )
            )
        ).all()

    async def latest_feed(
        self, classroom_ids: Collection[UUID], today: date, news_limit: int
    ) -> list[ClassroomPosts]:
        """As `news_limit` notícias mais novas e todas as avaliações de hoje em diante."""
        published = func.coalesce(
            ClassroomPosts.published_at, ClassroomPosts.published_on
        )
        news = (
            select(ClassroomPosts)
            .where(
                ClassroomPosts.classroom_id.in_(classroom_ids),
                ClassroomPosts.type == sigaa_client.PostType.NEWS,
            )
            .order_by(
                published.desc().nulls_last(),
                ClassroomPosts.classroom_id,
                ClassroomPosts.source_id,
            )
            .limit(news_limit)
        )
        assessments = (
            select(ClassroomPosts)
            .where(
                ClassroomPosts.classroom_id.in_(classroom_ids),
                ClassroomPosts.type == sigaa_client.PostType.ASSESSMENT,
                ClassroomPosts.starts_on >= today,
            )
            .order_by(
                ClassroomPosts.starts_on,
                ClassroomPosts.starts_at.nulls_last(),
                ClassroomPosts.classroom_id,
                ClassroomPosts.source_id,
            )
        )
        return [
            *await self._session.scalars(news),
            *await self._session.scalars(assessments),
        ]

    async def list_by_classroom(
        self, classroom_id: UUID, *, for_update: bool = False
    ) -> list[ClassroomPosts]:
        stmt = (
            select(ClassroomPosts)
            .where(ClassroomPosts.classroom_id == classroom_id)
            .order_by(
                func.coalesce(
                    ClassroomPosts.published_on,
                    ClassroomPosts.starts_on,
                    ClassroomPosts.ends_on,
                )
                .desc()
                .nulls_last(),
                ClassroomPosts.source_id.desc(),
            )
        )
        return list(
            await self._session.scalars(stmt.with_for_update() if for_update else stmt)
        )

    async def get(
        self, classroom_id: UUID, post_id: str, *, for_update: bool = False
    ) -> ClassroomPosts | None:
        stmt = select(ClassroomPosts).where(
            ClassroomPosts.classroom_id == classroom_id,
            ClassroomPosts.source_id == post_id,
        )
        return await self._session.scalar(
            stmt.with_for_update() if for_update else stmt
        )

    async def dashboard_posts(
        self, classroom_ids: Collection[UUID]
    ) -> Sequence[ClassroomPosts]:
        rows = await self._session.scalars(
            select(ClassroomPosts)
            .options(
                load_only(
                    ClassroomPosts.classroom_id,
                    ClassroomPosts.type,
                    ClassroomPosts.title,
                    ClassroomPosts.sigaa_id,
                    ClassroomPosts.material_kind,
                    ClassroomPosts.published_on,
                    ClassroomPosts.starts_on,
                    ClassroomPosts.ends_on,
                )
            )
            .where(
                ClassroomPosts.classroom_id.in_(classroom_ids),
                ClassroomPosts.type.in_(
                    [sigaa_client.PostType.NEWS, sigaa_client.PostType.ASSESSMENT]
                )
                | (
                    (ClassroomPosts.type == sigaa_client.PostType.MATERIAL)
                    & (ClassroomPosts.material_kind == sigaa_client.MaterialKind.ACTION)
                ),
            )
        )
        return rows.all()

    async def save_list(
        self,
        classroom_id: UUID,
        posts: Sequence[sigaa_client.ClassroomPost],
        synced_at: datetime,
        *,
        refresh: bool = False,
    ) -> None:
        existing = {
            item.source_id: item
            for item in await self.list_by_classroom(classroom_id, for_update=True)
        }
        # Salva os tópicos antes dos materiais que os referenciam.
        for has_topic in (False, True):
            for item in posts:
                if (item.topic_id is not None) != has_topic:
                    continue
                cached = existing.get(item.id)
                if cached is None:
                    cached = ClassroomPosts(
                        classroom_id=classroom_id, source_id=item.id
                    )
                    self._session.add(cached)
                    existing[item.id] = cached
                elif item.type == sigaa_client.PostType.NEWS:
                    # Notícia editada: o texto é buscado de novo na próxima abertura.
                    if (cached.title, cached.published_on) != (
                        item.title,
                        item.published_on,
                    ):
                        cached.content_synced_at = None
                elif (
                    cached.content_synced_at is not None
                    and not refresh
                    and item.type != sigaa_client.PostType.ASSESSMENT
                    and not (
                        item.type == sigaa_client.PostType.MATERIAL
                        and (item.ends_on is not None or cached.ends_on is not None)
                    )
                ):
                    continue
                cached.type = item.type
                cached.sigaa_id = item.sigaa_id
                cached.topic_id = item.topic_id
                cached.title = item.title
                cached.published_on = item.published_on
                if item.type != sigaa_client.PostType.NEWS:
                    self._save_content(cached, item, synced_at)
            await self._session.flush()
        # A lista pode estar vazia; posts antigos e seus conteúdos são preservados.
        classroom = await self._session.get_one(Classroom, classroom_id)
        classroom.posts_synced_at = synced_at
        await self._session.flush()

    async def save_content(
        self, classroom_id: UUID, news: sigaa_client.News, synced_at: datetime
    ) -> None:
        post = sigaa_client.ClassroomPost.from_news(news)
        cached = await self.get(classroom_id, post.id, for_update=True)
        if cached is None:
            cached = ClassroomPosts(classroom_id=classroom_id, source_id=post.id)
            self._session.add(cached)
        cached.type = post.type
        cached.sigaa_id = post.sigaa_id
        cached.title = post.title
        cached.published_on = post.published_on
        self._save_content(cached, post, synced_at)
        await self._session.flush()

    @staticmethod
    def _save_content(
        cached: ClassroomPosts, post: sigaa_client.ClassroomPost, synced_at: datetime
    ) -> None:
        cached.published_at = post.published_at
        # Prazo vindo só da home (sem data/período no tópico anterior) é preservado em releituras comuns.
        had_topic_deadline = cached.starts_on is not None or bool(
            cached.content and _TOPIC_DEADLINE_RE.search(cached.content)
        )
        preserve_home_deadline = (
            post.material_kind
            == cached.material_kind
            == sigaa_client.MaterialKind.ACTION
            and post.ends_on is None
            and not had_topic_deadline
        )
        cached.starts_on = post.starts_on
        if not preserve_home_deadline:
            cached.ends_on = post.ends_on
        cached.starts_at = post.starts_at
        cached.time_label = post.time_label
        cached.url = post.url
        cached.material_kind = post.material_kind
        cached.content = post.content
        cached.attachments = [
            attachment.model_dump(mode="json") for attachment in post.attachments
        ]
        cached.content_synced_at = synced_at
