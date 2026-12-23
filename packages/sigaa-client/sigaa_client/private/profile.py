import re
from datetime import UTC, datetime

import httpx
from bs4 import BeautifulSoup, Tag

from ..config import DASHBOARD_PATH
from ..exceptions import (
    ProfileReadFailedAfterEdit,
    ProfileUnavailable,
    SessionExpired,
    SigaaParseError,
)
from ..models import CurriculumWorkload, UserLevel, UserProfile
from ..utils.parse_context import capture_parse_error
from ..utils.parsing import (
    clean_text,
    course_details,
    lookup_key,
    photo_url,
    split_course,
)
from .profile_edit import update_profile
from .session import Session

_INTEGRALIZATION_RE = re.compile(r"(\d+)\s*%\s*Integralizado")
_SEMESTER_RE = re.compile(r"\d{4}\.[1-9]")

_PROGRAM_RE = re.compile(
    r"(PROGRAMA DE PÓS-GRADUAÇÃO EM .+?)\s+\([\d.]+\)", re.IGNORECASE
)
_STRICTO_LEVELS = frozenset(
    (UserLevel.MESTRADO, UserLevel.DOUTORADO, UserLevel.STRICTO_SENSU)
)

_WORKLOAD_LABELS = {
    "total": "ch. total currículo",
    "pending_mandatory": "ch. obrigatória pendente",
    "pending_optional": "ch. optativa pendente",
    "pending_complementary": "ch. complementar pendente",
}

_STATUSES = {
    "ativo": "active",
    "cancelado": "canceled",
    "concluido": "finished",
}

_LEVELS = {
    "graduacao": UserLevel.GRADUACAO,
    "pos-graduacao": UserLevel.POS_GRADUACAO,
    "lato sensu": UserLevel.LATO_SENSU,
    "lato-sensu": UserLevel.LATO_SENSU,
    "stricto sensu": UserLevel.STRICTO_SENSU,
    "stricto-sensu": UserLevel.STRICTO_SENSU,
    "mestrado": UserLevel.MESTRADO,
    "doutorado": UserLevel.DOUTORADO,
}


class Profile:
    def __init__(self, session: Session) -> None:
        self._session = session

    async def update_profile(
        self,
        *,
        password: str,
        bio: str | None = None,
        photo: bytes | None = None,
        remove_photo: bool = False,
    ) -> UserProfile:
        saved_photo, saved_bio = await update_profile(
            self._session,
            password=password,
            bio=bio,
            photo=photo,
            remove_photo=remove_photo,
        )
        confirmed_at = datetime.now(UTC)
        try:
            profile = await self.get_profile()
        except (
            SigaaParseError,
            ProfileUnavailable,
            SessionExpired,
            httpx.HTTPError,
        ) as error:
            raise ProfileReadFailedAfterEdit(
                photo=saved_photo, bio=saved_bio, confirmed_at=confirmed_at
            ) from error
        return profile.model_copy(
            update={
                "photo": saved_photo,
                "photo_absence_confirmed": saved_photo is None,
                "bio": saved_bio,
            }
        )

    async def get_profile(self) -> UserProfile:
        page = await self._session.get(DASHBOARD_PATH)
        with capture_parse_error(page):
            soup = BeautifulSoup(page.text, "lxml")
            card = soup.select_one("#perfil-docente")
            if card is None:
                title = soup.select_one("#painel-erro #mensagem-erro h3")
                if title and clean_text(title) == "Comportamento Inesperado!":
                    raise ProfileUnavailable(
                        "O SIGAA informou erro interno ao abrir o perfil."
                    )
                raise SigaaParseError(
                    "Bloco de perfil não encontrado no portal do discente."
                )

            fields = _labeled_fields(card)
            level = _level(_required(fields, "nível"))
            program = None
            if level in _STRICTO_LEVELS and fields.get("curso") == "":
                header = soup.select_one("#info-usuario .unidade")
                if header and (match := _PROGRAM_RE.fullmatch(clean_text(header))):
                    program = match[1]
                course = unit = degree = shift = modality = None
            else:
                raw_course = _required(fields, "curso")
                course, unit = split_course(raw_course)
                if not unit or not course:
                    raise SigaaParseError(f"Curso `{raw_course}` não traz a unidade.")
                degree, shift, modality = course_details(raw_course)
            image = card.select_one(".foto img[src]")
            source = str(image["src"]).strip() if image is not None else ""
            photo = photo_url(source)
            return UserProfile(
                name=_name(card),
                registration=_required(fields, "matrícula"),
                photo=photo,
                photo_absence_confirmed=bool(source) and photo is None,
                bio=_bio(card),
                unit=unit,
                course=course,
                program=program,
                degree=degree,
                shift=shift,
                modality=modality,
                entry_semester=_entry_semester(fields),
                integralization=_integralization(card),
                workload=_workload(fields),
                ira=_academic_index(fields, "ira"),
                mp=_academic_index(fields, "mp"),
                level=level,
                status=_status(fields.get("status")),
            )


def _labeled_fields(card: Tag) -> dict[str, str]:
    fields: dict[str, str] = {}
    for row in card.select("table tr"):
        cells = row.find_all("td", recursive=False)
        if len(cells) != 2:
            continue
        label = clean_text(cells[0]).rstrip(":").strip().lower()
        if label:
            fields[label] = clean_text(cells[1])
    return fields


def _required(fields: dict[str, str], label: str) -> str:
    value = fields.get(label)
    if not value:
        raise SigaaParseError(f"Campo `{label}` ausente no perfil do discente.")
    return value


def _name(card: Tag) -> str:
    name = card.select_one(".info-docente .nome")
    if name is None:
        raise SigaaParseError("Nome não encontrado no perfil do discente.")
    return clean_text(name)


def _bio(card: Tag) -> str | None:
    info = card.select_one(".info-docente")
    if info is None:
        return None
    text = clean_text(info).removeprefix(_name(card)).strip()
    return text or None


def _integralization(card: Tag) -> int | None:
    match = _INTEGRALIZATION_RE.search(clean_text(card))
    return int(match.group(1)) if match else None


def _entry_semester(fields: dict[str, str]) -> str | None:
    value = fields.get("entrada")
    if not value:
        return None
    if not _SEMESTER_RE.fullmatch(value):
        raise SigaaParseError(f"Entrada `{value}` do perfil fora do formato AAAA.P.")
    return value


def _workload(fields: dict[str, str]) -> CurriculumWorkload | None:
    values = {key: fields.get(label) for key, label in _WORKLOAD_LABELS.items()}
    # Sem o bloco de integralizações (ex.: pós-graduação), não há o que agrupar.
    if not any(values.values()):
        return None
    if not all(value and value.isdigit() for value in values.values()):
        raise SigaaParseError(
            "Cargas horárias incompletas ou fora do formato no perfil."
        )
    return CurriculumWorkload.model_validate(values)


def _academic_index(fields: dict[str, str], label: str) -> float | None:
    value = fields.get(label)
    if not value:
        return None
    try:
        return float(value)
    except ValueError as error:
        raise SigaaParseError(
            f"Campo `{label}` do perfil do discente em formato inesperado."
        ) from error


def _status(value: str | None) -> str | None:
    if not value:
        return None
    return _STATUSES.get(lookup_key(value), value)


def _level(value: str) -> UserLevel:
    level = _LEVELS.get(lookup_key(value))
    if level is None:
        raise SigaaParseError(f"Nível `{value}` desconhecido.")
    return level
