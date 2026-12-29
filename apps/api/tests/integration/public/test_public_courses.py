import pytest

from api.db.models import (
    Classroom,
    Course,
    Curriculum,
    CurriculumComponent,
    Subject,
    Unit,
)
from api.sigaa import get_sigaa_public_client

URL = "/public/courses/77/curriculum"


def test_lista_cursos_com_ids_turnos_e_unidades(client, database):
    def forbidden():
        pytest.fail("A listagem de cursos não deve ir ao SIGAA")

    client.app.dependency_overrides[get_sigaa_public_client] = forbidden
    with database.begin() as session:
        session.add(Unit(id=999, name="UNIDADE SEM SIGLA"))
        session.flush()
        session.add_all(
            [
                Course(
                    id=50,
                    sigaa_id=500,
                    name="TURISMO",
                    shift="INTEGRAL",
                    unit_id=673,
                    degree="Bacharelado",
                    modality="Presencial",
                ),
                Course(
                    id=12,
                    name="MESTRADO EM ADMINISTRAÇÃO",
                    unit_id=999,
                    shift="DIURNO",
                    degree="Mestrado",
                    modality="Presencial",
                ),
                Course(
                    id=11,
                    sigaa_id=101,
                    name="ADMINISTRAÇÃO",
                    shift="NOTURNO",
                    unit_id=673,
                    degree="Licenciatura",
                    modality="Presencial",
                ),
                Course(
                    id=10,
                    sigaa_id=100,
                    name="ADMINISTRAÇÃO",
                    shift="DIURNO",
                    unit_id=673,
                    degree="Bacharelado",
                    modality="Presencial",
                ),
            ]
        )
        session.flush()
        session.add_all(
            [
                Curriculum(
                    course_id=10,
                    sigaa_id=1001,
                    code="1001",
                    valid_from="2020.1",
                    created_year=2020,
                    active=True,
                    shift="D",
                    matrix="ADMINISTRAÇÃO/ADM - Bacharelado - Presencial - D",
                ),
                Curriculum(
                    course_id=11,
                    sigaa_id=1101,
                    code="1101",
                    valid_from="2019.1",
                    created_year=2020,
                    active=True,
                    shift="D",
                    matrix="ADMINISTRAÇÃO/ADM - Bacharelado - Presencial - N",
                ),
                Curriculum(
                    course_id=11,
                    sigaa_id=1102,
                    code="1102",
                    valid_from="2023.1",
                    created_year=2020,
                    active=True,
                    shift="D",
                    matrix="ADMINISTRAÇÃO/ADM - Licenciatura - Presencial - N",
                ),
            ]
        )
    response = client.get("/public/courses")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert "set-cookie" not in response.headers
    data = response.json()
    assert (data["total"], data["page"], data["page_size"]) == (3, 1, 25)
    assert data["items"] == [
        {
            "id": 10,
            "sigaa_id": 100,
            "name": "ADMINISTRAÇÃO",
            "shift": "DIURNO",
            "unit": {"id": 673, "code": "FCTE", "name": "CAMPUS UNB GAMA"},
            "degree": "Bacharelado",
        },
        {
            "id": 11,
            "sigaa_id": 101,
            "name": "ADMINISTRAÇÃO",
            "shift": "NOTURNO",
            "unit": {"id": 673, "code": "FCTE", "name": "CAMPUS UNB GAMA"},
            "degree": "Licenciatura",
        },
        {
            "id": 50,
            "sigaa_id": 500,
            "name": "TURISMO",
            "shift": "INTEGRAL",
            "unit": {"id": 673, "code": "FCTE", "name": "CAMPUS UNB GAMA"},
            "degree": "Bacharelado",
        },
    ]


def test_lista_vazia_quando_nao_ha_cursos(client):
    response = client.get("/public/courses")
    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "page": 1, "page_size": 25}


def test_busca_lista_trilhas_separadas_e_escolhe_matriz_vigente_por_trilha(
    client, database
):
    with database.begin() as session:
        session.add(
            Course(
                id=90,
                sigaa_id=900,
                name="CIÊNCIAS AMBIENTAIS",
                unit_id=673,
                shift="NOTURNO",
            )
        )
        session.flush()
        for sigaa_id, track, active, year in (
            (9001, "PLANEJAMENTO AMBIENTAL", False, 2020),
            (9002, "PLANEJAMENTO AMBIENTAL", True, 2024),
            (9003, "CONSERVAÇÃO", False, 2020),
        ):
            session.add(
                Curriculum(
                    course_id=90,
                    sigaa_id=sigaa_id,
                    code=str(sigaa_id),
                    active=active,
                    created_year=year,
                    valid_from=f"{year}.1",
                    shift="N",
                    matrix=f"CIÊNCIAS AMBIENTAIS/FDD - Bacharelado - Presencial - {track} - N",
                    track=track,
                )
            )

    def results(**params):
        return client.get("/public/courses", params=params).json()

    first = results(q="ciencias ambientais", page_size=1)
    second = results(q="ciencias ambientais", page_size=1, page=2)
    assert first["total"] == second["total"] == 2
    assert [page["items"][0]["matrix"] for page in (first, second)] == [9003, 9002]
    assert results(q="planejamento")["items"][0]["track"] == "PLANEJAMENTO AMBIENTAL"
    detail = client.get(
        "/public/courses/90/curriculum",
        params={"entry_semester": "2026.1", "curriculum_sigaa_id": 9003},
    )
    assert detail.json()["track"] == "CONSERVAÇÃO"
    assert detail.json()["active"] is False


@pytest.fixture
def courses(database):
    with database.begin() as session:
        session.add(Unit(id=518, code="FCE", name="CAMPUS UNB CEILÂNDIA"))
        session.flush()
        session.add_all(
            [
                Course(
                    id=1,
                    sigaa_id=10,
                    name="ENGENHARIA DE SOFTWARE",
                    unit_id=673,
                    shift="DIURNO",
                    degree="Bacharelado",
                    modality="Presencial",
                ),
                Course(
                    id=2,
                    sigaa_id=20,
                    name="ENGENHARIA ELETRÔNICA",
                    unit_id=673,
                    shift="DIURNO",
                    degree="Bacharelado",
                    modality="Presencial",
                ),
                Course(
                    id=3,
                    sigaa_id=30,
                    name="FARMÁCIA",
                    unit_id=518,
                    shift="DIURNO",
                    degree="Bacharelado",
                    modality="Presencial",
                ),
            ]
        )
        session.flush()
        session.add(
            Curriculum(
                course_id=3,
                sigaa_id=301,
                code="301",
                valid_from="2020.1",
                created_year=2020,
                active=True,
                shift="D",
                matrix="FARMÁCIA - Bacharelado - Presencial - D",
            )
        )


@pytest.mark.parametrize(
    "params,expected",
    [
        ({"q": "eng software"}, [1]),
        ({"q": "  ELETRONICA  "}, [2]),
        ({"q": "engenharia"}, [1, 2]),
        ({"q": "farmacia eng"}, []),
        ({"q": "___"}, []),
        ({"unit": "fce"}, [3]),
        ({"unit": "673", "q": "eletrô"}, [2]),
        ({}, [1, 2, 3]),
    ],
)
def test_q_e_unit_filtram_cursos_por_termos(client, courses, params, expected):
    response = client.get("/public/courses", params=params)
    assert response.status_code == 200
    data = response.json()
    assert [course["id"] for course in data["items"]] == expected
    assert data["total"] == len(expected)


def test_paginas_de_cursos_seguem_a_ordem_por_nome(client, courses):
    page = client.get("/public/courses", params={"page": 2, "page_size": 2}).json()
    assert [course["id"] for course in page["items"]] == [3]
    assert (page["total"], page["page"], page["page_size"]) == (3, 2, 2)
    beyond = client.get("/public/courses?page=9223372036854775808").json()
    assert beyond["total"] == 3
    assert beyond["items"] == []


def test_filtros_invalidos_de_cursos_retornam_422(client, courses, subtests):
    for params in [
        {"q": "ab"},
        {"q": "a" * 33},
        {"unit": ""},
        {"unit": "XYZ"},
        {"page": 0},
        {"page_size": 0},
        {"page_size": 101},
    ]:
        with subtests.test(params=params):
            assert client.get("/public/courses", params=params).status_code == 422


def test_consulta_curso_pelo_id(client, courses):
    response = client.get("/public/courses/3")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {
        "id": 3,
        "sigaa_id": 30,
        "name": "FARMÁCIA",
        "shift": "DIURNO",
        "unit": {"id": 518, "code": "FCE", "name": "CAMPUS UNB CEILÂNDIA"},
        "degree": "Bacharelado",
    }
    assert client.get("/public/courses/99").status_code == 404
    assert client.get("/public/courses/0").status_code == 422
    assert client.get("/public/courses/32768").status_code == 422


def test_id_da_listagem_pode_ser_usado_para_consultar_curriculo(catalog):
    response = catalog.get("/public/courses")
    assert response.status_code == 200
    courses = response.json()["items"]
    assert [course["id"] for course in courses] == [77, 78]
    selected = next(course for course in courses if course["sigaa_id"] == 414924)
    curriculum = catalog.get(
        f"/public/courses/{selected['id']}/curriculum",
        params={"entry_semester": "2026.1"},
    )
    assert curriculum.status_code == 200
    assert curriculum.json()["course_id"] == selected["id"]


def test_openapi_documenta_listagem_publica_de_cursos(api):
    schema = api.get("/openapi.json").json()
    operation = schema["paths"]["/public/courses"]["get"]
    assert operation["tags"] == ["Public Courses"]
    result = operation["responses"]["200"]["content"]["application/json"]["schema"]
    assert result["$ref"].endswith("/CoursePage")
    params = {param["name"]: param for param in operation["parameters"]}
    assert params["page_size"]["schema"]["default"] == 25
    assert params["page_size"]["schema"]["maximum"] == 100


@pytest.fixture
def catalog(client, database):
    def forbidden():
        pytest.fail("A consulta de currículo não deve ir ao SIGAA")

    client.app.dependency_overrides[get_sigaa_public_client] = forbidden
    with database.begin() as session:
        session.add_all(
            [
                Course(
                    id=77,
                    sigaa_id=414924,
                    name="ENGENHARIA DE SOFTWARE",
                    unit_id=673,
                    shift="DIURNO",
                    degree="Bacharelado",
                    modality="Presencial",
                ),
                Course(
                    id=78,
                    sigaa_id=414926,
                    name="ENGENHARIA ELETRÔNICA",
                    unit_id=673,
                    shift="DIURNO",
                    degree="Bacharelado",
                    modality="Presencial",
                ),
                Course(
                    id=79,
                    name="SEM CURRÍCULO",
                    unit_id=673,
                    shift="DIURNO",
                    degree="Bacharelado",
                    modality="Presencial",
                ),
            ]
        )
        session.add_all(
            [
                Subject(
                    code="FGA0001",
                    name="INTRODUÇÃO",
                    hours=60,
                    unit_id=673,
                    prerequisites=[["MAT0001", "MAT0002"], ["MAT0003"]],
                    corequisites=[["FGA0002"]],
                    equivalences=[["CIC0001"]],
                ),
                Subject(code="FGA0002", name="OPTATIVA", hours=30),
            ]
        )
        session.flush()
        matrices = [
            Curriculum(
                course_id=77,
                sigaa_id=101,
                code="ANTIGA",
                valid_from="2022.2",
                created_year=2022,
                active=True,
                shift="D",
                matrix="SOFTWARE - ANTIGA",
            ),
            Curriculum(
                course_id=77,
                sigaa_id=201,
                code="ATUAL",
                total_workload=300,
                required_workload=150,
                optional_min_workload=90,
                complementary_min_workload=30,
                elective_max_workload=60,
                valid_from="2024.2",
                created_year=2024,
                active=True,
                shift="D",
                matrix="SOFTWARE - ATUAL",
            ),
            Curriculum(
                course_id=77,
                sigaa_id=301,
                code="FUTURA",
                valid_from="2028.1",
                created_year=2028,
                active=True,
                shift="D",
                matrix="SOFTWARE - FUTURA",
            ),
            Curriculum(
                course_id=77,
                sigaa_id=401,
                code="INATIVA",
                valid_from="2025.1",
                created_year=2025,
                active=False,
                shift="D",
                matrix="SOFTWARE - INATIVA",
            ),
            Curriculum(
                course_id=78,
                sigaa_id=501,
                code="OUTRO",
                valid_from="2024.2",
                created_year=2024,
                active=True,
                shift="N",
                matrix="ELETRÔNICA",
            ),
        ]
        session.add_all(matrices)
        session.flush()
        for matrix in matrices:
            session.add(
                CurriculumComponent(
                    curriculum_id=matrix.id,
                    subject_code="FGA0001",
                    kind="required",
                    period=1,
                )
            )
        selected = matrices[1]
        session.add_all(
            [
                CurriculumComponent(
                    curriculum_id=selected.id,
                    subject_code="SEM_CATALOGO",
                    kind="required",
                    period=3,
                ),
                CurriculumComponent(
                    curriculum_id=selected.id,
                    subject_code="FGA0002",
                    kind="optional",
                    period=0,
                ),
                CurriculumComponent(
                    curriculum_id=selected.id,
                    subject_code="COMPLEMENTAR",
                    kind="complementary",
                    period=None,
                ),
            ]
        )
    return client


def _get(client, entry="2026.1", **params):
    return client.get(URL, params={"entry_semester": entry, **params})


def test_lista_matrizes_sem_inferir_uma_pelo_ingresso(catalog):
    result = catalog.get("/public/courses/77/curricula")
    assert result.status_code == 200
    assert result.json() == _get(catalog).json()["alternatives"]
    assert catalog.get("/public/courses/99/curricula").status_code == 404


def test_curriculo_por_ingresso_traz_materias_agrupadas_e_requisitos(catalog):
    response = _get(catalog)
    assert response.status_code == 200, response.text
    assert "no-store" in response.headers["cache-control"]
    assert "set-cookie" not in response.headers
    result = response.json()
    assert result.pop("active") is True
    assert len(result.pop("alternatives")) == 4
    assert result == {
        "course_id": 77,
        "sigaa_id": 201,
        "code": "ATUAL",
        "total_workload": 300,
        "required_workload": 180,
        "optional_min_workload": 90,
        "complementary_min_workload": 30,
        "elective_max_workload": 60,
        "matrix": "SOFTWARE - ATUAL",
        "valid_from": "2024.2",
        "shift": "D",
        "degree": "Bacharelado",
        "modality": "Presencial",
        "entry_semester": "2026.1",
        "periods": [
            {
                "period": 0,
                "subjects": [
                    {
                        "code": "FGA0002",
                        "name": "OPTATIVA",
                        "hours": 30,
                        "unit": None,
                        "prerequisites": None,
                        "corequisites": None,
                        "offered_prerequisites": None,
                        "offered_corequisites": None,
                        "equivalences": None,
                        "specific_equivalences": None,
                        "offered_equivalences": None,
                    }
                ],
            },
            {
                "period": 1,
                "subjects": [
                    {
                        "code": "FGA0001",
                        "name": "INTRODUÇÃO",
                        "hours": 60,
                        "unit": {"id": 673, "code": "FCTE", "name": "CAMPUS UNB GAMA"},
                        "prerequisites": [
                            [
                                {"code": "MAT0001", "subject": None},
                                {"code": "MAT0002", "subject": None},
                            ],
                            [{"code": "MAT0003", "subject": None}],
                        ],
                        "corequisites": [
                            [
                                {
                                    "code": "FGA0002",
                                    "subject": {"code": "FGA0002", "name": "OPTATIVA"},
                                }
                            ]
                        ],
                        "equivalences": [[{"code": "CIC0001", "subject": None}]],
                        "specific_equivalences": None,
                        "offered_prerequisites": [],
                        "offered_corequisites": [],
                        "offered_equivalences": [],
                    }
                ],
            },
            {
                "period": 3,
                "subjects": [
                    {
                        "code": "SEM_CATALOGO",
                        "name": None,
                        "hours": None,
                        "unit": None,
                        "prerequisites": None,
                        "corequisites": None,
                        "offered_prerequisites": None,
                        "offered_corequisites": None,
                        "equivalences": None,
                        "specific_equivalences": None,
                        "offered_equivalences": None,
                    }
                ],
            },
        ],
        "complementary": [
            {
                "code": "COMPLEMENTAR",
                "name": None,
                "hours": None,
                "unit": None,
                "prerequisites": None,
                "corequisites": None,
                "offered_prerequisites": None,
                "offered_corequisites": None,
                "equivalences": None,
                "specific_equivalences": None,
                "offered_equivalences": None,
            }
        ],
    }


def _displayed(client):
    subject = _get(client).json()["periods"][1]["subjects"][0]
    return {
        field: [[item["code"] for item in group] for group in subject[field]]
        for field in ("prerequisites", "offered_prerequisites", "offered_equivalences")
    }


def _offer(database, semester_by_code):
    with database.begin() as session:
        session.add_all(Subject(code=code, name=code) for code in semester_by_code)
        session.flush()
        session.add_all(
            Classroom(subject_code=code, number="01", semester=semester)
            for code, semester in semester_by_code.items()
        )


def test_curriculo_usa_oferta_recente_apenas_para_pre_requisitos(catalog, database):
    _offer(
        database,
        {
            "MAT0001": "2026.1",
            "MAT0002": "2026.1",
            "MAT0003": "2026.2",
            "CIC0001": "2026.2",
        },
    )
    assert _displayed(catalog) == {
        "prerequisites": [["MAT0001", "MAT0002"], ["MAT0003"]],
        "offered_prerequisites": [["MAT0001", "MAT0002"], ["MAT0003"]],
        "offered_equivalences": [["CIC0001"]],
    }


def test_matriz_nao_torna_requisito_exibido(catalog, database):
    _offer(database, {"MAT0003": "2026.2"})
    with database.begin() as session:
        matrix = session.query(Curriculum).filter_by(sigaa_id=201).one()
        session.add_all(
            CurriculumComponent(
                curriculum_id=matrix.id, subject_code=code, kind="optional", period=0
            )
            for code in ("MAT0001", "MAT0002")
        )
    assert _displayed(catalog)["offered_prerequisites"] == [["MAT0003"]]


def test_curriculo_em_semestre_de_verao_considera_o_semestre_anterior(
    catalog, database
):
    _offer(database, {"MAT0003": "2026.2", "MAT0001": "2026.1", "ZZZ0001": "2026.4"})
    assert _displayed(catalog)["offered_prerequisites"] == [["MAT0003"]]


def test_grau_e_modalidade_vem_do_curso(catalog, database):
    with database.begin() as session:
        course = session.get(Course, 77)
        course.degree, course.modality = "Licenciatura", "A Distância"
    result = _get(catalog).json()
    assert (result["degree"], result["modality"]) == ("Licenciatura", "A Distância")


@pytest.mark.parametrize(
    ("entry", "expected"),
    [
        ("2021.1", 101),
        ("2022.2", 101),
        ("2024.1", 101),
        ("2024.2", 201),
        ("2027.2", 201),
        ("2028.1", 301),
    ],
)
def test_selecao_pela_maior_vigencia_ate_o_ingresso_ou_a_mais_antiga(
    catalog, entry, expected
):
    response = _get(catalog, entry)
    assert response.status_code == 200
    assert response.json()["sigaa_id"] == expected


def test_todo_semestre_tem_curriculo(catalog, database):
    _add_tie(database, code="HABILITAÇÃO/2")
    # Extremos e as vigências da fixture (2022.2, 2024.2, 2025.1 inativa, 2028.1).
    for year in (2000, 2021, 2022, 2024, 2025, 2027, 2028, 2030):
        for period in (0, 1, 2, 9):
            assert _get(catalog, f"{year}.{period}").status_code == 200


def _add_tie(database, *, code, oldest=False):
    with database.begin() as session:
        matrix = Curriculum(
            course_id=77,
            sigaa_id=202,
            code=code,
            valid_from="2022.2" if oldest else "2024.2",
            created_year=2022 if oldest else 2024,
            active=True,
            shift="D",
            matrix="OUTRA HABILITAÇÃO",
        )
        session.add(matrix)
        session.flush()
        session.add(
            CurriculumComponent(
                curriculum_id=matrix.id,
                subject_code="EXCLUSIVA",
                kind="required",
                period=2,
            )
        )


@pytest.mark.parametrize(
    ("code", "oldest", "expected"),
    [
        ("HABILITAÇÃO/2", False, 202),
        ("HABILITAÇÃO/2", True, 202),
        ("HABILITAÇÃO/-2", False, 201),
        ("HABILITAÇÃO/-2", True, 101),
    ],
)
def test_empate_usa_maior_revisao_e_permite_escolher_matriz(
    catalog, database, code, oldest, expected
):
    _add_tie(database, code=code, oldest=oldest)
    entry = "2021.1" if oldest else "2026.1"
    response = _get(catalog, entry)
    assert response.status_code == 200
    assert response.json()["sigaa_id"] == expected
    other = 202 if expected != 202 else (101 if oldest else 201)
    selected = _get(catalog, entry, curriculum_sigaa_id=other)
    assert selected.status_code == 200
    assert selected.json()["sigaa_id"] == other
    exclusive = _get(catalog, entry, curriculum_sigaa_id=202).json()
    assert exclusive["periods"][0] == {"period": 0, "subjects": []}
    assert exclusive["periods"][1]["subjects"][0]["code"] == "EXCLUSIVA"


@pytest.mark.parametrize("wanted", [501, 999])
def test_id_escolhido_deve_pertencer_ao_curso(catalog, wanted, eventos):
    assert _get(catalog, curriculum_sigaa_id=wanted).status_code == 404
    (log,) = eventos("request.completed", status_code=404, course_id=77)
    assert log["reason"] == "curriculum_not_in_course"
    assert log["curriculum_sigaa_id"] == wanted


def test_catalogo_prioriza_ativa_mais_recente_mas_respeita_id_explicito(catalog):
    assert _get(catalog, latest_active=True).json()["sigaa_id"] == 301
    chosen = _get(catalog, latest_active=True, curriculum_sigaa_id=401)
    assert chosen.json()["sigaa_id"] == 401


def test_matriz_inativa_pode_ser_escolhida_sem_mudar_o_padrao_ativo(catalog):
    default = _get(catalog).json()
    assert default["sigaa_id"] == 201
    assert {item["sigaa_id"]: item["active"] for item in default["alternatives"]}[
        401
    ] is False
    inactive = _get(catalog, curriculum_sigaa_id=401).json()
    assert (inactive["sigaa_id"], inactive["active"]) == (401, False)


def test_curso_com_apenas_matriz_inativa_tem_fluxograma(catalog, database):
    with database.begin() as session:
        for matrix in session.query(Curriculum).filter_by(course_id=77):
            matrix.active = False
    response = _get(catalog)
    assert response.status_code == 200
    assert response.json()["active"] is False


def test_matriz_do_turno_do_curso_tem_prioridade_na_mesma_vigencia(client, database):
    with database.begin() as session:
        session.add(
            Course(
                id=90,
                sigaa_id=900,
                name="NOTURNO",
                shift="NOTURNO",
                unit_id=673,
                degree="Bacharelado",
                modality="Presencial",
            )
        )
        session.flush()
        for sigaa_id, code, shift in ((9001, "X/1", "N"), (9002, "X/9", "D")):
            session.add(
                Curriculum(
                    course_id=90,
                    sigaa_id=sigaa_id,
                    code=code,
                    valid_from="2024.2",
                    created_year=2024,
                    active=True,
                    shift=shift,
                    matrix="M",
                )
            )
    response = client.get(
        "/public/courses/90/curriculum", params={"entry_semester": "2026.1"}
    )
    assert response.json()["sigaa_id"] == 9001


@pytest.mark.parametrize("course", [79, 999])
def test_curso_sem_matriz_ou_inexistente_retorna_404(catalog, course, eventos):
    assert (
        catalog.get(
            f"/public/courses/{course}/curriculum", params={"entry_semester": "2026.1"}
        ).status_code
        == 404
    )
    (log,) = eventos("request.completed", status_code=404, course_id=course)
    assert log["entry_semester"] == "2026.1"
    assert log["reason"] == ("no_curricula" if course == 79 else "course_not_found")


def test_parametros_invalidos_retorna_422(api, subtests):
    for params in [
        {},
        {"entry_semester": "2026"},
        {"entry_semester": "2026-1"},
        {"entry_semester": "2026.11"},
        {"entry_semester": "2026.1", "curriculum_sigaa_id": 0},
    ]:
        with subtests.test(params=params):
            assert api.get(URL, params=params).status_code == 422


@pytest.mark.parametrize("course", [0, 32768, 414924])
def test_id_local_invalido_retorna_422(api, course):
    assert (
        api.get(
            f"/public/courses/{course}/curriculum", params={"entry_semester": "2026.1"}
        ).status_code
        == 422
    )


def test_openapi_documenta_selecao(api):
    schema = api.get("/openapi.json").json()
    path = schema["paths"]["/public/courses/{course_id}/curriculum"]
    assert set(path) == {"get"}
    operation = path["get"]
    assert operation["tags"] == ["Public Courses"]
    assert set(operation["responses"]) == {"200", "404", "422"}
    assert {item["name"] for item in operation["parameters"] if item["required"]} == {
        "course_id",
        "entry_semester",
    }


def test_post_nao_e_permitido(api):
    response = api.post(URL, params={"entry_semester": "2026.1"})
    assert response.status_code == 405
    assert response.headers["allow"] == "GET"
