import re
from asyncio import Lock
from collections.abc import Mapping
from dataclasses import dataclass

import httpx
from bs4 import BeautifulSoup, Tag

from ..config import DASHBOARD_PATH
from ..exceptions import (
    InstitutionalEvaluationAlreadyAnswered,
    InstitutionalEvaluationNotFound,
    InstitutionalEvaluationWriteUnconfirmed,
    SessionExpired,
    SessionRenewed,
    SigaaError,
    SigaaParseError,
)
from ..models import InstitutionalEvaluation, InstitutionalQuestionnaire
from ..utils.jsf import (
    build_menu_action,
    build_postback,
    link_params,
    read_form,
    read_viewstate,
)
from ..utils.parse_context import capture_parse_error, parse_html
from ..utils.parsing import clean_text, lookup_key, parse_datetime
from .institutional_evaluation_answers import (
    build_evaluation_submit,
    normalize_answers,
    read_write_confirmation,
    reflects_answers,
)
from .institutional_questionnaire import parse_questionnaire, read_questionnaire_form
from .session import Session

_MENU_FORM_ID = "menu:form_menu_discente"
_LIST_FORM_ID = "form"
_INTRO_TITLE = "Avaliação Institucional"
_INTRO_LINK_TEXT = "Preencher Avaliação"
_SAVE_COMMAND = "Salvar"
_FINALIZE_COMMAND = "Finalizar"
_PROFILE_COLUMN = "Perfil Entrevistado"
_ALREADY_ANSWERED_MESSAGE = "avaliacao institucional ja realizada"
_INELIGIBLE_RE = re.compile(
    r"somente discentes de graduacao ativos podem preencher a avaliacao institucional\.?"
    r"|nao e possivel realizar a avaliacao porque voce nao esta matriculado "
    r"em alguma turma de graduacao em \d{4}\.\d\.?"
)


@dataclass(frozen=True)
class _Listing:
    menu_action: str
    heading: str
    columns: tuple[str, ...]
    link_id: re.Pattern[str]
    skip_rows_without_link: bool = False
    answered: bool = False


_CURRENT = _Listing(
    menu_action=(
        "menu_form_menu_discente_discente_menu:A]"
        "#{ calendarioAvaliacaoInstitucionalBean.listar }"
    ),
    heading="Lista de Avaliações Institucionais",
    columns=(
        "Ano-Período",
        "Formulário",
        _PROFILE_COLUMN,
        "Ensino à Distância",
        "Período de Resposta",
    ),
    link_id=re.compile(r"form:responder"),
)
_PREVIOUS = _Listing(
    menu_action=(
        "menu_form_menu_discente_discente_menu:A]"
        "#{ avaliacaoInstitucionalAnterior.listaAnterior }"
    ),
    heading="Lista de Avaliações Institucionais Anteriores",
    columns=(
        "Ano-Período",
        "Formulário",
        "Ensino à Distância",
        "Período de Resposta",
    ),
    link_id=re.compile(r":rever"),
    skip_rows_without_link=True,
    answered=True,
)
_LIST_CAPTION = "Lista de Avaliações Institucionais"
_SEMESTER_RE = re.compile(r"\d{4}\.\d+")
_RESPONSE_PERIOD_RE = re.compile(r"(\d{2}/\d{2}/\d{4})\s+[aà]\s+(\d{2}/\d{2}/\d{4})")


class InstitutionalEvaluations:
    def __init__(self, session: Session) -> None:
        self._session = session
        self._lock = Lock()

    async def list_evaluations(self) -> list[InstitutionalEvaluation]:
        """Avaliações da lista atual; o SIGAA só revela as respondidas ao abri-las."""
        async with self._lock:
            try:
                return await self._list_current(allow_renewal=True)
            except SessionRenewed:
                return await self._list_current(allow_renewal=False)

    async def list_previous_evaluations(self) -> list[InstitutionalEvaluation]:
        return await self._list(_PREVIOUS)

    async def get_previous_questionnaire(
        self, sigaa_id: int
    ) -> InstitutionalQuestionnaire:
        async with self._lock:
            try:
                evaluation, page = await self._open_previous(
                    sigaa_id, allow_renewal=True
                )
            except SessionRenewed:
                evaluation, page = await self._open_previous(
                    sigaa_id, allow_renewal=False
                )
        with capture_parse_error(page):
            return parse_questionnaire(page, evaluation)

    async def _list_current(
        self, *, allow_renewal: bool
    ) -> list[InstitutionalEvaluation]:
        page = await self._open_listing(_CURRENT, allow_renewal=allow_renewal)
        with capture_parse_error(page):
            evaluations = [item for item, _ in _parse_evaluations(page, _CURRENT)]
        visible = []
        for item in evaluations:
            try:
                await self._follow_evaluation(
                    item.sigaa_id, allow_renewal=allow_renewal
                )
            except InstitutionalEvaluationAlreadyAnswered:
                item = item.model_copy(update={"answered": True})
            except InstitutionalEvaluationNotFound:
                continue
            visible.append(item)
        return visible

    async def _list(self, listing: _Listing) -> list[InstitutionalEvaluation]:
        async with self._lock:
            try:
                page = await self._open_listing(listing, allow_renewal=True)
            except SessionRenewed:
                page = await self._open_listing(listing, allow_renewal=False)
        with capture_parse_error(page):
            return [evaluation for evaluation, _ in _parse_evaluations(page, listing)]

    async def get_questionnaire(self, sigaa_id: int) -> InstitutionalQuestionnaire:
        async with self._lock:
            evaluation, page = await self._read_questionnaire(sigaa_id)
        with capture_parse_error(page):
            return parse_questionnaire(page, evaluation)

    async def save_draft(
        self, sigaa_id: int, answers: Mapping[str, str | None]
    ) -> InstitutionalQuestionnaire:
        async with self._lock:
            values, _ = await self._write_answers(sigaa_id, answers, _SAVE_COMMAND)
            try:
                evaluation, page = await self._read_questionnaire(sigaa_id)
                with capture_parse_error(page):
                    saved = parse_questionnaire(page, evaluation)
            except (SigaaError, httpx.HTTPError) as error:
                raise InstitutionalEvaluationWriteUnconfirmed(
                    "Não foi possível reabrir a avaliação para conferir o rascunho."
                ) from error
        if not reflects_answers(saved, values):
            raise InstitutionalEvaluationWriteUnconfirmed(
                "O rascunho reaberto não contém todas as alterações enviadas."
            )
        return saved

    async def submit_evaluation(
        self, sigaa_id: int, answers: Mapping[str, str | None] | None = None
    ) -> str:
        async with self._lock:
            _, confirmation = await self._write_answers(
                sigaa_id, answers or {}, _FINALIZE_COMMAND
            )
        if confirmation is None:
            raise InstitutionalEvaluationWriteUnconfirmed(
                "O SIGAA não devolveu confirmação de finalização da avaliação."
            )
        return confirmation

    async def _write_answers(
        self, sigaa_id: int, answers: Mapping[str, str | None], command: str
    ) -> tuple[dict[str, str], str | None]:
        evaluation, page = await self._read_questionnaire(sigaa_id)
        with capture_parse_error(page):
            questionnaire = parse_questionnaire(page, evaluation)
            values = normalize_answers(questionnaire, answers)
            action, payload = build_evaluation_submit(
                read_questionnaire_form(page), command, values
            )
        try:
            response = await self._session.post(
                action, data=payload, allow_renewal=False
            )
        except (SessionExpired, httpx.HTTPError) as error:
            raise InstitutionalEvaluationWriteUnconfirmed(
                f"Não foi possível confirmar a ação `{command}` da avaliação no SIGAA."
            ) from error
        with capture_parse_error(response):
            return values, read_write_confirmation(BeautifulSoup(response.text, "lxml"))

    async def _read_questionnaire(
        self, sigaa_id: int
    ) -> tuple[InstitutionalEvaluation, BeautifulSoup]:
        try:
            return await self._open_questionnaire(sigaa_id, allow_renewal=True)
        except SessionRenewed:
            return await self._open_questionnaire(sigaa_id, allow_renewal=False)

    async def _follow_evaluation(
        self, sigaa_id: int, *, allow_renewal: bool
    ) -> tuple[InstitutionalEvaluation, BeautifulSoup]:
        page = await self._open_listing(_CURRENT, allow_renewal=allow_renewal)
        with capture_parse_error(page):
            evaluation, link = _find_evaluation(page, _CURRENT, sigaa_id)
            form = read_form(page, _LIST_FORM_ID)
        intro = await self._follow_link(
            form, link, source=page, allow_renewal=allow_renewal
        )
        for item in intro.select("#painel-erros li"):
            message = clean_text(item)
            key = lookup_key(message)
            if _ALREADY_ANSWERED_MESSAGE in key:
                raise InstitutionalEvaluationAlreadyAnswered(
                    "O SIGAA informa que a avaliação já foi respondida."
                )
            if _INELIGIBLE_RE.fullmatch(key):
                raise InstitutionalEvaluationNotFound(message)
        return evaluation, intro

    async def _open_questionnaire(
        self, sigaa_id: int, *, allow_renewal: bool
    ) -> tuple[InstitutionalEvaluation, BeautifulSoup]:
        evaluation, intro = await self._follow_evaluation(
            sigaa_id, allow_renewal=allow_renewal
        )
        with capture_parse_error(intro):
            heading = intro.select_one("#conteudo h2")
            link = next(
                (
                    link
                    for link in intro.select("#conteudo form a[onclick]")
                    if clean_text(link) == _INTRO_LINK_TEXT
                ),
                None,
            )
            if heading is None or clean_text(heading) != _INTRO_TITLE or link is None:
                raise SigaaParseError(
                    "Tela inicial da avaliação institucional incompleta."
                )
            form = link.find_parent("form")

        questionnaire = await self._follow_link(
            form, link, source=intro, allow_renewal=allow_renewal
        )
        return evaluation, questionnaire

    async def _open_previous(
        self, sigaa_id: int, *, allow_renewal: bool
    ) -> tuple[InstitutionalEvaluation, BeautifulSoup]:
        page = await self._open_listing(_PREVIOUS, allow_renewal=allow_renewal)
        with capture_parse_error(page):
            evaluation, link = _find_evaluation(page, _PREVIOUS, sigaa_id)
            form = link.find_parent("form")
            if form is None:
                raise SigaaParseError("Form ausente na lista de avaliações anteriores.")
        return evaluation, await self._follow_link(
            form, link, source=page, allow_renewal=allow_renewal
        )

    async def _follow_link(
        self,
        form: Tag,
        link: Tag,
        *,
        source: BeautifulSoup,
        allow_renewal: bool,
    ) -> BeautifulSoup:
        with capture_parse_error(source):
            params = link_params(link)
            if not params:
                raise SigaaParseError(
                    "Ação JSF ausente no link da avaliação institucional."
                )
            action, payload = build_postback(form, params, read_viewstate(form))
        response = await self._session.post(
            action, data=payload, allow_renewal=allow_renewal
        )
        return parse_html(response)

    async def _open_listing(
        self, listing: _Listing, *, allow_renewal: bool
    ) -> BeautifulSoup:
        response = await self._session.get(DASHBOARD_PATH, allow_renewal=allow_renewal)
        with capture_parse_error(response):
            form = read_form(BeautifulSoup(response.text, "lxml"), _MENU_FORM_ID)
            read_viewstate(form)
            action, payload = build_menu_action(form, listing.menu_action)
        response = await self._session.post(
            action, data=payload, allow_renewal=allow_renewal
        )
        return parse_html(response)


def _find_evaluation(
    page: BeautifulSoup, listing: _Listing, sigaa_id: int
) -> tuple[InstitutionalEvaluation, Tag]:
    for evaluation, link in _parse_evaluations(page, listing):
        if evaluation.sigaa_id == sigaa_id:
            return evaluation, link
    raise InstitutionalEvaluationNotFound(
        "Avaliação indisponível na lista do discente."
    )


def _parse_evaluations(
    page: BeautifulSoup, listing: _Listing
) -> list[tuple[InstitutionalEvaluation, Tag]]:
    heading = page.select_one("#conteudo h2")
    if heading is None or not clean_text(heading).endswith(listing.heading):
        raise SigaaParseError(
            "Tela de lista de avaliações institucionais não encontrada."
        )

    caption = next(
        (
            caption
            for caption in page.select("#conteudo table.formulario > caption")
            if clean_text(caption) == _LIST_CAPTION
        ),
        None,
    )
    if caption is None:
        raise SigaaParseError("Tabela de avaliações institucionais não encontrada.")
    rows = caption.parent.select("thead > tr, tbody > tr, :scope > tr")
    columns = _row_texts(rows[0])[: len(listing.columns)] if rows else ()
    if columns != listing.columns:
        raise SigaaParseError(
            "Colunas inesperadas na lista de avaliações institucionais."
        )
    parsed = [_parse_evaluation(row, listing) for row in rows[1:]]
    return [item for item in parsed if item is not None]


def _row_texts(row: Tag) -> tuple[str, ...]:
    return tuple(
        clean_text(cell) for cell in row.find_all(["td", "th"], recursive=False)
    )


def _parse_evaluation(
    row: Tag, listing: _Listing
) -> tuple[InstitutionalEvaluation, Tag] | None:
    texts = _row_texts(row)
    if len(texts) < len(listing.columns):
        raise SigaaParseError("Linha incompleta na lista de avaliações institucionais.")
    cells = dict(zip(listing.columns, texts, strict=False))
    link = row.find("a", id=listing.link_id)
    if link is None and listing.skip_rows_without_link:
        return None
    sigaa_id = link_params(link).get("id", "") if link is not None else ""
    if link is None or not sigaa_id.isascii() or not sigaa_id.isdecimal():
        raise SigaaParseError("Link sem ID na lista de avaliações institucionais.")

    semester = cells["Ano-Período"]
    title = cells["Formulário"]
    profile = cells.get(_PROFILE_COLUMN)
    distance_learning = lookup_key(cells["Ensino à Distância"])
    dates = _RESPONSE_PERIOD_RE.fullmatch(cells["Período de Resposta"])
    if (
        not _SEMESTER_RE.fullmatch(semester)
        or not title
        or profile == ""
        or distance_learning not in {"sim", "nao"}
        or dates is None
    ):
        raise SigaaParseError(
            "Campos inesperados na lista de avaliações institucionais."
        )

    evaluation = InstitutionalEvaluation(
        sigaa_id=int(sigaa_id),
        semester=semester,
        title=title,
        respondent_profile=profile,
        distance_learning=distance_learning == "sim",
        response_starts_on=parse_datetime(
            dates[1], "%d/%m/%Y", "do início da avaliação institucional"
        ).date(),
        response_ends_on=parse_datetime(
            dates[2], "%d/%m/%Y", "do fim da avaliação institucional"
        ).date(),
        answered=listing.answered,
    )
    return evaluation, link
