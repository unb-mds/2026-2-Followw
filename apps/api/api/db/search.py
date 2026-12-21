from collections.abc import Callable

from sigaa_client import lookup_key
from sqlalchemy import ColumnElement, and_, func, literal_column


def lookup_sql(value: ColumnElement[str]) -> ColumnElement[str]:
    # Constantes no SQL mantêm a expressão idêntica à do índice em planos genéricos.
    global_flag = literal_column("'g'")
    without_accents = func.regexp_replace(
        func.normalize(func.lower(value), literal_column("NFKD")),
        literal_column(r"'[\u0300-\u036f]+'"),
        literal_column("''"),
        global_flag,
    )
    return func.regexp_replace(
        func.btrim(without_accents),
        literal_column(r"'\s+'"),
        literal_column("' '"),
        global_flag,
    )


def contains_term(value: ColumnElement[str], term: str) -> ColumnElement[bool]:
    return lookup_sql(value).contains(term, autoescape=True)


def all_terms(
    q: str, match: Callable[[str], ColumnElement[bool]]
) -> ColumnElement[bool]:
    """Cada termo de `q`, sem acento nem caixa, precisa casar com `match`."""
    return and_(*(match(term) for term in lookup_key(q).split()))


def contains_all_terms(value: ColumnElement[str], q: str) -> ColumnElement[bool]:
    return all_terms(q, lambda term: contains_term(value, term))
