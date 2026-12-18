import importlib.util
from datetime import UTC, date, datetime, time
from pathlib import Path
from unittest.mock import AsyncMock

from sigaa_client import ClassroomGrade, CurriculumWorkload, Grade

from api.db.enums import ClassroomRole, ClassroomStatus, LessonStatus
from api.db.models import (
    Classroom,
    ClassroomParticipant,
    Course,
    Curriculum,
    CurriculumComponent,
    Lesson,
    LessonAttendance,
    Subject,
    Unit,
    User,
)
from api.modules.classrooms.service import ClassroomService
from api.modules.recommendations.ranking import Component
from api.modules.wrapped.comparisons import (
    MIN_COURSE_USERS,
    WrappedBenchmarks,
    comparisons_key,
)

from .helpers import ATUAL

_EXPORT_PATH = (
    Path(__file__).resolve().parents[5]
    / "scripts"
    / "wrapped"
    / "export_comparisons.py"
)
_SPEC = importlib.util.spec_from_file_location(
    "wrapped_export_comparisons", _EXPORT_PATH
)
assert _SPEC and _SPEC.loader
_EXPORT_MODULE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_EXPORT_MODULE)
extract_benchmarks = _EXPORT_MODULE.extract_benchmarks


def test_wrapped_retorna_comparativos_lidos_do_redis(logado, conta, redis, monkeypatch):
    turma = ATUAL.model_copy(update={"current": False})
    conta.classrooms.list_classrooms.return_value = [turma]
    conta.classrooms.list_grades.return_value = [
        ClassroomGrade(
            subject_code=turma.subject.code, semester="2026.2", grade=Grade.SS
        )
    ]
    perfil = conta.profile.get_profile.return_value
    conta.profile.get_profile.return_value = perfil.model_copy(
        update={
            "course": "ENGENHARIA DE SOFTWARE",
            "entry_semester": "2024.2",
            "integralization": 50,
            "workload": CurriculumWorkload(
                total=300,
                pending_mandatory=150,
                pending_optional=0,
                pending_complementary=0,
            ),
        }
    )
    code = turma.subject.code
    monkeypatch.setattr(
        ClassroomService,
        "curriculum",
        AsyncMock(
            return_value={code: Component(subject_code=code, kind="required", period=1)}
        ),
    )
    benchmarks = WrappedBenchmarks(
        integralization_by_course={
            "ENGENHARIA DE SOFTWARE": [5.0, 10.0, 15.0, 20.0, 25.0]
        },
        # FREQUENCIA tem 1 presença e 2 faltas -> 33%; 60h * 33% = 20h
        hours_by_semester={"2024.2": [10, 15, 20, 40]},
        ss_by_course={"ENGENHARIA DE SOFTWARE": [0, 0, 0, 1]},
    )
    redis.dados.set(comparisons_key(2026), benchmarks.model_dump_json())

    response = logado.get("/me/wrapped")

    assert response.status_code == 200
    assert response.json()["comparisons"] == {
        "integralization_percentile": 60,
        "attendance_hours_percentile": 50,
        "ss_percentile": 75,
    }


def test_wrapped_segue_sem_comparativos_quando_redis_nao_tem_chave(
    logado, conta, redis
):
    response = logado.get("/me/wrapped")

    assert response.status_code == 200
    assert response.json()["comparisons"] is None


def test_wrapped_segue_sem_comparativos_quando_redis_falha(
    logado, conta, redis, monkeypatch
):
    monkeypatch.setattr(
        "api.modules.wrapped.comparisons.redis_client",
        lambda: (_ for _ in ()).throw(RuntimeError("redis fora")),
    )

    response = logado.get("/me/wrapped")

    assert response.status_code == 200
    assert response.json()["comparisons"] is None


async def test_extracao_agrupa_curso_por_nome_e_filtra_cursos_com_30_usuarios(
    async_database,
):
    agora = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)
    async with async_database() as session:
        unidade = Unit(id=9999, code="UNIT_TEST", name="UNIT_TEST")
        diurno = Course(
            sigaa_id=9910, name="ENGENHARIA DE SOFTWARE", shift="DIURNO", unit=unidade
        )
        noturno = Course(
            sigaa_id=9911, name="ENGENHARIA DE SOFTWARE", shift="NOTURNO", unit=unidade
        )
        pequeno = Course(sigaa_id=9912, name="ARTES", shift="DIURNO", unit=unidade)
        materia = Subject(code="TST0001", name="ALGORITMOS", hours=60, unit=unidade)
        session.add_all([unidade, diurno, noturno, pequeno, materia])
        await session.flush()

        matriz = Curriculum(
            course_id=diurno.id,
            sigaa_id=100,
            code="6360/1",
            valid_from="2020.1",
            created_year=2020,
            active=True,
            matrix="6360",
            total_workload=300,
            required_workload=300,
        )
        session.add(matriz)
        await session.flush()
        session.add(
            CurriculumComponent(
                curriculum_id=matriz.id,
                subject_code="TST0001",
                period=1,
                kind="required",
            )
        )

        turma = Classroom(subject_code="TST0001", number="01", semester="2026.1")
        session.add(turma)
        await session.flush()
        aula = Lesson(
            classroom_id=turma.id,
            occurred_on=date(2026, 5, 4),
            start_time=time(8, 0),
            end_time=time(9, 50),
            scheduled=True,
        )
        session.add(aula)
        await session.flush()

        # 15 no diurno + 15 no noturno = 30 registrados com o mesmo nome de curso.
        for i in range(MIN_COURSE_USERS):
            curso = diurno if i < 15 else noturno
            user = User(
                name=f"ALUNO {i}",
                registration=f"24100{i:04d}",
                course_id=curso.id,
                curriculum_id=matriz.id,
                entry_semester="2024.1",
                integralization=40,
                workload={
                    "total": 300,
                    "pending_mandatory": 180,
                    "pending_optional": 0,
                    "pending_complementary": 0,
                },
                registered_at=agora,
            )
            session.add(user)
            await session.flush()
            if i < 2:
                link = ClassroomParticipant(
                    user_id=user.id,
                    classroom_id=turma.id,
                    role=ClassroomRole.ALUNO,
                    status=ClassroomStatus.CONCLUIDO,
                    grade=Grade.SS if i == 0 else Grade.MS,
                    front_end_id=f"HASH-{i}",
                    current=False,
                    frequency_synced_at=agora,
                )
                session.add(link)
                await session.flush()
                session.add(
                    LessonAttendance(
                        classroom_participant_id=link.id,
                        lesson_id=aula.id,
                        status=LessonStatus.PRESENTE,
                        marked=False,
                        absences=0 if i == 0 else 1,
                    )
                )

        # Curso pequeno com 1 registrado e 30 sombras (não registrados) fica fora das métricas por curso,
        # mas entra nas horas estimadas por semestre.
        for i in range(31):
            user = User(
                name=f"ARTES {i}",
                registration=f"24200{i:04d}",
                course_id=pequeno.id,
                entry_semester="2024.1",
                registered_at=agora if i == 0 else None,
            )
            session.add(user)
            await session.flush()
            if i == 0:
                link = ClassroomParticipant(
                    user_id=user.id,
                    classroom_id=turma.id,
                    role=ClassroomRole.ALUNO,
                    status=ClassroomStatus.CONCLUIDO,
                    grade=Grade.SS,
                    front_end_id="HASH-ARTES",
                    current=False,
                    frequency_synced_at=agora,
                )
                session.add(link)
                await session.flush()
                session.add(
                    LessonAttendance(
                        classroom_participant_id=link.id,
                        lesson_id=aula.id,
                        status=LessonStatus.PRESENTE,
                        marked=False,
                        absences=0,
                    )
                )

        await session.commit()

    benchmarks, _ = await extract_benchmarks(
        year=2026, today=date(2026, 12, 10), sessionmaker=async_database
    )

    assert list(benchmarks.integralization_by_course) == ["ENGENHARIA DE SOFTWARE"]
    assert benchmarks.integralization_by_course["ENGENHARIA DE SOFTWARE"] == [
        20.0,
        20.0,
    ]
    assert list(benchmarks.ss_by_course) == ["ENGENHARIA DE SOFTWARE"]
    assert benchmarks.ss_by_course["ENGENHARIA DE SOFTWARE"] == [0, 1]
    # 2 alunos de ES (60h e 30h) + 1 aluno de ARTES (60h) no mesmo semestre 2024.1
    assert benchmarks.hours_by_semester == {"2024.1": [30, 60, 60]}
