from .helpers import (
    REGISTRATION,
    classroom,
    presences,
    professor,
    student,
    wrapped,
)


def test_professores_com_mais_turmas_e_aulas_assistidas_vem_primeiro_ate_tres():
    result = wrapped(
        classroom("a", professors=(professor("ANA SOUZA", "1"),)),
        classroom(
            "b", professors=(professor("BRUNO LIMA", "2"),), lessons=presences(2)
        ),
        classroom("c", professors=(professor("ANA SOUZA", "1"),)),
        classroom(
            "d", professors=(professor("CARLA DIAS", "3"),), lessons=presences(6)
        ),
        classroom("e", professors=(professor("DIEGO REIS", "4"),)),
    )

    assert [person.name for person in result.professors] == [
        "ANA SOUZA",
        "CARLA DIAS",
        "BRUNO LIMA",
    ]
    assert result.professors[0].classrooms == 2
    assert result.professors[0].subjects == ["DISCIPLINA A1", "DISCIPLINA C1"]
    assert result.professors[1].hours == 12


def test_professor_sem_siape_e_identificado_pelo_nome():
    result = wrapped(
        classroom("a", professors=(professor("ANA SOUZA", None),)),
        classroom("b", professors=(professor("ANA SOUZA", None),)),
    )

    assert len(result.professors) == 1
    assert result.professors[0].classrooms == 2


def test_colegas_contam_pessoas_distintas_sem_a_propria_conta():
    result = wrapped(
        classroom("a", students=(student(REGISTRATION), student("1"), student("2"))),
        classroom("b", students=(student(REGISTRATION), student("2"), student("3"))),
    )

    assert result.classmates is not None
    assert result.classmates.total == 3
    assert (result.classmates.top[0].key, result.classmates.top[0].classrooms) == (
        "2",
        2,
    )


def test_colegas_dos_dois_semestres_do_ano_somam_as_turmas_em_comum():
    result = wrapped(
        classroom("a", semester="2026.1", students=(student("1"),)),
        classroom("b", semester="2026.2", students=(student("1"),)),
    )

    assert result.classmates is not None
    assert result.classmates.top[0].classrooms == 2


def test_parceiros_de_turma_sao_no_maximo_cinco():
    result = wrapped(
        classroom("a", students=tuple(student(str(index)) for index in range(8)))
    )

    assert result.classmates is not None
    assert result.classmates.total == 8
    assert len(result.classmates.top) == 5


def test_membros_de_turma_fora_do_ano_nao_entram():
    result = wrapped(classroom("old", semester="2025.2", students=(student("1"),)))

    assert result.classmates is None


def test_colegas_empatados_no_ano_desempatam_pelas_turmas_de_todos_os_anos():
    result = wrapped(
        classroom("a", students=(student("1"), student("2"))),
        shared_classrooms={"1": 1, "2": 4},
    )

    assert result.classmates is not None
    assert [person.key for person in result.classmates.top] == ["2", "1"]


def test_presencas_nao_mudam_a_ordem_dos_colegas():
    result = wrapped(
        classroom("a", students=(student("1"),)),
        classroom("b", students=(student("2"),), lessons=presences(8)),
    )

    assert result.classmates is not None
    assert [person.key for person in result.classmates.top] == ["1", "2"]


def test_ordem_das_turmas_nao_muda_as_disciplinas_dos_colegas():
    turmas = (
        classroom("b", semester="2026.2", students=(student("1"),)),
        classroom("a", semester="2026.1", students=(student("1"),)),
    )

    direto = wrapped(*turmas)
    invertido = wrapped(*reversed(turmas))

    assert direto.classmates is not None
    assert invertido.classmates is not None
    assert direto.classmates.top[0].subjects == ["DISCIPLINA A1", "DISCIPLINA B1"]
    assert invertido.classmates.top[0].subjects == direto.classmates.top[0].subjects
