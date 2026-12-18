from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field




class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Inour Agent API"
    debug: bool = False
    cors_origins: list[str] = ["http://localhost:5173"]

    # LLM Settings
    llm_base_url: str = Field(..., env="LLM_BASE_URL")
    llm_api_key: str = Field(..., env="LLM_API_KEY")
    llm_provider: str = Field(..., env="LLM_PROVIDER")
    llm_model_name: str = Field(..., env="LLM_MODEL_NAME")



@lru_cache
def get_settings() -> Settings:
    return Settings()
