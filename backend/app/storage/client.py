"""S3-compatible object storage. Only standard S3 calls, so any provider works."""

from contextlib import AbstractAsyncContextManager
from typing import Any, cast

import aioboto3
from botocore.config import Config
from botocore.exceptions import ClientError

from app.core.config import Settings


class ObjectStorage:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._session = aioboto3.Session()

    def _client(self) -> AbstractAsyncContextManager[Any]:
        client = self._session.client(
            "s3",
            endpoint_url=self._settings.s3_endpoint_url,
            region_name=self._settings.s3_region,
            aws_access_key_id=self._settings.s3_access_key,
            aws_secret_access_key=self._settings.s3_secret_key.get_secret_value(),
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                connect_timeout=3,
                read_timeout=30,
                retries={"max_attempts": 2},
            ),
        )
        return cast("AbstractAsyncContextManager[Any]", client)

    async def ping(self) -> None:
        async with self._client() as s3:
            await s3.head_bucket(Bucket=self._settings.s3_bucket)

    async def prepare_bucket(self) -> None:
        """Create the private media bucket and its CORS rules. Safe to run repeatedly."""
        bucket = self._settings.s3_bucket
        async with self._client() as s3:
            try:
                await s3.head_bucket(Bucket=bucket)
            except ClientError as error:
                if error.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
                    raise
                await s3.create_bucket(Bucket=bucket)
            await s3.put_bucket_cors(
                Bucket=bucket,
                CORSConfiguration={
                    "CORSRules": [
                        {
                            "AllowedMethods": ["GET", "HEAD"],
                            "AllowedOrigins": self._settings.s3_cors_origins,
                            "AllowedHeaders": ["Range"],
                            "ExposeHeaders": [
                                "Accept-Ranges",
                                "Content-Length",
                                "Content-Range",
                                "ETag",
                            ],
                            "MaxAgeSeconds": 3600,
                        }
                    ]
                },
            )
