from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response

from api.cache import no_store
from api.db.main import DatabaseDep
from api.errors import SIGAA_ERRORS
from api.modules.classrooms.posts import (
    CalendarPosts,
    ClassroomPostsServiceDep,
    PostsFeed,
    calendar_posts,
)
from api.modules.oauth import redaction
from api.modules.oauth.redaction import deliver
from api.modules.oauth.scopes import Scope, oauth
from api.sigaa import SigaaConnectionDep
from api.sync import Sync
from api.sync.queue import JobQueueDep

router = APIRouter()
CALENDAR_CLASSROOM_LIMIT = 50


@router.get(
    "",
    openapi_extra=oauth(Scope.POSTS),
    response_model=PostsFeed,
    summary="Consultar notícias das turmas atuais",
    description=(
        "Até cinco notícias e todas as avaliações futuras, nessa ordem (`post.type`). updating indica atualização pendente. "
        "Com OAuth, `classroom` omite `grade` sem `grades:read`."
    ),
    responses=SIGAA_ERRORS,
)
async def get_posts(
    service: ClassroomPostsServiceDep,
    connection: SigaaConnectionDep,
    response: Response,
) -> PostsFeed | Response:
    return deliver(
        await service.latest_posts(), connection.access, response, redaction.posts_feed
    )


@router.get(
    "/calendar",
    openapi_extra=oauth(Scope.POSTS),
    summary="Consultar avaliações e tarefas das turmas do calendário",
    description=(
        "Retorna avaliações e tarefas em cache, agrupadas por turma. "
        "Uma turma sincronizada sem eventos aparece com uma lista vazia. "
        "`updating` indica que há sincronização pendente em segundo plano; "
        "`retry=true` força nova tentativa das turmas pendentes. "
        "Com OAuth, turmas de semestres anteriores exigem `classrooms.history:read`."
    ),
    responses=SIGAA_ERRORS,
)
async def get_calendar_posts(
    db: DatabaseDep,
    connection: SigaaConnectionDep,
    queue: JobQueueDep,
    response: Response,
    classroom_id: Annotated[
        list[UUID], Query(min_length=1, max_length=CALENDAR_CLASSROOM_LIMIT)
    ],
    retry: bool = False,
) -> CalendarPosts:
    no_store(response)
    sync = Sync(db, connection)
    result = await calendar_posts(sync, set(classroom_id))
    await queue.enqueue(*sync.jobs(force=retry))
    return result
