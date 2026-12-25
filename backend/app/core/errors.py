"""Application errors and the handlers that turn every failure into a Problem body."""

from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError
from starlette.exceptions import HTTPException
from structlog.contextvars import get_contextvars

from app.schemas.problem import FieldProblem, Problem

_BAD_TEXT = ("22021", "22P05")


class AppError(Exception):
    """Base class for expected failures raised by services."""

    status = HTTPStatus.BAD_REQUEST
    code = "bad_request"

    def __init__(self, detail: str, *, headers: dict[str, str] | None = None) -> None:
        super().__init__(detail)
        self.detail = detail
        self.headers = headers


class NotFoundError(AppError):
    status = HTTPStatus.NOT_FOUND
    code = "not_found"


class ConflictError(AppError):
    status = HTTPStatus.CONFLICT
    code = "conflict"


class UnauthorizedError(AppError):
    status = HTTPStatus.UNAUTHORIZED
    code = "unauthorized"


class ForbiddenError(AppError):
    status = HTTPStatus.FORBIDDEN
    code = "forbidden"


class RateLimitedError(AppError):
    status = HTTPStatus.TOO_MANY_REQUESTS
    code = "rate_limited"


class StorageFullError(AppError):
    status = HTTPStatus.INSUFFICIENT_STORAGE
    code = "storage_full"


def problem_response(
    status: int,
    code: str,
    detail: str,
    *,
    errors: list[FieldProblem] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    problem = Problem(
        title=HTTPStatus(status).phrase,
        status=status,
        code=code,
        detail=detail,
        request_id=get_contextvars().get("request_id"),
        errors=errors,
    )
    return JSONResponse(
        problem.model_dump(exclude_none=True),
        status_code=status,
        headers=headers,
        media_type="application/problem+json",
    )


async def _handle_app_error(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AppError)  # noqa: S101 - narrows the type for mypy
    return problem_response(exc.status, exc.code, exc.detail, headers=exc.headers)


async def _handle_http_error(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, HTTPException)  # noqa: S101
    code = HTTPStatus(exc.status_code).name.lower()
    headers = dict(exc.headers) if exc.headers else None
    return problem_response(exc.status_code, code, str(exc.detail), headers=headers)


async def _handle_validation_error(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)  # noqa: S101
    # Submitted values are left out on purpose: they can contain passwords.
    errors = [
        FieldProblem(field=".".join(str(part) for part in e["loc"]), message=e["msg"])
        for e in exc.errors()
    ]
    return problem_response(422, "validation_error", "Some fields are not valid.", errors=errors)


async def _handle_database_error(_: Request, exc: Exception) -> JSONResponse:
    """PostgreSQL cannot store the NUL character. Everything else is our own mistake."""
    assert isinstance(exc, DBAPIError)  # noqa: S101
    if getattr(exc.orig, "sqlstate", None) not in _BAD_TEXT:
        raise exc
    return problem_response(422, "validation_error", "The text has characters that cannot be used.")


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _handle_app_error)
    app.add_exception_handler(DBAPIError, _handle_database_error)
    app.add_exception_handler(HTTPException, _handle_http_error)
    app.add_exception_handler(RequestValidationError, _handle_validation_error)
