import pytest

from api.db.models import Classroom, ClassroomProfessor, Professor, Subject, Unit
from api.db.seed.subjects import read_subjects
from api.db.seed.units import read_units
from api.sigaa import get_sigaa_public_client


def _link(session, classroom, *names):
    session.flush()
    for name in names:
        professor = Professor(name=name)
        session.add(professor)
        session.flush()
        session.add(
            ClassroomProfessor(classroom_id=classroom.id, professor_id=professor.id)
        )


@pytest.fixture
def catalog(client, database):
    def forbidden():
        pytest.fail("A busca de componentes não deve ir ao SIGAA")

    client.app.dependency_overrides[get_sigaa_public_client] = forbidden
    with database.begin() as session:
        session.add(Unit(id=518, code="FCE", name="CAMPUS UNB CEILÂNDIA"))
        session.add_all(
            [
                Subject(
                    code="FGA0003",
                    name="COMPILAÇÃO DE PROGRAMAS",
                    hours=60,
                    unit_id=673,
                    prerequisites=[["FGA0001", "FGA0002"], ["FGA0010"]],
                    equivalences=[["CIC0004"]],
                ),
                Subject(
                    code="FGA0001",
                    name="CÁLCULO 1",
                    hours=90,
                    unit_id=673,
                    equivalences=[["ANT0001", "ANT0002"]],
                ),
                Subject(code="FCE0001", name="CÁLCULO APLICADO", unit_id=518),
                Subject(code="XYZ0001", name="SEM UNIDADE"),
            ]
        )
        offered = Classroom(
            subject_code="FGA0003",
            number="01",
            semester="2026.2",
            sigaa_id=10,
            schedule="35M12",
            room="S3",
            vacancies=50,
            occupied=48,
        )
        session.add_all(
            [
                Classroom(subject_code="FGA0003", number="02", semester="2026.2"),
                offered,
                Classroom(subject_code="FGA0003", number="01", semester="2026.1"),
                Classroom(subject_code="FGA0001", number="01", semester="2026.1"),
            ]
        )
        _link(session, offered, "FULANO", "CICLANO")
    return client


def _search(client, **params):
    response = client.get("/public/subjects", params=params)
    assert response.status_code == 200, response.text
    return response.json()["items"]


def test_combina_carga_exata_com_a_faixa_de_90_horas_ou_mais(catalog, database):
    with database.begin() as session:
        for hours in [30, 89, 90, 91, 180, 960, 975]:
            code = f"MAT{hours:04d}"
            session.add(Subject(code=code, name=code, hours=hours))
            session.flush()
            session.add(Classroom(subject_code=code, number="01", semester="2026.2"))
    offered = _search(catalog, hours=[30, "90+"], offered=True)
    assert [subject["hours"] for subject in offered] == [30, 90, 91, 180, 960, 975]
    assert [subject["hours"] for subject in _search(catalog, hours=89)] == [89]
    # Sem `offered`, a carga também traz quem não tem turma no semestre.
    assert "FGA0001" in {subject["code"] for subject in _search(catalog, hours=90)}


@pytest.mark.parametrize(
    "q,expected",
    [
        (" mat0024 ", ["FCE0001", "MAT0024", "MAT0025", "MAT0137"]),
        ("MAT0025", ["MAT0024", "MAT0025", "MAT0099"]),
        ("MAT002", ["MAT0024", "MAT0025"]),
        ("MAT0024 calculo", ["FCE0001", "MAT0024", "MAT0025"]),
    ],
)
def test_busca_codigo_inclui_equivalencias_diretas_nos_dois_sentidos(
    catalog, database, q, expected
):
    with database.begin() as session:
        session.add_all(
            [
                Subject(
                    code="MAT0024",
                    name="CÁLCULO ANTIGO",
                    equivalences=[["MAT0025", "FCE0001"]],
                ),
                Subject(code="MAT0025", name="CÁLCULO 1", equivalences=[["MAT0099"]]),
                Subject(code="MAT0099", name="INDIRETA"),
                Subject(code="MAT0137", name="REVERSA", equivalences=[["MAT0024"]]),
            ]
        )
        session.flush()
        session.add(Classroom(subject_code="MAT0025", number="01", semester="2026.2"))
    result = _search(catalog, q=q)
    assert [item["code"] for item in result] == expected
    offered = next(item for item in result if item["code"] == "MAT0025")
    assert [item["number"] for item in offered["classrooms"]] == ["01"]


def test_busca_equivalente_sem_cadastro_respeita_unidade_e_semestre(catalog):
    result = _search(catalog, q="cic0004", unit="673", semester="2026.1")
    assert [item["code"] for item in result] == ["FGA0003"]
    assert [item["semester"] for item in result[0]["classrooms"]] == ["2026.1"]
    assert _search(catalog, q="cic0004", unit="518") == []
    assert _search(catalog, q="cic0004 inexistente") == []


def _target(database, field, groups, offered):
    """`TGT0001` com `groups` em `field`; `offered` mapeia código -> semestre."""
    with database.begin() as session:
        session.add(Subject(code="TGT0001", name="ALVO", **{field: groups}))
        session.add_all(Subject(code=code, name=code) for code in offered)
        session.flush()
        session.add_all(
            Classroom(subject_code=code, number="01", semester=semester)
            for code, semester in offered.items()
        )


def _offered_groups(item, field):
    return [[r["code"] for r in g] for g in item[f"offered_{field}"]]


@pytest.mark.parametrize("field", ["prerequisites", "corequisites", "equivalences"])
def test_requisitos_exibem_apenas_alternativas_completas_com_turmas(
    catalog, database, field
):
    groups = [["OFE0001"], ["OFE0002", "SEM0001"], ["SEM0001"], ["OFE0003", "OFE0001"]]
    _target(
        database,
        field,
        groups,
        {
            "OFE0001": "2026.2",
            "OFE0002": "2026.2",
            "OFE0003": "2026.2",
            "SEM0001": "2026.4",
        },
    )
    (item,) = _search(catalog, code="TGT0001", semester="2026.2")
    assert _offered_groups(item, field) == [["OFE0001"], ["OFE0003", "OFE0001"]]
    assert [[r["code"] for r in g] for g in item[field]] == groups


@pytest.mark.parametrize("field", ["prerequisites", "corequisites", "equivalences"])
def test_requisitos_sem_nenhuma_turma_nao_exibem_alternativas(catalog, database, field):
    _target(database, field, [["SEM0001"]], {})
    (item,) = _search(catalog, code="TGT0001")
    assert item[f"offered_{field}"] == []
    assert len(item[field]) == 1


def test_correquisitos_no_verao_incluem_o_segundo_semestre(catalog, database):
    codes = {"VER0001": "2026.4", "SEG0001": "2026.2", "PRI0001": "2026.1"}
    _target(database, "corequisites", [[code] for code in codes], codes)
    (item,) = _search(catalog, code="TGT0001", semester="2026.4")
    assert _offered_groups(item, "corequisites") == [["VER0001"], ["SEG0001"]]


def test_requisito_inexistente_continua_nulo(catalog, database):
    _target(database, "prerequisites", [["OFE0001"]], {"OFE0001": "2026.2"})
    (item,) = _search(catalog, code="TGT0001")
    assert item["offered_corequisites"] is None
    assert item["offered_equivalences"] is None


@pytest.mark.parametrize("semester", ["2026.4", "2026.2", "2024.2"])
def test_pre_requisitos_consideram_as_quatro_ultimas_ofertas_regulares(
    catalog, database, semester
):
    codes = {
        "VER0001": "2026.4",
        "SEG0001": "2026.2",
        "PRI0001": "2026.1",
        "ANO0001": "2025.2",
        "ANO0002": "2025.1",
        "ANT0003": "2024.2",
    }
    _target(database, "prerequisites", [[code] for code in codes], codes)
    (item,) = _search(catalog, code="TGT0001", semester=semester)
    assert [g[0] for g in _offered_groups(item, "prerequisites")] == [
        "SEG0001",
        "PRI0001",
        "ANO0001",
        "ANO0002",
    ]


@pytest.mark.parametrize("semester", [None, "2026.1", "2026.2"])
def test_equivalencias_exibem_apenas_alternativas_completas_com_turmas(
    catalog, database, semester
):
    with database.begin() as session:
        session.add_all(
            [
                Subject(code="CIC0004", name="Equivalente atual"),
                Subject(code="CIC0005", name="Equivalente sem oferta"),
                Classroom(
                    subject_code="CIC0004",
                    number="01",
                    semester="2026.2",
                    vacancies=10,
                    occupied=10,
                ),
            ]
        )
        session.get(Subject, "FGA0003").equivalences = [
            ["FGA0001"],
            ["CIC0004"],
            ["CIC0004", "CIC0005"],
            ["AUSENTE"],
        ]
    params = {"code": "FGA0003"}
    if semester:
        params["semester"] = semester
    item = _search(catalog, **params)[0]
    expected = "FGA0001" if semester == "2026.1" else "CIC0004"
    assert [[r["code"] for r in g] for g in item["offered_equivalences"]] == [
        [expected]
    ]
    assert len(item["equivalences"]) == 4


def test_componente_traz_as_turmas_do_semestre_mais_recente(catalog):
    response = catalog.get("/public/subjects", params={"code": "fga0003"})

    assert response.status_code == 200
    assert "no-store" in response.headers["cache-control"]
    assert response.json()["items"] == [
        {
            "code": "FGA0003",
            "name": "COMPILAÇÃO DE PROGRAMAS",
            "hours": 60,
            "unit": {"id": 673, "code": "FCTE", "name": "CAMPUS UNB GAMA"},
            "prerequisites": [
                [
                    {
                        "code": "FGA0001",
                        "subject": {"code": "FGA0001", "name": "CÁLCULO 1"},
                    },
                    {"code": "FGA0002", "subject": None},
                ],
                [{"code": "FGA0010", "subject": None}],
            ],
            "corequisites": None,
            "equivalences": [[{"code": "CIC0004", "subject": None}]],
            "specific_equivalences": None,
            "offered_prerequisites": [],
            "offered_corequisites": None,
            "offered_equivalences": [],
            "classrooms": [
                {
                    "sigaa_id": 10,
                    "number": "01",
                    "semester": "2026.2",
                    "schedule": "35M12",
                    "room": "S3",
                    "professors": [
                        {"siape": None, "name": name, "photo": None, "email": None}
                        for name in ["CICLANO", "FULANO"]
                    ],
                    "vacancies": 50,
                    "occupied": 48,
                },
                {
                    "sigaa_id": None,
                    "number": "02",
                    "semester": "2026.2",
                    "schedule": None,
                    "room": None,
                    "professors": [],
                    "vacancies": None,
                    "occupied": None,
                },
            ],
            "kind": None,
            "curriculum_period": None,
            "unlocks": [],
            "recommendation": None,
        }
    ]


def test_semester_escolhe_as_turmas_e_componente_sem_oferta_vem_vazio(catalog):
    result = _search(catalog, unit="673", semester="2026.1")

    assert [(s["code"], [c["number"] for c in s["classrooms"]]) for s in result] == [
        ("FGA0001", ["01"]),
        ("FGA0003", ["01"]),
    ]
    assert _search(catalog, code="FCE0001")[0]["classrooms"] == []


@pytest.mark.parametrize(
    "q,expected",
    [
        ("  calculo   aplicado ", ["FCE0001"]),
        ("1 calculo", ["FCE0001", "FGA0001"]),
        ("fga calculo", ["FGA0001"]),
        ("programas compilação", ["FGA0003"]),
        ("compilacao fulano", ["FGA0003"]),
        ("calculo fulano", []),
        ("CÁLCULO", ["FCE0001", "FGA0001"]),
        ("fga0003", ["FGA0003"]),
        ("fga", ["FGA0001", "FGA0003"]),
        ("FULANO", ["FGA0003"]),
        ("ano", ["FGA0003"]),
        ("inexistente", []),
    ],
)
def test_q_busca_codigo_nome_e_docente_sem_acento_nem_caixa(catalog, q, expected):
    assert [s["code"] for s in _search(catalog, q=q)] == expected


def test_code_e_exato(catalog):
    assert _search(catalog, code="FGA000") == []
    assert [s["code"] for s in _search(catalog, code=" FGA0001 ")] == ["FGA0001"]


@pytest.mark.parametrize("unit", ["518", "FCE", " fce "])
def test_unit_por_id_ou_codigo_combina_com_q(catalog, unit):
    assert [s["code"] for s in _search(catalog, unit=unit)] == ["FCE0001"]
    assert _search(catalog, unit=unit, q="compilação") == []


def test_filtros_invalidos_sao_422(catalog, subtests):
    for params, detail in [
        ({}, "Informe `q`, `code`, `unit` ou algum filtro."),
        ({"semester": "2026.2"}, "Informe `q`, `code`, `unit` ou algum filtro."),
        ({"unit": "999"}, "Unidade `999` não encontrada."),
        ({"unit": "ceilandia"}, "Unidade `ceilandia` não encontrada."),
        ({"unit": "FC"}, "Unidade `FC` não encontrada."),
        ({"unit": "²"}, "Unidade `²` não encontrada."),
    ]:
        with subtests.test(params=params):
            response = catalog.get("/public/subjects", params=params)
            assert response.status_code == 422
            assert detail in response.text


@pytest.mark.parametrize(
    "params",
    [
        {"q": " "},
        {"code": "0003"},
        {"unit": ""},
        {"semester": "2026-2"},
        {"days": "07"},
        {"start": "25:00"},
        {"kind": "other"},
        {"hours": 0},
        {"page": 0},
        {"offered": True, "page": 32768},
        {"hours": 32768},
    ],
)
def test_validacao_de_parametros(catalog, params):
    assert catalog.get("/public/subjects", params=params).status_code == 422


def test_q_invalida_nao_consulta_o_catalogo(catalog, monkeypatch, subtests):
    from unittest.mock import AsyncMock

    search = AsyncMock(side_effect=AssertionError("Query inválida consultou o banco"))
    monkeypatch.setattr(
        "api.modules.public_subjects.repository.SubjectCatalogRepository.page_subjects",
        search,
    )
    for q in ["", "a", "ab", "a" * 33, " a ", "   "]:
        with subtests.test(q=q):
            assert catalog.get("/public/subjects", params={"q": q}).status_code == 422
    search.assert_not_called()


@pytest.mark.parametrize("length", [3, 32])
def test_q_aceita_os_limites(catalog, database, length):
    q = "x" * length
    with database.begin() as session:
        session.add(Subject(code="TEST0001", name=q))
    assert [s["code"] for s in _search(catalog, q=q)] == ["TEST0001"]


def test_docentes_respeitam_semestre_e_unidade_sem_duplicar(catalog, database):
    with database.begin() as session:
        classrooms = session.query(Classroom).filter_by(subject_code="FGA0003").all()
        for classroom in classrooms:
            if classroom.semester == "2026.2":
                _link(session, classroom, "Cárlos Silva", "Carlos Sousa")
            else:
                _link(session, classroom, "Docente Antigo")

    for q in ["  carlos   silva ", "Carlos"]:
        assert [s["code"] for s in _search(catalog, q=q)] == ["FGA0003"]
    assert _search(catalog, q="Professor Inexistente") == []
    assert _search(catalog, q="Carlos", unit="FCE") == []
    assert _search(catalog, q="Carlos", semester="2026.1") == []
    assert _search(catalog, q="Docente Antigo") == []
    assert [
        s["code"] for s in _search(catalog, q="Docente Antigo", semester="2026.1")
    ] == ["FGA0003"]


@pytest.mark.parametrize("field", ["prerequisites", "corequisites", "equivalences"])
def test_requisitos_resolvem_nomes_sem_perder_codigos_ou_grupos(
    catalog, database, field
):
    with database.begin() as session:
        setattr(
            session.get(Subject, "FGA0003"),
            field,
            [["FCE0001", "AUSENTE"], ["FGA0001"]],
        )

    requirements = _search(catalog, code="FGA0003")[0][field]
    assert requirements == [
        [
            {
                "code": "FCE0001",
                "subject": {"code": "FCE0001", "name": "CÁLCULO APLICADO"},
            },
            {"code": "AUSENTE", "subject": None},
        ],
        [{"code": "FGA0001", "subject": {"code": "FGA0001", "name": "CÁLCULO 1"}}],
    ]


@pytest.mark.parametrize("field", ["prerequisites", "corequisites", "equivalences"])
@pytest.mark.parametrize(
    ("code", "name"),
    [
        ("IQD0051", "QUÍMICA GERAL"),
        ("FGA0138", "MÉTODOS DE DESENVOLVIMENTO DE SOFTWARE"),
    ],
)
def test_referencia_sem_oferta_resolve_nome_acrescentado_pela_coleta(
    catalog, database, field, code, name
):
    referenced = next(subject for subject in read_subjects() if subject.code == code)
    unit = next(unit for unit in read_units() if unit.id == referenced.unit_id)
    with database.begin() as session:
        session.merge(unit)
        session.add(referenced)
        setattr(session.get(Subject, "FGA0003"), field, [[code]])

    result = _search(catalog, code="FGA0003")[0][field]
    assert result == [[{"code": code, "subject": {"code": code, "name": name}}]]


def test_sem_turmas_gravadas_os_componentes_vem_sem_turmas(client, database):
    with database.begin() as session:
        session.add(Subject(code="FGA0003", name="COMPILAÇÃO", unit_id=673))

    assert _search(client, q="compilacao")[0]["classrooms"] == []


def test_openapi_so_tem_os_filtros_do_banco(api):
    schema = api.get("/openapi.json").json()
    operation = schema["paths"]["/public/subjects"]["get"]
    assert {item["name"] for item in operation["parameters"]} == {
        "q",
        "code",
        "unit",
        "semester",
        "days",
        "start",
        "hours",
        "kind",
        "offered",
        "available",
        "recommended",
        "page",
        "Cache-Control",
    }
    assert set(operation["responses"]) == {
        "200",
        "401",
        "404",
        "409",
        "422",
        "502",
        "503",
    }


def test_referencias_sinalizam_so_equivalencia_geral_individual_reciproca(
    catalog, database
):
    rules = {
        "MAT0001": [["MAT0002"], ["MAT0003"], ["MAT0004", "MAT0005"], ["MAT0006"]],
        "MAT0002": [["MAT0001"]],
        "MAT0003": None,
        "MAT0004": [["MAT0001"]],
        "MAT0005": None,
        "MAT0006": [["MAT0001"]],
    }
    with database.begin() as session:
        session.add_all(
            Subject(
                code=code,
                name="OUTRA" if code == "MAT0006" else "MESMO NOME",
                equivalences=groups,
                prerequisites=[["XYZ0001"]],
            )
            for code, groups in rules.items()
        )
        session.get(Subject, "FGA0003").prerequisites = [[code] for code in rules]
        session.flush()
        session.add_all(
            Classroom(subject_code=code, number="01", semester="2026.2")
            for code in rules
        )
    (item,) = _search(catalog, code="FGA0003")
    (source,) = _search(catalog, code="XYZ0001")
    for refs in (
        [group[0]["subject"] for group in item["prerequisites"]],
        source["unlocks"],
    ):
        assert len(refs) == 6
        assert {
            r["code"]: r["same_name_equivalents"]
            for r in refs
            if "same_name_equivalents" in r
        } == {"MAT0001": ["MAT0002"], "MAT0002": ["MAT0001"]}


def test_desbloqueia_lista_dependentes_diretos_com_turmas_no_semestre(
    catalog, database
):
    with database.begin() as session:
        session.add_all(
            [
                Subject(
                    code="DEP1",
                    name="Dependente um",
                    prerequisites=[["FGA0003", "FGA0001"], ["FGA0003"]],
                ),
                Subject(
                    code="DEP2", name="Dependente dois", prerequisites=[["FGA0003"]]
                ),
                Subject(
                    code="DEP3",
                    name="Dependente sem oferta",
                    prerequisites=[["FGA0003"]],
                ),
                Subject(code="INDIRETA", name="Indireta", prerequisites=[["DEP1"]]),
                Subject(code="CORREQ", name="Correquisito", corequisites=[["FGA0003"]]),
                Classroom(subject_code="DEP1", number="01", semester="2026.2"),
                Classroom(subject_code="DEP2", number="01", semester="2026.2"),
            ]
        )
    (item,) = _search(catalog, code="FGA0003")
    assert item["unlocks"] == [
        {"code": "DEP2", "name": "Dependente dois"},
        {"code": "DEP1", "name": "Dependente um"},
    ]
    assert _search(catalog, code="XYZ0001")[0]["unlocks"] == []


def test_desbloqueia_nao_duplica_materia_com_mesmo_nome_quando_apenas_uma_tem_oferta(
    catalog, database
):
    with database.begin() as session:
        session.add_all(
            [
                Subject(
                    code="FGA0278",
                    name="QUALIDADE DE SOFTWARE 1",
                    prerequisites=[["FGA0003"]],
                ),
                Subject(
                    code="FGA0315",
                    name="QUALIDADE DE SOFTWARE 1",
                    prerequisites=[["FGA0003"]],
                ),
                Classroom(subject_code="FGA0315", number="01", semester="2026.2"),
            ]
        )
    (item,) = _search(catalog, code="FGA0003")
    assert item["unlocks"] == [{"code": "FGA0315", "name": "QUALIDADE DE SOFTWARE 1"}]


def test_desbloqueia_independe_do_semestre_e_inclui_verao_e_proxima_oferta(
    catalog, database
):
    offers = {
        "ANTIGA": ["2025.2", "2025.4"],
        "PRIMEIRA": ["2026.1"],
        "SEGUNDA": ["2026.2", "2026.4", "2027.1"],
        "VERAO": ["2026.4"],
        "FUTURA": ["2027.1"],
        "DISTANTE": ["2027.2"],
    }
    with database.begin() as session:
        session.add_all(
            Subject(code=code, name=code, prerequisites=[["FGA0003"]])
            for code in offers
        )
        session.flush()
        session.add_all(
            Classroom(subject_code=code, number="01", semester=semester)
            for code, semesters in offers.items()
            for semester in semesters
        )
    for semester in ("2026.1", "2026.4", "2027.1"):
        (subject,) = _search(catalog, code="FGA0003", semester=semester)
        assert [item["code"] for item in subject["unlocks"]] == [
            "FUTURA",
            "PRIMEIRA",
            "SEGUNDA",
            "VERAO",
        ]


def test_desbloqueia_vazio_sem_turmas_gravadas(client, database):
    with database.begin() as session:
        session.add_all(
            [
                Subject(code="FGA0003", name="COMPILAÇÃO", unit_id=673),
                Subject(code="DEP1", name="Dependente", prerequisites=[["FGA0003"]]),
            ]
        )

    assert _search(client, code="FGA0003")[0]["unlocks"] == []


@pytest.mark.parametrize("query", ["OLD0001", " old0001 "])
def test_codigo_nao_expande_para_outros_codigos_de_mesmo_nome(catalog, database, query):
    with database.begin() as session:
        session.add_all(
            [
                Subject(code="OLD0001", name="MÉTODOS DE DESENVOLVIMENTO", unit_id=673),
                Subject(code="NEW0001", name="Metodos de Desenvolvimento", unit_id=673),
            ]
        )
        session.add(Classroom(subject_code="NEW0001", number="01", semester="2026.2"))
    assert [item["code"] for item in _search(catalog, q=query)] == ["OLD0001"]


@pytest.mark.parametrize(
    "q",
    [
        "MÉTODOS DE DESENVOLVIMENTO",
        "metodos de desenvolvimento de",
    ],
)
def test_busca_por_nome_encontra_oferta_mesmo_apos_mudanca_de_codigo(
    catalog, database, q
):
    with database.begin() as session:
        session.add_all(
            [
                Subject(
                    code="FGA0138",
                    name="MÉTODOS DE DESENVOLVIMENTO DE SOFTWARE",
                    unit_id=673,
                ),
                Subject(
                    code="FGA0312",
                    name="MÉTODOS DE DESENVOLVIMENTO DE SOFTWARE",
                    unit_id=673,
                ),
            ]
        )
        session.add(Classroom(subject_code="FGA0312", number="01", semester="2026.2"))
    items = _search(catalog, q=q)
    offered = [item for item in items if item["classrooms"]]
    assert [item["code"] for item in offered] == ["FGA0312"]
    assert offered[0]["classrooms"][0]["semester"] == "2026.2"
