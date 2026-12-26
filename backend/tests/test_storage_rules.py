from typing import Any

import pytest

from app.core.config import Settings
from app.storage.client import ObjectStorage

pytestmark = pytest.mark.integration
HOME = "http://localhost:8000"
SITE = "https://music.example.com"


def _allowed(bucket: Any) -> list[str]:
    origins: list[str] = bucket.Cors().cors_rules[0]["AllowedOrigins"]
    return origins


async def test_two_servers_keep_each_others_address(live_settings: Settings, bucket: Any) -> None:
    async with ObjectStorage(live_settings) as storage:
        await storage.allow_origins([HOME])
        await storage.allow_origins([SITE])
        await storage.allow_origins([HOME])
        assert sorted(_allowed(bucket)) == [HOME, SITE]
        await storage.prepare_bucket([SITE], only=True)
    assert _allowed(bucket) == [SITE]


async def test_every_website_is_replaced(live_settings: Settings, bucket: Any) -> None:
    rule = {"AllowedOrigins": ["*"], "AllowedMethods": ["GET"]}
    bucket.Cors().put(CORSConfiguration={"CORSRules": [rule]})
    async with ObjectStorage(live_settings) as storage:
        await storage.allow_origins([SITE])
    assert _allowed(bucket) == [SITE]
