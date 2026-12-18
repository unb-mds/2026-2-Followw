import asyncio
import re
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import AsyncExitStack, asynccontextmanager
from functools import partial
from urllib.parse import urljoin

from bs4 import BeautifulSoup, Tag

from ..config import (
    CLASSROOMS_PATH,
    DASHBOARD_PATH,
    PARTICIPANTS_PATH,
    PARTICIPANTS_TIMEOUT,
    SIGAA_BASE_URL,
)
from ..exceptions import (
    ClassroomNotFound,
    NewsNotFound,
    SessionExpired,
    SessionRenewed,
    SigaaParseError,
)
from ..models import (
    AttendanceEntry,
    AttendanceStatus,
    Classroom,
    ClassroomAttendance,
    ClassroomFrequency,
    ClassroomGrade,
    ClassroomMember,
    ClassroomPost,
    ClassroomProgress,
    ClassroomRole,
    ClassroomTeachingPlan,
    DashboardPost,
    Grade,
    MaterialFile,
    News,
    NewsAttachment,
    StatisticsShare,
    StudentSituation,
    Subject,
)
from ..utils.jsf import (
    build_menu_action,
    build_postback,
    link_params,
    read_form,
    read_viewstate,
)
from ..utils.parse_context import capture_parse_error, html_page
from ..utils.parsing import (
    clean_text,
    institutional_email,
    lookup_key,
    parse_datetime,
    photo_url,
    schedule_code,
    split_course,
    split_location,
    to_markdown,
    visible_text,
)
from .classroom_navigation import open_menu, open_topics
from .materials import download_material
from .posts import (
    _parse_assessments,
    _parse_dashboard_posts,
    _parse_topics,
)
from .session import Session
from .statistics_chart import legend_percentages
from .teaching_plan import _parse_teaching_plan

CLASSROOM_ID_FIELD = "frontEndIdTurma"
FREQUENCY_MENU_LABEL = "Frequência"
GRADES_FORM_ID = "menu:form_menu_discente"
GRADES_MENU_ACTION = (
    "menu_form_menu_discente_discente_menu:A]#{ relatorioNotasAluno.gerarRelatorio }"
)
GRADES_REPORT_TITLE = "Relatório de Notas do(a) Aluno(a)"
GRADES_RESULT_LABEL = "Resultado"
STATISTICS_MENU_LABEL = "Situação dos Discentes"
NEWS_MENU_LABEL = "Notícias"
NEWS_ID_FIELD = "id"
NEWS_DETAIL_LEGEND = "Visualização de Notícia"
PROGRESS_PANEL_LABEL = "Andamento das Aulas"
ASSESSMENTS_MENU_LABEL = "Avaliações"
TEACHING_PLAN_MENU_LABEL = "Plano de Ensino"

# O gráfico de situação não escreve os rótulos em lugar nenhum além da própria
# imagem — a legenda traz sempre estas situações, sempre nesta ordem.
SITUATIONS = (
    StudentSituation.APROVADO,
    StudentSituation.REPROVADO,
    StudentSituation.REPROVADO_POR_FALTAS,
    StudentSituation.REPROVADO_POR_MEDIA_E_POR_FALTAS,
    StudentSituation.APROVADO_POR_NOTA,
    StudentSituation.REPROVADO_POR_NOTA,
    StudentSituation.REPROVADO_POR_NOTA_E_FALTAS,
    StudentSituation.TRANCADO,
    StudentSituation.MATRICULADO,
)

# Uma tela da turma virtual, aberta com a turma já carregada na sessão.
OpenScreen = Callable[[Session, bool, str], Awaitable[str]]

# Outro client na mesma sessão do SIGAA pode trocar a turma no meio da leitura.
_SCREEN_ATTEMPTS = 3

_SEMESTER_RE = re.compile(r"^\d{4}\.\d$")
_MONTH_YEAR_RE = re.compile(r"^(\d{1,2})/(\d{4})$")
_ROW_ID_RE = re.compile(r"^linha_(\d+)$")
_HOURS_RE = re.compile(r"(\d+)")
_PERSON_ID_RE = re.compile(r"'idPessoa'\s*:\s*(\d+)")
_CONTEXT_RE = re.compile(r'var nomeTurma\s*=\s*"(.*?)";')
# `Turma: FGA0146 - ESTRUTURAS DE DADOS 1 (2026.2 - T01)` ou anual `(2020 - TA)`.
_CONTEXT_CLASSROOM_RE = re.compile(
    r"Turma:\s*(?P<code>\w+).*\((?P<semester>\d{4}(?:\.\d)?)\s*-\s*T?(?P<number>[\w-]+)\)"
)
_NO_GRADE = ("", "-", "--")
_NUMBER_RE = re.compile(r"(\d+)")
_LEADING_NUMBER_RE = re.compile(r"^\s*(\d+)")
_COUNTS_RE = re.compile(r"(\d+)\s*/\s*(\d+)")
_ABSENCES_RE = re.compile(r"(\d+)\s*Falta", re.IGNORECASE)
_NOT_LAUNCHED_RE = re.compile(r"frequência ainda não foi lançada", re.IGNORECASE)

_STATUSES = {
    "presente": AttendanceStatus.PRESENTE,
    "nao registrada": AttendanceStatus.NAO_REGISTRADA,
}


class Classrooms:
    def __init__(self, session: Session) -> None:
        self._session = session
        self._context_lock = asyncio.Lock()

    async def list_classrooms(self) -> list[Classroom]:
        classrooms, dashboard = await asyncio.gather(
            self._get(CLASSROOMS_PATH), self._get(DASHBOARD_PATH)
        )
        with capture_parse_error(classrooms):
            history = _parse_history(classrooms)
        with capture_parse_error(dashboard):
            active = _parse_dashboard(dashboard)
        merged = [_merge(entry, active.get(key)) for key, entry in history.items()]
        return merged + [entry for key, entry in active.items() if key not in history]

    async def list_dashboard_posts(self) -> list[DashboardPost]:
        """Notícias, avaliações e tarefas recentes da home, de todas as turmas atuais."""
        page = await self._get(DASHBOARD_PATH)
        with capture_parse_error(page):
            return _parse_dashboard_posts(
                BeautifulSoup(page, "lxml"), _parse_dashboard(page).values()
            )

    async def list_classroom_members(self, classroom_id: str) -> list[ClassroomMember]:
        page = await self._read_screen(classroom_id, _open_participants)
        with capture_parse_error(page):
            soup = BeautifulSoup(page, "lxml")
            return [
                *_parse_members(soup, "Docentes", ClassroomRole.PROFESSOR),
                *_parse_members(soup, "Discentes", ClassroomRole.ALUNO),
            ]

    async def get_classroom_frequency(self, classroom_id: str) -> ClassroomFrequency:
        page = await self._read_screen(classroom_id, _open_frequency)
        with capture_parse_error(page):
            return _parse_frequency(BeautifulSoup(page, "lxml"))

    async def get_classroom_teaching_plan(
        self, classroom_id: str
    ) -> ClassroomTeachingPlan | None:
        page = await self._read_screen(classroom_id, _open_teaching_plan)
        with capture_parse_error(page):
            return _parse_teaching_plan(BeautifulSoup(page, "lxml"))

    async def list_grades(self) -> list[ClassroomGrade]:
        """Todas as menções de todos os semestres, num único relatório."""
        # O relogin invalida o ViewState do postback: relê o portal uma vez.
        try:
            page = await _open_grades(self._session, allow_renewal=True)
        except SessionRenewed:
            page = await _open_grades(self._session, allow_renewal=False)
        with capture_parse_error(page):
            return _parse_grades(BeautifulSoup(page, "lxml"))

    async def get_classroom_statistics(
        self, classroom_id: str
    ) -> tuple[StatisticsShare, ...]:
        page = await self._read_screen(classroom_id, _open_statistics)
        # O gráfico já foi desenhado e tem URL própria: baixá-lo não depende
        # mais da turma que está aberta na sessão.
        with capture_parse_error(page):
            chart_url = _chart_source(BeautifulSoup(page, "lxml"))
        chart = await self._session.get(chart_url)
        with capture_parse_error(chart, include_html=False):
            return _parse_statistics(chart.content)

    async def list_classroom_news(self, classroom_id: str) -> list[News]:
        page = await self._read_screen(classroom_id, _open_news)
        with capture_parse_error(page):
            return _parse_news_list(BeautifulSoup(page, "lxml"))

    async def list_classroom_posts(self, classroom_id: str) -> list[ClassroomPost]:
        async def read_all(
            expected: Classroom, entry: str, allow_renewal: bool
        ) -> list[ClassroomPost]:
            topics_page = await open_topics(self._session, allow_renewal, page=entry)
            with capture_parse_error(topics_page):
                _assert_context(topics_page, expected)
                posts = _parse_topics(BeautifulSoup(topics_page, "lxml"))

            assessments_page = await open_menu(
                self._session, ASSESSMENTS_MENU_LABEL, allow_renewal, page=topics_page
            )
            with capture_parse_error(assessments_page):
                _assert_context(assessments_page, expected)
                posts.extend(
                    _parse_assessments(BeautifulSoup(assessments_page, "lxml"))
                )

            news_page = await open_menu(
                self._session, NEWS_MENU_LABEL, allow_renewal, page=assessments_page
            )
            with capture_parse_error(news_page):
                _assert_context(news_page, expected)
                posts.extend(
                    ClassroomPost.from_news(news)
                    for news in _parse_news_list(BeautifulSoup(news_page, "lxml"))
                )
            return posts

        return await self._in_classroom(classroom_id, read_all)

    async def get_classroom_news(self, classroom_id: str, news_id: int) -> News:
        page = await self._read_screen(
            classroom_id, partial(_open_news_detail, news_id)
        )
        with capture_parse_error(page):
            return _parse_news_detail(BeautifulSoup(page, "lxml"), news_id)

    async def _read_screen(self, classroom_id: str, open_screen: OpenScreen) -> str:
        async def read(expected: Classroom, entry: str, allow_renewal: bool) -> str:
            page = await open_screen(self._session, allow_renewal, entry)
            with capture_parse_error(page):
                _assert_context(page, expected)
            return page

        return await self._in_classroom(classroom_id, read)

    @asynccontextmanager
    async def download_classroom_material(
        self, classroom_id: str, material_id: str
    ) -> AsyncIterator[MaterialFile]:
        async with AsyncExitStack() as stack:

            async def download(
                expected: Classroom, entry: str, allow_renewal: bool
            ) -> MaterialFile:
                page = await open_topics(self._session, allow_renewal, page=entry)
                with capture_parse_error(page):
                    _assert_context(page, expected)
                return await stack.enter_async_context(
                    download_material(self._session, page, material_id, allow_renewal)
                )

            yield await self._in_classroom(classroom_id, download)

    async def _in_classroom[T](
        self,
        classroom_id: str,
        operation: Callable[[Classroom, str, bool], Awaitable[T]],
    ) -> T:
        # Protege a leitura e o início do download, que usam o contexto da turma.
        async with self._context_lock:
            renewed = False
            for attempt in range(_SCREEN_ATTEMPTS):
                try:
                    expected, entry = await self._enter_classroom(
                        classroom_id, allow_renewal=not renewed
                    )
                    return await operation(expected, entry, not renewed)
                except SessionRenewed:
                    renewed = True
                except _ContextSwitched:
                    if attempt == _SCREEN_ATTEMPTS - 1:
                        raise
        raise SessionExpired("Não foi possível restaurar o contexto da turma.")

    async def _get(self, path: str) -> str:
        response = await self._session.get(path)
        return html_page(response)

    async def _enter_classroom(
        self, classroom_id: str, *, allow_renewal: bool = True
    ) -> tuple[Classroom, str]:
        """Faz o postback de "Acessar Turma Virtual", que troca a turma da sessão.

        O contexto da turma vive na sessão, não na URL — sem esse passo,
        `participantes.jsf` devolve a turma que estiver carregada.
        """
        # O ViewState morre a cada postback, então a listagem é relida aqui.
        response = await self._session.get(CLASSROOMS_PATH, allow_renewal=allow_renewal)
        with capture_parse_error(response):
            soup = BeautifulSoup(response.text, "lxml")
            row = next(
                (
                    row
                    for row in _history_rows(soup)
                    if link_params(row[1]).get(CLASSROOM_ID_FIELD) == classroom_id
                ),
                None,
            )
            if row is None:
                raise ClassroomNotFound(
                    f"Turma `{classroom_id}` não está no histórico."
                )

            form = row[1].find_parent("form") or soup.find("form")
            if not isinstance(form, Tag):
                raise SigaaParseError("Form de acesso à turma não encontrado.")

            action, payload = build_postback(
                form, link_params(row[1]), read_viewstate(soup)
            )
            classroom = _classroom(row[0], row[1], semester=row[2])
        entered = await self._session.post(
            action, data=payload, allow_renewal=allow_renewal
        )
        return classroom, html_page(entered)


async def _open_participants(
    session: Session, allow_renewal: bool, _entry: str | None = None
) -> str:
    response = await session.get(
        PARTICIPANTS_PATH,
        retry_on_renewal=False,
        allow_renewal=allow_renewal,
        timeout=PARTICIPANTS_TIMEOUT,
    )
    return html_page(response)


async def _open_frequency(
    session: Session, allow_renewal: bool, entry: str | None = None
) -> str:
    return await open_menu(session, FREQUENCY_MENU_LABEL, allow_renewal, page=entry)


async def _open_teaching_plan(
    session: Session, allow_renewal: bool, entry: str | None = None
) -> str:
    return await open_menu(session, TEACHING_PLAN_MENU_LABEL, allow_renewal, page=entry)


async def _open_grades(session: Session, allow_renewal: bool) -> str:
    page = await session.get(DASHBOARD_PATH, allow_renewal=allow_renewal)
    with capture_parse_error(page):
        form = read_form(BeautifulSoup(page.text, "lxml"), GRADES_FORM_ID)
        # Falha antes do postback: sem ViewState, o SIGAA devolveria outra tela.
        read_viewstate(form)
        action, payload = build_menu_action(form, GRADES_MENU_ACTION)
    response = await session.post(action, data=payload, allow_renewal=allow_renewal)
    return html_page(response)


async def _open_statistics(
    session: Session, allow_renewal: bool, entry: str | None = None
) -> str:
    return await open_menu(session, STATISTICS_MENU_LABEL, allow_renewal, page=entry)


async def _open_news(
    session: Session, allow_renewal: bool, entry: str | None = None
) -> str:
    return await open_menu(session, NEWS_MENU_LABEL, allow_renewal, page=entry)


async def _open_news_detail(
    news_id: int, session: Session, allow_renewal: bool, entry: str | None = None
) -> str:
    page = await _open_news(session, allow_renewal, entry)
    with capture_parse_error(page):
        soup = BeautifulSoup(page, "lxml")
        anchor = next(
            (
                link
                for link in soup.select("table.listing a")
                if link_params(link).get(NEWS_ID_FIELD) == str(news_id)
            ),
            None,
        )
        form = anchor.find_parent("form") if anchor is not None else None
        # Sem a notícia, devolve a listagem: se a turma foi trocada, `_assert_context`
        # pega; se não, o parse da visualização acusa a notícia ausente.
        if anchor is None or not isinstance(form, Tag):
            return page

        action, payload = build_postback(
            form, link_params(anchor), read_viewstate(soup)
        )
    response = await session.post(action, data=payload, allow_renewal=allow_renewal)
    return html_page(response)


def _news_fieldset(soup: BeautifulSoup, legend: str) -> Tag | None:
    heading = next(
        (tag for tag in soup.find_all("legend") if clean_text(tag) == legend), None
    )
    fieldset = heading.find_parent("fieldset") if heading is not None else None
    return fieldset if isinstance(fieldset, Tag) else None


def _parse_news_list(soup: BeautifulSoup) -> list[News]:
    fieldset = _news_fieldset(soup, NEWS_MENU_LABEL)
    if fieldset is None:
        raise SigaaParseError("Listagem de notícias não encontrada na turma.")

    table = fieldset.find("table", class_="listing")
    if not isinstance(table, Tag):
        return []

    news = []
    for row in table.select("tbody tr"):
        cells = row.find_all("td")
        anchor = row.find("a")
        news_id = link_params(anchor).get(NEWS_ID_FIELD) if anchor else None
        if len(cells) < 2 or news_id is None:
            raise SigaaParseError("Linha da listagem de notícias fora do formato.")

        news.append(
            News(
                id=int(news_id),
                title=clean_text(cells[0]),
                published_on=parse_datetime(
                    clean_text(cells[1]), "%d/%m/%Y", "da listagem de notícias"
                ).date(),
            )
        )
    return news


def _parse_news_detail(soup: BeautifulSoup, news_id: int) -> News:
    fieldset = _news_fieldset(soup, NEWS_DETAIL_LEGEND)
    if fieldset is None:
        if not any(item.id == news_id for item in _parse_news_list(soup)):
            raise NewsNotFound(f"Notícia `{news_id}` não encontrada na turma.")
        raise SigaaParseError(f"Notícia `{news_id}` não encontrada na turma.")

    fields: dict[str, Tag] = {}
    for item in fieldset.select("ul.form > li"):
        label = item.find("label")
        value = item.find("span")
        if isinstance(label, Tag) and isinstance(value, Tag):
            fields[clean_text(label).rstrip(":").lower()] = value

    title, published = fields.get("título"), fields.get("data")
    if title is None or published is None:
        raise SigaaParseError(f"Notícia `{news_id}` sem título ou data.")

    published_at = parse_datetime(clean_text(published), "%d/%m/%Y %H:%M", "da notícia")
    body = fieldset.select_one("td.conteudoNoticia > div")
    attachment = fields.get("anexo")
    return News(
        id=news_id,
        title=clean_text(title),
        published_on=published_at.date(),
        published_at=published_at,
        content=to_markdown(body) if body is not None else None,
        attachments=tuple(
            NewsAttachment(
                name=clean_text(link), url=urljoin(SIGAA_BASE_URL, str(link["href"]))
            )
            for link in (attachment.find_all("a", href=True) if attachment else [])
        ),
    )


def _chart_source(soup: BeautifulSoup) -> str:
    content = soup.find("div", id="conteudo")
    image = content.find("img") if isinstance(content, Tag) else None
    if not isinstance(image, Tag) or not image.get("src"):
        raise SigaaParseError("Gráfico de estatísticas não encontrado na turma.")
    return str(image["src"])


def _parse_statistics(chart: bytes) -> tuple[StatisticsShare, ...]:
    shares = legend_percentages(chart)
    if len(shares) != len(SITUATIONS):
        raise SigaaParseError(
            f"A legenda do gráfico trouxe {len(shares)} situações, "
            f"e não as {len(SITUATIONS)} conhecidas."
        )
    return tuple(
        StatisticsShare(situation=situation, percentage=percentage)
        for situation, percentage in zip(SITUATIONS, shares, strict=True)
    )


def _parse_frequency(soup: BeautifulSoup) -> ClassroomFrequency:
    return ClassroomFrequency(
        progress=_parse_progress(soup), frequency=_parse_attendance(soup)
    )


def _parse_progress(soup: BeautifulSoup) -> ClassroomProgress:
    label = soup.find(string=re.compile(PROGRESS_PANEL_LABEL))
    panel = label.find_next("div", class_="rich-stglpanel-body") if label else None
    bar = panel.find("div", class_="progress-bar") if isinstance(panel, Tag) else None
    counts = _COUNTS_RE.search(clean_text(panel)) if isinstance(panel, Tag) else None
    percentage = _NUMBER_RE.search(clean_text(bar)) if isinstance(bar, Tag) else None
    if counts is None or percentage is None:
        raise SigaaParseError(f"`{PROGRESS_PANEL_LABEL}` não encontrado na turma.")

    return ClassroomProgress(
        taught=int(counts.group(1)),
        total=int(counts.group(2)),
        percentage=int(percentage.group(1)),
    )


def _parse_attendance(soup: BeautifulSoup) -> ClassroomAttendance | None:
    """`None` quando o docente ainda não lançou frequência nenhuma."""
    content = soup.find("div", id="conteudo")
    if not isinstance(content, Tag):
        raise SigaaParseError("Mapa de frequências não encontrado na turma.")
    if _NOT_LAUNCHED_RE.search(clean_text(content)):
        return None

    table = content.find("table", class_="listing")
    totals = content.find("div", class_="botoes-show")
    if not (isinstance(table, Tag) and isinstance(totals, Tag)):
        raise SigaaParseError("Mapa de frequências sem tabela ou totais.")

    entries = _parse_entries(table)
    if "total de faltas" in lookup_key(clean_text(totals)):
        return ClassroomAttendance(
            entries=entries,
            absences=_total(totals, "Total de Faltas"),
            max_absences=_total(totals, "Máximo de Faltas Permitido"),
        )

    return ClassroomAttendance(
        entries=entries,
        attended=_total(totals, "Presenças Registradas"),
        registered=_total(totals, "Número de Aulas com Registro"),
        registered_percentage=_total(
            totals, "Porcentagem de Frequência em relação as Aulas"
        ),
        total=_total(totals, "Número de Aulas definidas"),
        total_percentage=_total(totals, "Porcentagem de Frequência em relação a CH"),
    )


def _parse_entries(table: Tag) -> tuple[AttendanceEntry, ...]:
    entries = []
    for row in table.find_all("tr"):
        cells = row.find_all("td")
        if len(cells) == 2:
            entries.append(_entry(clean_text(cells[0]), clean_text(cells[1])))
    return tuple(entries)


def _entry(day: str, situation: str) -> AttendanceEntry:
    occurred_on = parse_datetime(day, "%d/%m/%Y", "do mapa de frequências").date()

    absences = _ABSENCES_RE.search(situation)
    if absences is not None:
        return AttendanceEntry(
            occurred_on=occurred_on,
            status=AttendanceStatus.FALTA,
            absences=int(absences.group(1)),
        )

    status = _STATUSES.get(lookup_key(situation))
    if status is None:
        raise SigaaParseError(
            f"Situação `{situation}` desconhecida no mapa de frequências."
        )
    return AttendanceEntry(occurred_on=occurred_on, status=status)


def _total(totals: Tag, label: str) -> int:
    """O valor vem solto após `<b>` ou dentro de `<span>` quando a frequência está baixa."""
    key = lookup_key(label)
    for field in totals.find_all(["b", "span"]):
        text = clean_text(field)
        if not lookup_key(text).startswith(key):
            continue
        _, _, tail = text.partition(":")
        candidate = tail.strip() or str(field.next_sibling or "")
        value = _LEADING_NUMBER_RE.match(candidate)
        if value is not None:
            return int(value.group(1))
    raise SigaaParseError(f"`{label}` não encontrado no mapa de frequências.")


def _parse_grades(soup: BeautifulSoup) -> list[ClassroomGrade]:
    title = soup.find(
        lambda tag: tag.name == "h3" and clean_text(tag) == GRADES_REPORT_TITLE
    )
    if title is None:
        raise SigaaParseError("Título do relatório de notas não encontrado.")

    grades: list[ClassroomGrade] = []
    seen: set[tuple[str, str]] = set()
    for table in soup.select("table.tabelaRelatorio"):
        caption = table.find("caption")
        header = table.find("tr")
        labels = [clean_text(cell) for cell in header.find_all("th")] if header else []
        if caption is None and [lookup_key(label) for label in labels[:4]] == [
            "inicio",
            "fim",
            "codigo",
            "disciplina",
        ]:
            if GRADES_RESULT_LABEL not in labels:
                raise SigaaParseError(
                    "Colunas de código, disciplina ou resultado ausentes nas notas."
                )
            from_end = len(labels) - labels.index(GRADES_RESULT_LABEL)
            for row in table.select("tbody tr"):
                cells = row.find_all("td", recursive=False)
                if len(cells) < 4 + from_end:
                    raise SigaaParseError(
                        "Linha de notas incompleta no relatório de pós-graduação."
                    )
                semester = _month_year_semester(clean_text(cells[0]))
                code = clean_text(cells[2])
                if not code or (code, semester) in seen:
                    raise SigaaParseError(
                        f"Código ausente ou duplicado nas notas de `{semester}`."
                    )
                seen.add((code, semester))
                grades.append(
                    ClassroomGrade(
                        subject_code=code,
                        semester=semester,
                        grade=_grade(clean_text(cells[-from_end])),
                    )
                )
            continue

        semester = clean_text(caption) if caption else ""
        if not _SEMESTER_RE.fullmatch(semester):
            raise SigaaParseError("Semestre ausente ou inválido no relatório de notas.")
        if labels[:2] != ["Código", "Disciplina"] or GRADES_RESULT_LABEL not in labels:
            raise SigaaParseError(
                "Colunas de código, disciplina ou resultado ausentes nas notas."
            )
        # O SIGAA omite células de avaliações não lançadas: contar o resultado do fim.
        from_end = len(labels) - labels.index(GRADES_RESULT_LABEL)
        for row in table.select("tbody tr"):
            cells = row.find_all("td", recursive=False)
            if len(cells) < 2 + from_end:
                raise SigaaParseError(
                    f"Linha de notas incompleta no semestre `{semester}`."
                )
            code = clean_text(cells[0])
            if not code or (code, semester) in seen:
                raise SigaaParseError(
                    f"Código ausente ou duplicado nas notas de `{semester}`."
                )
            seen.add((code, semester))
            grades.append(
                ClassroomGrade(
                    subject_code=code,
                    semester=semester,
                    grade=_grade(clean_text(cells[-from_end])),
                )
            )
    return grades


def _month_year_semester(value: str) -> str:
    """`8/2026` -> `2026.2`; usado pelo relatório de notas da pós-graduação."""
    match = _MONTH_YEAR_RE.fullmatch(value)
    if match is None:
        raise SigaaParseError(
            f"Período inicial `{value}` inválido no relatório de notas."
        )
    month, year = int(match.group(1)), match.group(2)
    if not 1 <= month <= 12:
        raise SigaaParseError(
            f"Período inicial `{value}` inválido no relatório de notas."
        )
    return f"{year}.{1 if month <= 6 else 2}"


def _grade(value: str) -> Grade | None:
    if value in _NO_GRADE:
        return None
    try:
        return Grade(value)
    except ValueError:
        raise SigaaParseError(f"Menção `{value}` desconhecida nas notas.") from None


class _ContextSwitched(SigaaParseError):
    """A sessão está em outra turma: alguém a trocou entre a entrada e a leitura."""


def _assert_context(page: str, expected: Classroom) -> None:
    """A turma da sessão pode não ser a que se pediu — o cabeçalho é a prova."""
    current = _current_classroom(page)
    if (
        current.group("code"),
        current.group("number"),
        current.group("semester").removesuffix(".0"),
    ) != (
        expected.subject.code,
        expected.number,
        expected.semester.removesuffix(".0"),
    ):
        raise _ContextSwitched(
            f"A sessão está na turma `{current.group(0)}`, não em `{expected.id}`."
        )


def _current_classroom(page: str) -> re.Match[str]:
    match = _CONTEXT_RE.search(page)
    if match is None:
        raise SigaaParseError("Página da turma não declara a turma atual.")

    current = _CONTEXT_CLASSROOM_RE.search(match.group(1))
    if current is None:
        raise SigaaParseError(
            f"Cabeçalho da turma fora do formato: `{match.group(1)}`."
        )
    return current


def _history_rows(soup: BeautifulSoup) -> list[tuple[Tag, Tag, str]]:
    table = soup.find("table", class_="listagem")
    if not isinstance(table, Tag):
        raise SigaaParseError("Tabela de turmas não encontrada em `turmas.jsf`.")

    rows: list[tuple[Tag, Tag, str]] = []
    semester = ""
    for row in table.find_all("tr"):
        period = row.find("td", class_="periodo")
        if period is not None:
            semester = clean_text(period)
            continue
        link = row.find("a", title="Acessar Turma Virtual")
        if isinstance(link, Tag) and CLASSROOM_ID_FIELD in link_params(link):
            rows.append((row, link, semester))
    return rows


def _parse_history(html: str) -> dict[str, Classroom]:
    soup = BeautifulSoup(html, "lxml")
    return {
        link_params(link)[CLASSROOM_ID_FIELD]: _classroom(row, link, semester)
        for row, link, semester in _history_rows(soup)
    }


def _classroom(row: Tag, link: Tag, semester: str) -> Classroom:
    cells = row.find_all("td")
    if len(cells) < 4:
        raise SigaaParseError("Linha de turma com menos colunas que o esperado.")

    code, _, name = clean_text(cells[0]).partition(" - ")
    hours = _HOURS_RE.search(clean_text(cells[2]))
    return Classroom(
        id=link_params(link)[CLASSROOM_ID_FIELD],
        number=clean_text(cells[1]),
        semester=semester,
        schedule=schedule_code(clean_text(cells[3])),
        subject=Subject(
            code=code.strip() or None,
            name=name.strip() or code.strip(),
            hours=int(hours.group(1)) if hours else None,
        ),
    )


def _parse_dashboard(html: str) -> dict[str, Classroom]:
    soup = BeautifulSoup(html, "lxml")
    anchor = soup.select_one("form[id^=form_acessarTurmaVirtual]")
    if anchor is None:
        return {}

    table = anchor.find_parent("table")
    if not isinstance(table, Tag):
        return {}

    classrooms: dict[str, Classroom] = {}
    semester = ""
    pending: Classroom | None = None

    for row in table.find_all("tr"):
        cells = row.find_all("td")
        if len(cells) == 1 and _SEMESTER_RE.match(clean_text(cells[0])):
            semester = clean_text(cells[0])
            continue

        # O id numérico vem na `<tr>` vazia logo depois da linha da turma.
        row_id = next((_ROW_ID_RE.match(cell.get("id", "")) for cell in cells), None)
        if pending is not None and row_id is not None:
            classrooms[pending.id] = pending.model_copy(
                update={"sigaa_id": int(row_id.group(1))}
            )
            pending = None
            continue

        link = row.find("td", class_="descricao")
        if not isinstance(link, Tag):
            continue
        anchor = link.find("a")
        if not isinstance(anchor, Tag):
            continue
        params = link_params(anchor)
        if CLASSROOM_ID_FIELD not in params:
            continue

        if pending is not None:
            classrooms[pending.id] = pending

        unit, room = (
            split_location(clean_text(cells[1])) if len(cells) > 1 else (None, None)
        )
        pending = Classroom(
            id=params[CLASSROOM_ID_FIELD],
            number="",
            semester=semester,
            schedule=schedule_code(visible_text(cells[2])) if len(cells) > 2 else None,
            room=room,
            current=True,
            subject=Subject(name=clean_text(anchor), unit=unit),
        )

    if pending is not None:
        classrooms[pending.id] = pending
    return classrooms


def _merge(base: Classroom | None, extra: Classroom | None) -> Classroom:
    """Junta as duas telas: o histórico tem código e CH, o portal tem local."""
    if base is None:
        assert extra is not None
        return extra
    if extra is None:
        return base

    return base.model_copy(
        update={
            "sigaa_id": base.sigaa_id or extra.sigaa_id,
            "number": base.number or extra.number,
            "schedule": base.schedule or extra.schedule,
            "room": base.room or extra.room,
            "current": base.current or extra.current,
            "subject": base.subject.model_copy(
                update={
                    "unit": base.subject.unit or extra.subject.unit,
                    "hours": base.subject.hours or extra.subject.hours,
                }
            ),
        }
    )


def _parse_members(
    soup: BeautifulSoup, legend: str, role: ClassroomRole
) -> list[ClassroomMember]:
    heading = next(
        (
            tag
            for tag in soup.find_all("legend")
            if tag.get_text(strip=True).startswith(legend)
        ),
        None,
    )
    if heading is None:
        raise SigaaParseError(f"Lista de {legend.lower()} não encontrada na turma.")

    # O `</fieldset>` fecha antes da tabela (HTML malformado): só `find_next` serve.
    table = heading.find_next("table", class_="participantes")
    if not isinstance(table, Tag):
        raise SigaaParseError(f"Tabela de {legend.lower()} não encontrada na turma.")

    members = [
        _member(card, role) for card in table.find_all("td", attrs={"valign": "top"})
    ]
    return [member for member in members if member is not None]


def _member(card: Tag, role: ClassroomRole) -> ClassroomMember | None:
    name = card.find("strong")
    if not isinstance(name, Tag):
        return None

    fields = _member_fields(card)
    course, unit = split_course(fields.get("curso", ""))
    person_id = _PERSON_ID_RE.search(str(card))

    email = fields.get("e-mail")
    if role == ClassroomRole.PROFESSOR:
        email = institutional_email(email)

    return ClassroomMember(
        name=clean_text(name),
        role=role,
        # Só discente tem matrícula: o "Usuário(a)" do docente é o CPF, que
        # este pacote não expõe.
        registration=fields.get("matrícula"),
        photo=_member_photo(card),
        email=email,
        course=course or None,
        unit=unit or fields.get("departamento"),
        person_id=int(person_id.group(1)) if person_id else None,
    )


def _member_photo(card: Tag) -> str | None:
    """A foto mora na `<td>` anterior à do participante, fora do card."""
    cell = card.find_previous_sibling("td")
    image = cell.find("img") if isinstance(cell, Tag) else None
    if not isinstance(image, Tag):
        return None

    return photo_url(str(image.get("src") or ""))


def _member_fields(card: Tag) -> dict[str, str]:
    """`Curso: <em>X</em>` vira `{"curso": "X"}` — o `<em>` marca cada valor."""
    fields: dict[str, str] = {}
    for value in card.find_all("em"):
        label = value.find_previous(string=re.compile(r":\s*$"))
        if label is None:
            continue
        key = label.strip().rstrip(":").strip().lower()
        if key:
            fields[key] = clean_text(value)
    return fields
