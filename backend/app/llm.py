from functools import lru_cache

from langchain_openai import ChatOpenAI

from .config import get_settings


@lru_cache
async def get_chat_model():
    settings = get_settings()

    if settings.llm_provider == "openrouter":
        return ChatOpenAI(
            api_key=settings.llm_api_key,
            base_url=settings.llm_base_url,
            model=settings.llm_model_name
        )
    else:
        raise Exception(f"Unkown Provider {settings.llm_provider}.")
