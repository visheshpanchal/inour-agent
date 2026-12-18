from functools import lru_cache

from qdrant_client import AsyncQdrantClient, models

from app.config import get_settings


@lru_cache
def get_qdrant_client() -> AsyncQdrantClient:
    settings = get_settings()
    return AsyncQdrantClient(
        host=settings.qdrant_host,
        port=settings.qdrant_port,
        api_key=settings.qdrant_api_key or None,
        https=settings.qdrant_https,
    )


async def ensure_collection(
        name: str,
        vector_size: int,
        distance: models.Distance = models.Distance.COSINE,
) -> None:
    """Create the collection if it does not exist yet.

    `vector_size` must match the embedding model's output dimension.
    """
    client = get_qdrant_client()
    if not await client.collection_exists(name):
        await client.create_collection(
            collection_name=name,
            vectors_config=models.VectorParams(size=vector_size, distance=distance),
        )


async def check_qdrant() -> None:
    """Raise if Qdrant is unreachable."""
    await get_qdrant_client().get_collections()


async def close_qdrant() -> None:
    if get_qdrant_client.cache_info().currsize:
        await get_qdrant_client().close()
    get_qdrant_client.cache_clear()
