import os
import logging
import re
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from online.room_manager import room_manager
from online.routes import router

logging.basicConfig(level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)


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
    for name in ("uvicorn.access", "uvicorn.error"):
        logging.getLogger(name).addFilter(room_access_log_filter)
    try:
        yield
    finally:
        await room_manager.shutdown()


app = FastAPI(title="Poker LLM Online API", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def validation_error_response(_request, error: RequestValidationError):
    return JSONResponse(status_code=422, content={
        "detail": [
            {"loc": item["loc"], "type": item["type"], "msg": "Invalid or missing request field."}
            for item in error.errors()
        ],
    })


allowed_origins = [origin.strip() for origin in os.getenv("ALLOWED_ORIGINS", "*").split(",")]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)

@app.get("/health")
def health_check():
    return {"status": "ok"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("online.app:app", host="0.0.0.0", port=8000, reload=True)
