import pytest

from app.services.catalog import slugify


@pytest.mark.parametrize(
    ("name", "slug"),
    [
        ("Hip-Hop / Rap", "hip-hop-rap"),
        ("ಕನ್ನಡ ಜಾನಪದ", "ಕನ್ನಡ-ಜಾನಪದ"),
        ("हिन्दी", "हिन्दी"),
        ("_R&B_", "r-b"),
    ],
)
def test_addresses_keep_every_script(name: str, slug: str) -> None:
    assert slugify(name) == slug
