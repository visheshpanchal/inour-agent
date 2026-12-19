"""RustFS connection: S3 client (boto3) and bucket helpers.

boto3 is blocking, so call these from async code with `await run_in_threadpool(...)`
(from fastapi.concurrency) or `asyncio.to_thread(...)`.
"""

from functools import lru_cache

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError

from app.config import get_settings


@lru_cache
def get_s3_client():
    settings = get_settings()
    return boto3.client(
        "s3",
        endpoint_url=settings.rustfs_endpoint,
        aws_access_key_id=settings.rustfs_access_key,
        aws_secret_access_key=settings.rustfs_secret_key,
        region_name=settings.rustfs_region,
        # RustFS, like most self-hosted S3 servers, needs path-style URLs (endpoint/bucket/key).
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


def ensure_bucket(bucket: str | None = None) -> str:
    """Create the bucket (default: RUSTFS_BUCKET) if missing. Returns its name."""
    name = bucket or get_settings().rustfs_bucket
    client = get_s3_client()
    try:
        client.head_bucket(Bucket=name)
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") not in ("404", "NoSuchBucket"):
            raise
        client.create_bucket(Bucket=name)
    return name


def check_object_store() -> None:
    """Raise if RustFS is unreachable or the credentials are wrong."""
    get_s3_client().list_buckets()


def close_object_store() -> None:
    if get_s3_client.cache_info().currsize:
        get_s3_client().close()
    get_s3_client.cache_clear()
