import asyncio

from api.db.courses import DEFAULT_DEGREE, DEFAULT_MODALITY, DEFAULT_SHIFT
from api.db.main import create_tables, engine
from sqlalchemy import text


async def init_db() -> None:
    async with engine.begin() as connection:
        result = await connection.execute(
            text("""
                SELECT column_name, is_nullable
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'courses'
            """)
        )
        columns = dict(result.all())
        if columns and any(
            columns.get(name) != "NO" for name in ("shift", "degree", "modality")
        ):
            await connection.execute(
                text("""
                    ALTER TABLE public.courses
                        ADD COLUMN IF NOT EXISTS degree varchar,
                        ADD COLUMN IF NOT EXISTS modality varchar
                """)
            )
            await connection.execute(
                text("""
                    UPDATE public.courses
                    SET shift = COALESCE(shift, :shift),
                        degree = COALESCE(degree, :degree),
                        modality = COALESCE(modality, :modality)
                    WHERE shift IS NULL OR degree IS NULL OR modality IS NULL
                """),
                {
                    "shift": DEFAULT_SHIFT,
                    "degree": DEFAULT_DEGREE,
                    "modality": DEFAULT_MODALITY,
                },
            )
            await connection.execute(
                text("""
                    ALTER TABLE public.courses
                        ALTER COLUMN shift SET NOT NULL,
                        ALTER COLUMN degree SET NOT NULL,
                        ALTER COLUMN modality SET NOT NULL
                """)
            )

    await create_tables()


if __name__ == "__main__":
    asyncio.run(init_db())
