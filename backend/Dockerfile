FROM python:3.14-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.14 /uv /bin/uv
WORKDIR /srv
COPY pyproject.toml uv.lock ./
RUN UV_PYTHON_DOWNLOADS=never uv sync --locked --no-dev

FROM python:3.14-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PATH="/srv/.venv/bin:$PATH"
WORKDIR /srv
RUN useradd --system --uid 10001 --no-create-home app
COPY --from=build /srv/.venv ./.venv
COPY app ./app
COPY alembic.ini ./
COPY alembic ./alembic
USER 10001
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
