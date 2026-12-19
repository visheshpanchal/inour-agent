"""Langfuse tracing for LangChain runs.

Off unless LANGFUSE_ENABLED=true and both keys are set. When off, `langfuse_config`
returns an empty config, so callers can always pass it to `.astream_events(...)` etc.

    chain.astream_events(inputs, version="v2", config=langfuse_config(user_id=...))
"""

import logging
from functools import lru_cache

from langchain_core.runnables import RunnableConfig
from langfuse import Langfuse
from langfuse.langchain import CallbackHandler

from app.config import get_settings

logger = logging.getLogger(__name__)


@lru_cache
def get_langfuse() -> Langfuse | None:
    """The Langfuse client, or None when tracing is disabled."""
    settings = get_settings()
    if not settings.langfuse_enabled:
        return None
    if not (settings.langfuse_public_key and settings.langfuse_secret_key):
        logger.warning("LANGFUSE_ENABLED is true but the keys are missing; tracing is off")
        return None
    return Langfuse(
        public_key=settings.langfuse_public_key,
        secret_key=settings.langfuse_secret_key,
        base_url=settings.langfuse_base_url,
        environment=settings.langfuse_environment,
    )


def langfuse_config(
    *,
    trace_name: str | None = None,
    user_id: str | None = None,
    session_id: str | None = None,
    tags: list[str] | None = None,
) -> RunnableConfig:
    """A LangChain run config that sends the run to Langfuse as one trace."""
    client = get_langfuse()
    if client is None:
        return {}

    metadata: dict[str, object] = {}
    if trace_name:
        metadata["langfuse_trace_name"] = trace_name
    if user_id:
        metadata["langfuse_user_id"] = user_id
    if session_id:
        metadata["langfuse_session_id"] = session_id
    if tags:
        metadata["langfuse_tags"] = tags

    handler = CallbackHandler(public_key=get_settings().langfuse_public_key)
    config: RunnableConfig = {"callbacks": [handler], "metadata": metadata}
    if trace_name:
        config["run_name"] = trace_name
    return config


def check_langfuse() -> None:
    """Raise if Langfuse is enabled but unreachable or the keys are wrong. Blocking."""
    client = get_langfuse()
    if client is not None and not client.auth_check():
        raise RuntimeError("Langfuse rejected the API keys")


def close_langfuse() -> None:
    """Send any buffered traces and stop the exporter thread."""
    if get_langfuse.cache_info().currsize:
        client = get_langfuse()
        if client is not None:
            client.shutdown()
    get_langfuse.cache_clear()
