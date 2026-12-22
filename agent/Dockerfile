# Voice worker image, for LiveKit Cloud or any container host.
ARG PYTHON_VERSION=3.14
FROM ghcr.io/astral-sh/uv:python${PYTHON_VERSION}-bookworm-slim
ENV PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy

RUN adduser --disabled-password --gecos "" --uid 10001 appuser
WORKDIR /app
RUN chown appuser:appuser /app
USER appuser

COPY --chown=appuser:appuser pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY --chown=appuser:appuser agent.py ./
RUN uv run --no-sync agent.py download-files

CMD ["uv", "run", "--no-sync", "agent.py", "start"]
