from sqlalchemy import Connection, Enum, text

from api.db.base import Base


def enums_do_banco(conn: Connection) -> dict[str, list[str]]:
    rows = conn.execute(
        text(
            "SELECT t.typname, array_agg(e.enumlabel::text ORDER BY e.enumsortorder)"
            " FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid"
            " WHERE t.typnamespace = 'public'::regnamespace GROUP BY t.typname"
        )
    )
    return {name: list(values) for name, values in rows}


def enums_dos_modelos() -> dict[str, list[str]]:
    return {
        column.type.name: list(column.type.enums)
        for table in Base.metadata.tables.values()
        for column in table.columns
        if isinstance(column.type, Enum) and column.type.name
    }
