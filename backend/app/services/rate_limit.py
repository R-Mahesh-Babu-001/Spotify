"""Rate limits kept in PostgreSQL, so every API process shares the same counts."""

import hashlib
import time
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.dialects.postgresql import insert

from app.core.errors import RateLimitedError
from app.db.session import Sessions
from app.models import RateLimit


@dataclass(frozen=True)
class Limit:
    name: str
    attempts: int
    seconds: int


LOGIN_PER_ACCOUNT = Limit("login-account", 10, 15 * 60)
LOGIN_PER_ADDRESS = Limit("login-address", 50, 15 * 60)
SIGNUP_PER_ADDRESS = Limit("signup-address", 10, 60 * 60)
RESET_PER_ACCOUNT = Limit("reset-account", 3, 60 * 60)
RESET_PER_ADDRESS = Limit("reset-address", 20, 60 * 60)
RESET_BY_ADMIN = Limit("reset-admin", 5, 60 * 60)
REQUESTS_PER_USER = Limit("requests-user", 20, 60 * 60)
SEARCH_MISSES_PER_USER = Limit("misses-user", 60, 60 * 60)
UPLOAD_PER_USER = Limit("upload-user", 200, 60 * 60)


class RateLimiter:
    def __init__(self, sessions: Sessions) -> None:
        self._sessions = sessions

    async def hit(self, limit: Limit, identity: str) -> None:
        """Count one attempt, and refuse it when there were too many in this time window."""
        now = int(time.time())
        window = now // limit.seconds
        ends_at = (window + 1) * limit.seconds
        # Hashed, so the table holds no emails or addresses.
        who = hashlib.sha256(identity.lower().encode()).hexdigest()
        row = insert(RateLimit).values(
            key=f"{limit.name}:{window}:{who}",
            count=1,
            expires_at=datetime.fromtimestamp(ends_at, UTC),
        )
        count = row.on_conflict_do_update(
            index_elements=[RateLimit.key], set_={"count": RateLimit.count + 1}
        ).returning(RateLimit.count)
        async with self._sessions.begin() as session:
            used = await session.scalar(count) or 0
        if used > limit.attempts:
            raise RateLimitedError(
                "Too many attempts. Please wait and try again.",
                headers={"Retry-After": str(ends_at - now)},
            )
