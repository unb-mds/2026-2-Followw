from sqlalchemy import Row, Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession


async def paginate[T](
    session: AsyncSession, query: Select[tuple[T]], page: int, page_size: int
) -> tuple[list[T], int]:
    rows, total = await paginate_rows(session, query, page, page_size)
    return [row[0] for row in rows], total


async def paginate_rows[*T](
    session: AsyncSession, query: Select[tuple[*T]], page: int, page_size: int
) -> tuple[list[Row[*T]], int]:
    """Conta as linhas antes de consultar a página solicitada."""
    total = (
        await session.scalar(
            select(func.count()).select_from(query.order_by(None).subquery())
        )
        or 0
    )
    offset = (page - 1) * page_size
    if offset >= total:
        return [], total
    rows = await session.execute(query.offset(offset).limit(page_size))
    return list(rows), total
