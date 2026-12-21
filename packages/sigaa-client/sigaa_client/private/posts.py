import re
from collections.abc import Iterable
from copy import copy
from datetime import date

from bs4 import BeautifulSoup, Tag

from ..config import CLASSROOM_BASE_PATH
from ..exceptions import SigaaParseError
from ..models import Classroom, ClassroomPost, DashboardPost, MaterialKind, PostType
from ..utils.jsf import link_params
from ..utils.parsing import clean_text, parse_datetime, to_markdown
from .topics import TOPICS_FORM_ID, TopicMaterial, read_topics

UPDATES_ID = "atualizacoes-turma"
ACTIVITIES_ID = "avaliacao-portal"
CLASSROOM_SIGAA_ID_FIELD = "idTurma"
ACTIVITY_TYPES = {
    "Avaliação": PostType.ASSESSMENT,
    "Tarefa": PostType.MATERIAL,
    "Tarafa": PostType.MATERIAL,
}

_CLOCK_RE = re.compile(r"^\d{2}:\d{2}$")
_DAY_RE = re.compile(r"(\d{2}/\d{2}/\d{4})")
_TASK_START_RE = re.compile(r"Inicia em\s+(\d{2}/\d{2}/\d{4})", re.IGNORECASE)
_TASK_END_RE = re.compile(r"finaliza em\s+(\d{2}/\d{2}/\d{4})", re.IGNORECASE)
# As "Últimas Atualizações" misturam notícias com outros avisos da turma.
_NEWS_UPDATE_RE = re.compile(r"^Nova Notícia:\s*(.+)$")


def _is_task_material(material: TopicMaterial) -> bool:
    if material.kind != MaterialKind.ACTION:
        return False
    if "tarefa" in str(material.anchor.get("id") or "").lower():
        return True
    return any(
        "tarefa" in str(img.get("src") or "").lower()
        for img in material.item.find_all("img")
    )


def _task_period(
    material: TopicMaterial, description: Tag | None
) -> tuple[date | None, date | None]:
    if description is None or not _is_task_material(material):
        return None, None
    text = clean_text(description)
    end = _TASK_END_RE.search(text)
    if end is None:
        return None, None
    start = _TASK_START_RE.search(text)
    return (
        parse_datetime(start.group(1), "%d/%m/%Y", "da tarefa").date()
        if start is not None
        else None,
        parse_datetime(end.group(1), "%d/%m/%Y", "da tarefa").date(),
    )


def _keep_inline_images(form: Tag) -> None:
    # O link para a raiz do AVA envolve uma imagem do texto, sem material próprio.
    selector = f'.conteudotopico .item a[href="{CLASSROOM_BASE_PATH}"]:has(img)'
    for anchor in form.select(selector):
        if anchor.find_parent(class_="descricao-item"):
            continue
        item = anchor.find_parent(class_="item")
        if not item or item.find("a") is not anchor or clean_text(anchor):
            continue
        anchor.unwrap()
        for spinner in item.select('img[src$="/indicator.gif"]'):
            spinner.decompose()
        item.unwrap()


def _parse_topics(
    soup: BeautifulSoup, *, allow_empty_panel: bool = False
) -> list[ClassroomPost]:
    form = soup.find("form", id=TOPICS_FORM_ID)
    if not isinstance(form, Tag):
        raise SigaaParseError(f"Página principal da turma sem {TOPICS_FORM_ID}.")
    form = copy(form)
    _keep_inline_images(form)
    posts = []
    for topic in read_topics(form):
        content = topic.tag.select_one(".conteudotopico")
        if content is not None:
            for item in content.select(".item, script, .drag_indicator"):
                item.extract()
        posts.append(
            ClassroomPost(
                id=topic.id,
                type=PostType.TOPIC,
                title=topic.title,
                starts_on=topic.starts_on,
                ends_on=topic.ends_on,
                content=to_markdown(content) if content is not None else None,
            )
        )
        for material in topic.materials:
            if not material.title or material.id is None:
                raise SigaaParseError("Material do tópico sem título ou identificador.")
            description = material.item.select_one(".descricao-item")
            starts_on, ends_on = _task_period(material, description)
            posts.append(
                ClassroomPost(
                    id=material.id,
                    type=PostType.MATERIAL,
                    sigaa_id=material.params.get("id"),
                    topic_id=topic.id,
                    title=material.title,
                    starts_on=starts_on,
                    ends_on=ends_on,
                    content=to_markdown(description) if description else None,
                    url=material.url,
                    material_kind=material.kind,
                )
            )
    if not posts and "não criou nenhum tópico" not in clean_text(form).lower():
        news = form.select_one("#ultimaNoticia .conteudoNoticia")
        panel = form.find(id="formAva:panelTopicosNaoSelecionados")
        if (
            allow_empty_panel
            and news
            and clean_text(news)
            and panel
            and not clean_text(panel)
            and not soup.select_one("#painel-erro, #painel-erros .erros li")
            and not form.select_one(".item, .conteudotopico")
        ):
            return []
        raise SigaaParseError("Página principal sem tópicos nem aviso de turma vazia.")
    return posts


def _parse_assessments(soup: BeautifulSoup) -> list[ClassroomPost]:
    legend = next(
        (
            tag
            for tag in soup.find_all("legend")
            if clean_text(tag) == "Datas de Avaliações"
        ),
        None,
    )
    fieldset = legend.find_parent("fieldset") if legend else None
    if not isinstance(fieldset, Tag):
        raise SigaaParseError("Listagem de datas de avaliações não encontrada.")
    posts = []
    for row in fieldset.select("table.listing tbody tr"):
        cells = row.find_all("td", recursive=False)
        anchor = row.find("a")
        source_id = link_params(anchor).get("id") if anchor else None
        if len(cells) < 3 or not source_id or not clean_text(cells[2]):
            raise SigaaParseError("Avaliação sem ID, data ou descrição na listagem.")
        day, hour = clean_text(cells[0]), clean_text(cells[1])
        posts.append(
            ClassroomPost(
                id=f"assessment:{source_id}",
                type=PostType.ASSESSMENT,
                sigaa_id=source_id,
                title=clean_text(cells[2]),
                content=clean_text(cells[2]),
                starts_on=parse_datetime(day, "%d/%m/%Y", "da avaliação").date(),
                starts_at=parse_datetime(
                    f"{day} {hour}", "%d/%m/%Y %H:%M", "da avaliação"
                )
                if _CLOCK_RE.fullmatch(hour)
                else None,
                time_label=hour or None,
            )
        )
    return posts


def _parse_dashboard_posts(
    soup: BeautifulSoup, classrooms: Iterable[Classroom]
) -> list[DashboardPost]:
    return [*_parse_home_news(soup), *_parse_home_activities(soup, classrooms)]


def _parse_home_news(soup: BeautifulSoup) -> list[DashboardPost]:
    updates = soup.find("div", id=UPDATES_ID)
    # Sem turmas no semestre, o portal não desenha o painel.
    if not isinstance(updates, Tag):
        return []
    posts = []
    for entry in updates.find_all("table"):
        cells = entry.find_all("td")
        if len(cells) != 2:
            raise SigaaParseError("Atualização de turma fora do formato na home.")
        title = _NEWS_UPDATE_RE.match(clean_text(cells[1]))
        if title is None:
            continue
        day = _DAY_RE.search(clean_text(cells[0]))
        anchor = cells[0].find("a")
        classroom_id = (
            link_params(anchor).get(CLASSROOM_SIGAA_ID_FIELD)
            if isinstance(anchor, Tag)
            else None
        )
        if day is None or classroom_id is None:
            raise SigaaParseError("Notícia da home sem data ou sem turma.")
        posts.append(
            DashboardPost(
                type=PostType.NEWS,
                classroom_sigaa_id=int(classroom_id),
                title=title.group(1),
                published_on=parse_datetime(
                    day.group(1), "%d/%m/%Y", "da notícia na home"
                ).date(),
            )
        )
    return posts


def _parse_home_activities(
    soup: BeautifulSoup, classrooms: Iterable[Classroom]
) -> list[DashboardPost]:
    panel = soup.find("div", id=ACTIVITIES_ID)
    if not isinstance(panel, Tag):
        return []
    # A atividade só cita o nome da disciplina; nome repetido não é associado.
    sigaa_ids: dict[str, int | None] = {}
    for classroom in classrooms:
        name = classroom.subject.name
        sigaa_ids[name] = None if name in sigaa_ids else classroom.sigaa_id
    posts = []
    for row in panel.select("tbody tr"):
        cells = row.find_all("td", recursive=False)
        if len(cells) == 1:  # cabeçalho do semestre
            continue
        day = _DAY_RE.search(clean_text(cells[1])) if len(cells) == 3 else None
        label = cells[2].find("strong") if day else None
        if day is None or not isinstance(label, Tag):
            raise SigaaParseError("Atividade da home sem data ou tipo.")
        post_type = ACTIVITY_TYPES.get(clean_text(label).rstrip(":").strip())
        if post_type is None:
            continue
        # `NOME DA DISCIPLINA<br><strong>Avaliação:</strong> descrição`
        name, _, title = clean_text(cells[2]).partition(clean_text(label))
        name, title = name.strip(), title.strip()
        if not name or not title:
            raise SigaaParseError("Atividade da home sem turma ou descrição.")
        anchor = cells[2].find("a")
        params = link_params(anchor) if isinstance(anchor, Tag) else {}
        linked_id = params.get(CLASSROOM_SIGAA_ID_FIELD)
        task_id = params.get("id", "") if post_type == PostType.MATERIAL else ""
        classroom_sigaa_id = (
            int(linked_id)
            if linked_id is not None and linked_id.isdecimal()
            else sigaa_ids.get(name)
        )
        activity_date = parse_datetime(
            day.group(1), "%d/%m/%Y", "da atividade na home"
        ).date()
        posts.append(
            DashboardPost(
                type=post_type,
                classroom_sigaa_id=classroom_sigaa_id,
                sigaa_id=task_id if task_id.isdecimal() else None,
                title=title,
                starts_on=activity_date if post_type == PostType.ASSESSMENT else None,
                ends_on=activity_date if post_type == PostType.MATERIAL else None,
            )
        )
    return posts
