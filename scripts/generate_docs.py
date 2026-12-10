import argparse
import json
import sys
from pathlib import Path

IGNORED_DIRS = frozenset({"adr", "assets", "diagrams", "mintlify"})
IGNORED_FILES = frozenset({"AGENTS.md", "sprints/template.md"})
DOC_EXTENSIONS = (".md", ".mdx")
DEFAULT_GROUP = "Engenharia & Infraestrutura"
MINTLIFY_SERVERS = [
    {"url": "https://api.followw.app", "description": "Produção"},
    {"url": "http://localhost:8000", "description": "Desenvolvimento local"},
]


def export_openapi(docs_dir: Path) -> None:
    from api.main import app

    schema = {**app.openapi(), "servers": MINTLIFY_SERVERS}
    out_path = docs_dir / "mintlify" / "openapi.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(schema, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"[OK] OpenAPI exportado para {out_path.relative_to(docs_dir.parent)}.")


def collect_doc_slugs(docs_dir: Path) -> set[str]:
    slugs: set[str] = set()
    for path in docs_dir.rglob("*"):
        if not path.is_file() or path.suffix not in DOC_EXTENSIONS:
            continue
        rel = path.relative_to(docs_dir)
        if any(part in IGNORED_DIRS for part in rel.parts[:-1]):
            continue
        if rel.as_posix() in IGNORED_FILES:
            continue
        slugs.add(rel.with_suffix("").as_posix())
    return slugs


def collect_config_pages(node: object) -> list[str]:
    pages: list[str] = []
    if isinstance(node, dict):
        if "pages" in node and isinstance(node["pages"], list):
            for item in node["pages"]:
                if isinstance(item, str):
                    pages.append(item)
                else:
                    pages.extend(collect_config_pages(item))
        for key, value in node.items():
            if key != "pages":
                pages.extend(collect_config_pages(value))
    elif isinstance(node, list):
        for item in node:
            pages.extend(collect_config_pages(item))
    return pages


def find_group_pages(config: dict, group_name: str) -> list[str] | None:
    for tab in config.get("navigation", {}).get("tabs", []):
        for group in tab.get("groups", []):
            if group.get("group") == group_name and isinstance(
                group.get("pages"), list
            ):
                return group["pages"]
    return None


def sync_missing(config_path: Path, missing: set[str]) -> dict[str, list[str]]:
    if not missing:
        return {}
    config = json.loads(config_path.read_text(encoding="utf-8"))
    added_by_group: dict[str, list[str]] = {}

    sprint_slugs = sorted(s for s in missing if s.startswith("sprints/sprint-"))
    other_slugs = sorted(s for s in missing if not s.startswith("sprints/sprint-"))

    if sprint_slugs:
        sprints_pages = find_group_pages(config, "Sprints")
        if sprints_pages is not None:
            sprints_pages.extend(sprint_slugs)
            sprints_pages.sort()
            added_by_group["Sprints"] = sprint_slugs

    if other_slugs:
        default_pages = find_group_pages(config, DEFAULT_GROUP)
        if default_pages is not None:
            default_pages.extend(other_slugs)
            added_by_group[DEFAULT_GROUP] = other_slugs

    if added_by_group:
        config_path.write_text(
            json.dumps(config, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
            newline="\n",
        )
    return added_by_group


def generate_docs(docs_dir: Path, *, check_only: bool = False) -> int:
    config_path = docs_dir / "docs.json"
    if not config_path.is_file():
        print(f"Arquivo nao encontrado: {config_path}", file=sys.stderr)
        return 1

    config = json.loads(config_path.read_text(encoding="utf-8"))
    disk_slugs = collect_doc_slugs(docs_dir)
    config_pages = collect_config_pages(config.get("navigation", {}))
    config_set = set(config_pages)

    missing = disk_slugs - config_set
    if not check_only and missing:
        added_by_group = sync_missing(config_path, missing)
        for group, slugs in added_by_group.items():
            print(f"Adicionado(s) em docs.json (grupo {group}): {', '.join(slugs)}")
        if added_by_group:
            config = json.loads(config_path.read_text(encoding="utf-8"))
            config_pages = collect_config_pages(config.get("navigation", {}))
            config_set = set(config_pages)
            missing = disk_slugs - config_set

    broken = config_set - disk_slugs
    seen: set[str] = set()
    duplicates = sorted(
        {page for page in config_pages if page in seen or seen.add(page)}
    )

    if not check_only:
        export_openapi(docs_dir)

    if not missing and not broken and not duplicates:
        print(f"[OK] {len(config_set)} pagina(s) sincronizadas com docs/docs.json.")
        return 0

    if missing:
        print("Arquivos em docs/ ausentes em docs/docs.json:", file=sys.stderr)
        for slug in sorted(missing):
            print(f"  - {slug}", file=sys.stderr)
    if broken:
        print("Paginas em docs/docs.json sem arquivo correspondente:", file=sys.stderr)
        for slug in sorted(broken):
            print(f"  - {slug}", file=sys.stderr)
    if duplicates:
        print("Paginas duplicadas em docs/docs.json:", file=sys.stderr)
        for slug in duplicates:
            print(f"  - {slug}", file=sys.stderr)
    return 1


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Registra novos documentos de docs/ em docs/docs.json (Mintlify)."
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Apenas valida sem alterar docs/docs.json.",
    )
    parser.add_argument(
        "--docs-dir",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "docs",
        help="Diretorio de documentacao (padrao: docs/).",
    )
    args = parser.parse_args()
    return generate_docs(args.docs_dir, check_only=args.check)


if __name__ == "__main__":
    raise SystemExit(main())
