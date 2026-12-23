from app.export_openapi import OUTPUT, build_schema


def test_committed_schema_is_current() -> None:
    assert OUTPUT.read_text(encoding="utf-8") == build_schema(), (
        "Run `uv run python -m app.export_openapi`, then `npm run api:types` in frontend/"
    )
