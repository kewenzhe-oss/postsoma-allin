import pytest

from online import routes


@pytest.fixture(autouse=True)
def _reset_http_rate_limiter():
    routes.http_limiter.reset()
    yield
    routes.http_limiter.reset()
