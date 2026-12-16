from pydantic import BaseModel, ConfigDict
from sigaa_client import CurriculumWorkload

from api.db.models import User
from api.modules.me.subjects_repository import ProjectionCurriculum, SubjectsRepository


class WorkloadProjection(BaseModel):
    """Ganhos estimados em horas, separados da carga oficial do SIGAA."""

    model_config = ConfigDict(frozen=True)

    mandatory: int
    optional: int
    complementary: int


def can_project_workload(
    user: User,
    workload: CurriculumWorkload | None,
    curriculum: ProjectionCurriculum | None,
) -> bool:
    return bool(workload and curriculum and curriculum.components and user.curriculum)


async def workload_projection(
    subjects: SubjectsRepository,
    user: User,
    workload: CurriculumWorkload | None,
    curriculum: ProjectionCurriculum | None,
) -> tuple[WorkloadProjection | None, bool]:
    """Retorna os ganhos projetados e se há turmas atuais que dependem das menções."""
    if (
        not can_project_workload(user, workload, curriculum)
        or not user.classrooms_synced_at
    ):
        return None, False
    current, completed = await subjects.workload(user.id)
    if not current:
        return WorkloadProjection(mandatory=0, optional=0, complementary=0), False
    limit = user.curriculum.elective_max_workload
    if user.transcript_synced_at is None or user.grades_synced_at is None:
        limit = None
    return project_hours(workload, curriculum, completed, current, limit), True


def _consume_curriculum(
    curriculum: ProjectionCurriculum, available: set[str], fulfilled: set[str]
) -> dict[str, set[str] | None]:
    """Consome por categoria, primeiro o código direto e depois as equivalências."""
    components, rules = curriculum
    matches: dict[str, set[str] | None] = {}
    for kind in ("required", "optional", "complementary"):
        codes = {code for code, item in components.items() if item.kind == kind}
        direct = codes & available
        available -= direct
        matches.update(dict.fromkeys(direct))
        candidates = codes.intersection(rules) - direct - fulfilled
        for code in sorted(candidates, key=lambda c: (components[c].period or 0, c)):
            for group in rules[code].groups:
                if group <= available:
                    available -= group
                    matches[code] = group
                    break
    return matches


def _remaining_hours(
    limit: int | None, codes: set[str], completed: dict[str, int | None]
) -> int:
    if limit is None:
        return 0
    for code in codes:
        hours = completed[code]
        if hours is None or hours < 0:
            return 0
        limit -= hours
    return max(0, limit)


def project_hours(
    workload: CurriculumWorkload,
    curriculum: ProjectionCurriculum,
    completed: dict[str, int | None],
    current: dict[str, int],
    elective_limit: int | None,
) -> WorkloadProjection:
    available = set(completed)
    credited = _consume_curriculum(curriculum, available, set())
    balance = _remaining_hours(elective_limit, available, completed)
    fulfilled = completed.keys() | credited.keys()
    available.update(current.keys() - fulfilled)
    forecast = _consume_curriculum(curriculum, available, fulfilled)

    gains = {"required": 0, "optional": 0, "complementary": 0}
    for code, match in forecast.items():
        kind = curriculum.components[code].kind
        if match is None:
            gains[kind] += current[code]
            continue
        hours = curriculum.rules[code].hours
        # Uma equivalência mista não devolve ao teto as horas já cursadas.
        previous = match & completed.keys()
        if previous:
            added = sum(current[c] for c in match - previous)
            hours = min(added, _remaining_hours(hours, previous, completed))
        gains[kind] += hours

    optional = min(gains["optional"], workload.pending_optional)
    elective = sum(current[c] for c in available - completed.keys())
    optional += min(elective, balance, workload.pending_optional - optional)
    return WorkloadProjection(
        mandatory=min(gains["required"], workload.pending_mandatory),
        optional=optional,
        complementary=min(gains["complementary"], workload.pending_complementary),
    )
