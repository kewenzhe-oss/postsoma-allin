import os
import logging
import re
import shlex
import sys
from contextlib import asynccontextmanager
from typing import Optional
try:
    import fcntl
except ImportError:
    fcntl = None
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from online.ai_providers import init_provider_client, close_provider_client
from online.room_manager import room_manager
from online.routes import MAX_WS_MESSAGE_BYTES, router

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


def _extract_worker_flags(tokens, source_prefix=""):
    found = []
    for index, argument in enumerate(tokens):
        if argument in ("--workers", "-w"):
            value = tokens[index + 1] if index + 1 < len(tokens) else ""
            found.append((f"{source_prefix}{argument}", value))
        elif argument.startswith("--workers="):
            found.append((f"{source_prefix}--workers", argument.split("=", 1)[1]))
        elif argument.startswith("-w") and len(argument) > 2:
            found.append((f"{source_prefix}-w", argument[2:]))
    return found


def _configured_worker_count():
    """Return the effective Uvicorn/Gunicorn worker count, rejecting non-integers."""
    configured = []
    if "WEB_CONCURRENCY" in os.environ:
        configured.append(("WEB_CONCURRENCY", os.getenv("WEB_CONCURRENCY") or "1"))

    configured.extend(_extract_worker_flags(sys.argv))

    gunicorn_args = os.getenv("GUNICORN_CMD_ARGS", "").strip()
    if gunicorn_args:
        configured.extend(_extract_worker_flags(shlex.split(gunicorn_args), source_prefix="GUNICORN_CMD_ARGS:"))

    worker_counts = []
    for source, raw_value in configured:
        try:
            worker_counts.append((source, int(raw_value)))
        except ValueError as exc:
            raise RuntimeError(f"{source} must be an integer.") from exc
    return worker_counts


def _acquire_single_worker_lock():
    if fcntl is None or os.getenv("SINGLE_WORKER_LOCK_DISABLE") == "1":
        return None
    lock_path = os.getenv("SINGLE_WORKER_LOCK_PATH", "/tmp/postsoma-allin-online.lock")
    lock_file = open(lock_path, "a+")
    try:
        fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        lock_file.close()
        raise RuntimeError(
            "Another online API worker already holds the single-worker lock "
            f"({lock_path}); rooms live in process memory so only one worker may run."
        ) from None
    lock_file.seek(0)
    lock_file.truncate()
    lock_file.write(f"{os.getpid()}\n")
    lock_file.flush()
    return lock_file


def _release_single_worker_lock(lock_file):
    if lock_file is None:
        return
    try:
        if fcntl is not None:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)
    finally:
        lock_file.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    for name in ("uvicorn.access", "uvicorn.error", "gunicorn.access", "gunicorn.error"):
        logging.getLogger(name).addFilter(room_access_log_filter)
    invalid_workers = [
        (source, workers)
        for source, workers in _configured_worker_count()
        if workers != 1
    ]
    if invalid_workers:
        source, workers = invalid_workers[0]
        raise RuntimeError(
            f"{source}={workers}: rooms and connections live in process memory; "
            "the online API must run with exactly one worker."
        )
    lock_file = _acquire_single_worker_lock()
    init_provider_client()
    try:
        yield
    finally:
        await room_manager.shutdown()
        await close_provider_client()
        _release_single_worker_lock(lock_file)


app = FastAPI(title="POSTSOMA ALLIN Online API", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def validation_error_response(_request, error: RequestValidationError):
    return JSONResponse(status_code=422, content={
        "detail": [
            {"loc": item["loc"], "type": item["type"], "msg": "Invalid or missing request field."}
            for item in error.errors()
        ],
    })


PROJECT_PUBLIC_ORIGINS = (
    "https://www.205033.xyz",
    "https://205033.xyz",
    "https://postsoma-allin.vercel.app",
)
DEFAULT_ALLOWED_ORIGINS = (
    "http://localhost:5173,http://127.0.0.1:5173,"
    + ",".join(PROJECT_PUBLIC_ORIGINS)
)
configured_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", DEFAULT_ALLOWED_ORIGINS).split(",")
    if origin.strip()
]
allowed_origins = list(dict.fromkeys([*configured_origins, *PROJECT_PUBLIC_ORIGINS]))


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
    uvicorn.run(
        "online.app:app",
        host="0.0.0.0",
        port=8000,
        reload=os.getenv("UVICORN_RELOAD", "0") == "1",
        ws_max_size=MAX_WS_MESSAGE_BYTES,
    )
