"""Emite os dois relatórios para conferência manual com o Chromium local."""

import asyncio
from getpass import getpass
from io import BytesIO
from pathlib import Path
from tempfile import mkdtemp
from time import perf_counter

from api.core.config import settings
from api.logger import error_fields
from api.pdf import PrintUnavailable, render_pdf
from httpx import HTTPError
from pydantic import SecretStr
from pypdf import PdfReader
from pypdf.errors import PyPdfError
from sigaa_client import Credentials, SigaaClient, SigaaError


def failure(stage: str, exc: Exception) -> None:
    info = error_fields(exc)
    print(
        f"{stage}: {info['error_type']} em {info['error_file']}, linha {info['error_line']}"
    )


async def validate(credentials: Credentials, folder: Path) -> bool:
    success = True
    async with SigaaClient(credentials=credentials) as client:
        try:
            await client.authenticate()
            for name, load in (
                (
                    "atestado-de-matricula",
                    client.documents.get_enrollment_certificate_html,
                ),
                ("minhas-notas", client.documents.get_grades_html),
            ):
                try:
                    start = perf_counter()
                    html = await load(credentials.registration)
                    print(
                        f"{name} | consulta e preparo {(perf_counter() - start) * 1000:.0f} ms"
                    )
                    data = await render_pdf(html)
                    reader = PdfReader(BytesIO(data))
                    tagged = "/StructTreeRoot" in reader.root_object
                    text = all(page.extract_text().strip() for page in reader.pages)
                    (folder / f"{name}.pdf").write_bytes(data)
                    print(
                        f"{name} | páginas {len(reader.pages)} | texto {text} | estrutura {tagged}"
                    )
                    success &= bool(reader.pages) and text and tagged
                except (
                    SigaaError,
                    HTTPError,
                    OSError,
                    PrintUnavailable,
                    PyPdfError,
                ) as exc:
                    failure(name, exc)
                    success = False
        finally:
            await client.logout()
    return success


def main() -> int:
    if settings.chromium_url.rstrip("/") not in {
        "http://127.0.0.1:9222",
        "http://127.0.0.1:19222",
    }:
        print("Configure CHROMIUM_URL para 127.0.0.1 na porta 9222 ou 19222.")
        return 1
    credentials = Credentials(
        registration=input("Matrícula: ").strip(),
        password=SecretStr(getpass("Senha do SIGAA: ")),
    )
    folder = Path(mkdtemp(prefix="followw-pdf-"))
    print(f"Pasta temporária para conferência: {folder}")
    try:
        return 0 if asyncio.run(validate(credentials, folder)) else 1
    except (SigaaError, HTTPError, OSError) as exc:
        failure("Sessão", exc)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
