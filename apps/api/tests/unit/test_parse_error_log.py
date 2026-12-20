import json
import logging
from datetime import UTC, datetime

import pytest
from sigaa_client import ProfileReadFailedAfterEdit, SigaaError, SigaaParseError
from sigaa_client.private import transcript

from api.logger import (
    log_parse_error,
    operation,
    sanitize_sigaa_html,
    sanitize_sigaa_url,
)


def _records(caplog) -> list[dict]:
    return [json.loads(r.message) for r in caplog.records if r.name == "followw"]


def test_sanitiza_inputs_hidden_password_e_jsessionid_preservando_html_bruto():
    raw = (
        '<form action="/sigaa/verTelaLogin.do;jsessionid=app14~SEG123.n1?id=10">'
        '<input type="hidden" name="javax.faces.ViewState" value="j_id99" />'
        "<input value='minha-senha' TYPE='PASSWORD' name=\"senha\">"
        "<input type=hidden value=segredo-sem-aspas/>"
        '<input type="hidden" data-value="preservar" value="oculto">'
        '<input type="text" name="usuario" value="visivel">'
        '<a href="/sigaa/ava/index.jsf;JSESSIONID=OUTRO_TOKEN">entrar</a>'
        "<div><span>tag malformada</div></span>"
        "</form>"
    )

    sanitized = sanitize_sigaa_html(raw)

    assert 'value="j_id99"' not in sanitized
    assert "minha-senha" not in sanitized
    assert "segredo-sem-aspas" not in sanitized
    assert "oculto" not in sanitized
    assert "app14~SEG123.n1" not in sanitized
    assert "OUTRO_TOKEN" not in sanitized
    assert 'name="javax.faces.ViewState" value="[REDACTED]"' in sanitized
    assert "value=\"[REDACTED]\" TYPE='PASSWORD'" in sanitized
    assert '<input type=hidden value="[REDACTED]"/>' in sanitized
    assert 'data-value="preservar" value="[REDACTED]"' in sanitized
    assert '<input type="text" name="usuario" value="visivel">' in sanitized
    assert 'action="/sigaa/verTelaLogin.do;jsessionid=[REDACTED]?id=10"' in sanitized
    assert 'href="/sigaa/ava/index.jsf;JSESSIONID=[REDACTED]"' in sanitized
    assert "<div><span>tag malformada</div></span>" in sanitized


def test_sanitiza_url_redigindo_jsessionid_credenciais_e_parametros_sensiveis():
    url = (
        "https://user:pass@sigaa.unb.br/sigaa/login/cas;jsessionid=app14~XYZ"
        "?lc=pt_BR&id=414924&ticket=ST-123&access_token=tok&senha=abc"
    )

    sanitized = sanitize_sigaa_url(url)

    assert sanitized == (
        "https://[REDACTED]@sigaa.unb.br/sigaa/login/cas;jsessionid=[REDACTED]"
        "?lc=pt_BR&id=414924&ticket=[REDACTED]&access_token=[REDACTED]&senha=[REDACTED]"
    )


def test_emite_sigaa_parse_failed_com_html_traceback_e_metadados_uma_unica_vez(caplog):
    def _parse_tabela_fake() -> None:
        raise SigaaParseError(
            "Tabela esperada ausente",
            html=(
                '<form action="/sigaa/x.jsf;jsessionid=TOK1">'
                '<input type="hidden" name="javax.faces.ViewState" value="VS1"/>'
                "<p>conteudo</p></form>"
            ),
            method="POST",
            url="https://sigaa.unb.br/sigaa/x.jsf;jsessionid=TOK1?id=7&ticket=ST-9",
            status_code=200,
        )

    caplog.set_level(logging.INFO, logger="followw")
    try:
        _parse_tabela_fake()
    except SigaaParseError as error:
        with operation("sync.task", task="sync_grades"):
            log_parse_error(error, route="/classrooms/grades")
            # Uma segunda captura da mesma instância não deve duplicar o log.
            log_parse_error(error, route="/classrooms/grades")

    parse_events = [r for r in _records(caplog) if r["event"] == "sigaa.parse_failed"]
    assert len(parse_events) == 1
    entry = parse_events[0]
    assert entry["level"] == "ERROR"
    assert entry["route"] == "/classrooms/grades"
    assert entry["task"] == "sync_grades"
    assert entry["error_type"] == "SigaaParseError"
    assert entry["error_file"] == "test_parse_error_log.py"
    assert entry["error_function"] == "_parse_tabela_fake"
    assert isinstance(entry["error_line"], int)
    assert entry["error_message"] == "Tabela esperada ausente"
    assert "_parse_tabela_fake" in entry["error_traceback"]
    assert "Tabela esperada ausente" in entry["error_traceback"]
    assert entry["sigaa_method"] == "POST"
    assert entry["sigaa_status_code"] == 200
    assert (
        entry["sigaa_url"]
        == "https://sigaa.unb.br/sigaa/x.jsf;jsessionid=[REDACTED]?id=7&ticket=[REDACTED]"
    )
    assert "<p>conteudo</p>" in entry["sigaa_html"]
    assert "VS1" not in entry["sigaa_html"]
    assert "TOK1" not in caplog.text
    assert "ST-9" not in caplog.text


def test_emite_sigaa_parse_failed_sem_html_quando_erro_vem_de_binario(caplog):
    caplog.set_level(logging.INFO, logger="followw")
    try:
        raise SigaaParseError("PDF inválido")
    except SigaaParseError as error:
        log_parse_error(error)

    parse_events = [r for r in _records(caplog) if r["event"] == "sigaa.parse_failed"]
    assert len(parse_events) == 1
    entry = parse_events[0]
    assert entry["error_message"] == "PDF inválido"
    assert "SigaaParseError: PDF inválido" in entry["error_traceback"]
    assert "sigaa_html" not in entry
    assert "sigaa_url" not in entry


def test_desembrulha_sigaa_parse_error_encadeado_por_cause(caplog):
    caplog.set_level(logging.INFO, logger="followw")
    try:
        try:
            raise SigaaParseError("Bloco de perfil ausente", html="<html>vazio</html>")
        except SigaaParseError as cause:
            raise ProfileReadFailedAfterEdit(
                photo=None, bio="nova bio", confirmed_at=datetime.now(UTC)
            ) from cause
    except ProfileReadFailedAfterEdit as error:
        log_parse_error(error)

    parse_events = [r for r in _records(caplog) if r["event"] == "sigaa.parse_failed"]
    assert len(parse_events) == 1
    assert parse_events[0]["error_message"] == "Bloco de perfil ausente"
    assert parse_events[0]["sigaa_html"] == "<html>vazio</html>"


def test_ignora_outras_excecoes(caplog):
    caplog.set_level(logging.INFO, logger="followw")
    log_parse_error(ValueError("segredo"))
    log_parse_error(SigaaError("outro segredo"))
    assert _records(caplog) == []


@pytest.mark.parametrize(
    ("linha", "erro"),
    [
        ("  2025.1 * MAT4321 Cálculo\tAPR", "Componente inválido"),
        ("MAT4321 Cálculo 60 01 93,5 XX APR", "Menção inválida"),
        ("MAT4321 Cálculo 60 01 93,5 MS NOVA", "Situação inválida"),
    ],
)
def test_log_do_historico_preserva_linha_original(monkeypatch, caplog, linha, erro):
    matricula = "251987654"
    texto = (
        f"Matrícula: {matricula}\nCurrículo: 6360/2 - 2024.2\n"
        "Componentes Curriculares Cursados/Cursando\nNota Situação\n\n"
        f"{linha}\nLegenda"
    )
    monkeypatch.setattr(transcript, "extract_text", lambda *a, **kw: texto)
    with (
        pytest.raises(SigaaParseError, match=erro),
        operation("sync.task", task="sync_transcript"),
    ):
        transcript.parse_transcript(b"", matricula)

    [entry] = [r for r in _records(caplog) if r["event"] == "sigaa.parse_failed"]
    assert entry["sigaa_pdf_line"] == 6
    assert entry["sigaa_pdf_excerpt"] == linha
    assert linha not in entry["error_traceback"]
    assert "sigaa_html" not in entry
    assert matricula not in caplog.text
    assert "6360/2" not in caplog.text


@pytest.mark.parametrize("rotulo", ["Versão", "Matriz", "Estrutura"])
def test_curriculo_ausente_registra_seis_linhas_academicas_nao_vazias(
    monkeypatch, caplog, rotulo
):
    matricula = "251987654"
    texto = f"""Nome: Ana Silva
Matrícula: {matricula}
CPF: 123.456.789-10
Curso:                   COMPUTAÇÃO
\n\n\n\n\n
Status: ATIVO      Índices Acadêmicos
Ênfase: -          IRA: 4.4321    MP: 4.321
Turno: Diurno
{rotulo}: 6360/-2 - 2024.2
Reconhecimento do Curso: Portaria 123
Forma de Ingresso: Vestibular
Componentes Curriculares Cursados/Cursando
MAT4321 Cálculo 60 01 90,0 SS APR"""
    monkeypatch.setattr(transcript, "extract_text", lambda *a, **kw: texto)
    with (
        pytest.raises(SigaaParseError, match="Currículo ausente"),
        operation("sync.task", task="sync_transcript"),
    ):
        transcript.parse_transcript(b"", matricula)

    [entry] = [r for r in _records(caplog) if r["event"] == "sigaa.parse_failed"]
    assert entry["sigaa_pdf_line"] == 4
    assert entry["sigaa_pdf_excerpt"] == (
        "Curso: COMPUTAÇÃO\nStatus: ATIVO\nÊnfase: -\nTurno: Diurno\n"
        f"{rotulo}: 6360/-2 - 2024.2\nReconhecimento do Curso: Portaria 123"
    )
    for value in (
        "Ana Silva",
        matricula,
        "123.456",
        "4.4321",
        "4.321",
        "Vestibular",
        "MAT4321",
    ):
        assert value not in caplog.text


def test_erro_ao_extrair_pdf_nao_registra_conteudo_da_excecao(monkeypatch, caplog):
    matricula = "251987654"

    def falha(_):
        raise ValueError(f"documento privado {matricula}")

    monkeypatch.setattr("sigaa_client.utils.pdf.PdfReader", falha)
    with pytest.raises(SigaaParseError), operation("sync.task", task="sync_transcript"):
        transcript.parse_transcript(b"", matricula)

    [entry] = [r for r in _records(caplog) if r["event"] == "sigaa.parse_failed"]
    assert "sigaa_pdf_excerpt" not in entry
    assert "sigaa_pdf_line" not in entry
    assert "documento privado" not in caplog.text
    assert matricula not in caplog.text
