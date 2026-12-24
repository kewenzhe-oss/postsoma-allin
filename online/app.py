import os
import logging
import re
from contextlib import asynccontextmanager
from typing import Optional
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from online.ai_providers import init_provider_client, close_provider_client
from online.room_manager import room_manager
from online.routes import router

logging.basicConfig(level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)


class RoomAccessLogFilter(logging.Filter):
    room_query = re.compile(r'(/ws/rooms/[^?\s"]+)\?[^\s"]+')

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        safe_message = self.room_query.sub(r'\1', message)
        if safe_message != message:
            record.msg = safe_message
            record.args = ()
        return True


room_access_log_filter = RoomAccessLogFilter()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    for name in ("uvicorn.access", "uvicorn.error", "gunicorn.access", "gunicorn.error"):
        logging.getLogger(name).addFilter(room_access_log_filter)
    try:
        workers = int(os.getenv("WEB_CONCURRENCY", "1") or "1")
    except ValueError:
        workers = 1
    if workers > 1:
        logger.error(
            "WEB_CONCURRENCY=%s: rooms and connections live in process memory, so the "
            "online API must run with a single worker (--workers 1).", workers,
        )
    init_provider_client()
    try:
        yield
    finally:
        await room_manager.shutdown()
        await close_provider_client()


app = FastAPI(title="POSTSOMA ALLIN Online API", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def validation_error_response(_request, error: RequestValidationError):
    return JSONResponse(status_code=422, content={
        "detail": [
            {"loc": item["loc"], "type": item["type"], "msg": "Invalid or missing request field."}
            for item in error.errors()
        ],
    })


DEFAULT_ALLOWED_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
allowed_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", DEFAULT_ALLOWED_ORIGINS).split(",")
    if origin.strip()
]


def is_origin_allowed(origin: Optional[str]) -> bool:
    """WebSocket Origin check. Non-browser clients send no Origin and are allowed."""
    if not origin:
        return True
    return "*" in allowed_origins or origin in allowed_origins


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)

@app.get("/health")
def health_check():
    return {"status": "ok"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("online.app:app", host="0.0.0.0", port=8000, reload=os.getenv("UVICORN_RELOAD", "0") == "1")
