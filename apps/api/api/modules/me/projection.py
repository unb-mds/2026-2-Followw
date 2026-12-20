from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict
from sigaa_client import CurriculumWorkload

from api.db.models import User
from api.modules.me.subjects_repository import (
    ProjectionCurriculum,
    SubjectsRepository,
    projection_history,
)


class Workload(CurriculumWorkload):
    mandatory: int | None
    optional: int | None
    complementary: int | None


class WorkloadProjection(BaseModel):
    """Ganhos estimados em horas, separados da carga oficial do SIGAA."""

    model_config = ConfigDict(frozen=True)

    mandatory: int
    optional: int
    complementary: int

    @property
    def total(self) -> int:
        return self.mandatory + self.optional + self.complementary


def can_project_workload(
    user: User,
    workload: CurriculumWorkload | None,
    curriculum: ProjectionCurriculum | None,
) -> bool:
    return bool(
        workload
        and valid_workload(workload)
        and curriculum
        and curriculum.components
        and user.curriculum
    )


def valid_workload(workload: CurriculumWorkload) -> bool:
    pending = (
        workload.pending_mandatory,
        workload.pending_optional,
        workload.pending_complementary,
    )
    return workload.total > 0 and min(pending) >= 0 and sum(pending) <= workload.total


async def workload_projection(
    subjects: SubjectsRepository,
    user: User,
    workload: Workload | None,
    curriculum: ProjectionCurriculum | None,
) -> tuple[WorkloadProjection | None, bool]:
    """Retorna os ganhos projetados e se há turmas atuais que dependem das menções."""
    if (
        not can_project_workload(user, workload, curriculum)
        or not user.classrooms_synced_at
    ):
        return None, False
    current, history = await subjects.workload(user.id, curriculum)
    if not current:
        return WorkloadProjection(mandatory=0, optional=0, complementary=0), False
    curriculum, completed = projection_history(history, curriculum)
    limit = user.curriculum.elective_max_workload
    if user.transcript_synced_at is None or user.grades_synced_at is None:
        limit = None
    return project_hours(workload, curriculum, completed, current, limit), True


def _consume_curriculum(
    curriculum: ProjectionCurriculum,
    available: set[str],
) -> dict[str, set[str] | None]:
    """Consome por categoria, primeiro o código direto e depois as equivalências."""
    components, rules = curriculum.components, curriculum.rules
    reserved = available & curriculum.dispensed & components.keys()
    available -= reserved
    matches: dict[str, set[str] | None] = dict.fromkeys(reserved)
    for kind in ("required", "optional", "complementary"):
        codes = {code for code, item in components.items() if item.kind == kind}
        direct = codes & available
        available -= direct
        matches.update(dict.fromkeys(direct))
        candidates = codes.intersection(rules) - matches.keys()
        if kind == "required":
            for source, targets in sorted(curriculum.splits.items()):
                if source in available and candidates.issuperset(targets):
                    available.remove(source)
                    candidates.difference_update(targets)
                    matches.update({target: {source} for target in targets})
        # Reserve primeiro as equivalências sem alternativa.
        for code in sorted(
            candidates,
            key=lambda c: (len(rules[c].groups), components[c].period or 0, c),
        ):
            for group in rules[code].groups:
                if group <= available:
                    available -= group
                    matches[code] = group
                    break
    return matches


@dataclass(frozen=True)
class Credits:
    hours: WorkloadProjection
    fulfilled: set[str]
    electives: set[str]


def credited_hours(
    curriculum: ProjectionCurriculum,
    completed: dict[str, int | None],
    elective_limit: int | None,
) -> Credits:
    """Distribui o histórico completo, permitindo reclassificação entre categorias."""
    available = set(completed)
    matches = _consume_curriculum(curriculum, available)
    hours = {"required": 0, "optional": 0, "complementary": 0}
    for code, group in matches.items():
        kind = curriculum.components[code].kind
        value = completed.get(code)
        if group:
            value = curriculum.rules[code].hours
        elif code in curriculum.hours:
            # Uma obrigatória é única. Atividades repetíveis podem acumular mais de uma carga.
            matrix_hours = curriculum.hours[code]
            value = (
                matrix_hours if kind == "required" else max(matrix_hours, value or 0)
            )
        hours[kind] += value or 0
    if elective_limit is not None:
        hours["optional"] += min(
            sum(completed[c] or 0 for c in available), elective_limit
        )
    return Credits(
        WorkloadProjection(
            mandatory=hours["required"],
            optional=hours["optional"],
            complementary=hours["complementary"],
        ),
        set(matches),
        available,
    )


def credit_gain(
    workload: Workload, before: Credits, after: Credits, *, projected: bool
) -> WorkloadProjection:
    """Calcula o ganho líquido sem contar duas vezes uma transferência de categoria."""

    def change(old: int, new: int, required: int | None, pending: int) -> int:
        if new < old:
            # Só perde horas que já estavam dentro do limite da categoria.
            return (
                new - old
                if required is None
                else min(new, required) - min(old, required)
            )
        if projected:
            return min(new - old, pending)
        if required is None:
            return new - old
        credited = max(0, required - pending)
        return min(new, credited) - min(old, credited)

    old, new = before.hours, after.hours
    mandatory = change(
        old.mandatory, new.mandatory, workload.mandatory, workload.pending_mandatory
    )
    optional = change(
        old.optional, new.optional, workload.optional, workload.pending_optional
    )
    complementary = change(
        old.complementary,
        new.complementary,
        workload.complementary,
        workload.pending_complementary,
    )
    # O contrato do perfil mostra ganhos líquidos, sem barras negativas.
    net = max(0, mandatory + optional + complementary)
    complementary_gain = min(net, max(0, complementary))
    optional_gain = min(net - complementary_gain, max(0, optional))
    return WorkloadProjection(
        mandatory=net - optional_gain - complementary_gain,
        optional=optional_gain,
        complementary=complementary_gain,
    )


def project_hours(
    workload: Workload,
    curriculum: ProjectionCurriculum,
    completed: dict[str, int | None],
    current: dict[str, int],
    elective_limit: int | None,
) -> WorkloadProjection:
    before = credited_hours(curriculum, completed, elective_limit)
    additions = {
        c: current[c] for c in current.keys() - completed.keys() - before.fulfilled
    }
    # Sem saldo confiável, só preserva o crédito eletivo anterior ao semestre.
    if elective_limit is None or any(completed[c] is None for c in before.electives):
        elective_limit = sum(completed[c] or 0 for c in before.electives)
        before = credited_hours(curriculum, completed, elective_limit)
    after = credited_hours(curriculum, completed | additions, elective_limit)
    return credit_gain(workload, before, after, projected=True)
