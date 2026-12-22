FROM oven/bun:1.4.5 AS web-build
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
RUN bun install --frozen-lockfile
COPY apps/web apps/web
COPY packages/core packages/core
COPY packages/unb-browser/unb_browser/calendar/*.json packages/unb-browser/unb_browser/calendar/
ARG VITE_POSTHOG_KEY
ARG VITE_POSTHOG_HOST
ARG VITE_RECAP_ENABLED
ARG VITE_RECAP_DAYS_BEFORE
ARG VITE_RECAP_DAYS_AFTER
ARG VITE_RECAP_ALWAYS_OPEN
ARG VITE_RECAP_HISTORY_MONTHS
ARG VITE_RECAP_SHARE
ARG VITE_RECAP_MAX_SUBJECTS
ARG VITE_RECAP_MIN_LESSONS
RUN NITRO_PRESET=bun bun --bun run build

FROM oven/bun:1.4.5-slim AS web
WORKDIR /app
COPY --from=web-build /app/apps/web/.output/ ./
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=6 --start-period=10s --start-interval=2s \
    CMD ["bun", "-e", "fetch('http://127.0.0.1:3000/manifest.json').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["bun", "server/index.mjs"]

FROM python:3.14-slim-bookworm AS api
COPY --from=ghcr.io/astral-sh/uv:0.13.4 /uv /usr/local/bin/uv
WORKDIR /app
ENV UV_LINK_MODE=copy PATH="/app/.venv/bin:$PATH"
COPY pyproject.toml uv.lock ./
COPY apps/api/pyproject.toml apps/api/
COPY packages/sigaa-client/pyproject.toml packages/sigaa-client/
COPY packages/unb-browser/pyproject.toml packages/unb-browser/
RUN uv sync --frozen --no-dev --no-install-workspace
COPY apps/api apps/api
COPY packages/sigaa-client packages/sigaa-client
COPY packages/unb-browser packages/unb-browser
RUN uv sync --frozen --no-dev
RUN useradd --system --user-group --no-create-home api
USER api
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=6 --start-period=15s --start-interval=2s \
    CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/health', timeout=4).close()"]
CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
