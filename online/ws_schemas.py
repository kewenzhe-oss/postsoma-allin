import re
from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator

_UNSAFE_NAME_CHARS = re.compile(r"[\x00-\x1f\x7f<>]")


def _clean_display_name(value: str) -> str:
    cleaned = _UNSAFE_NAME_CHARS.sub("", value or "").strip()
    if not cleaned:
        raise ValueError("display_name must not be empty")
    return cleaned


class BYOKProviderConfig(BaseModel):
    provider_name: str = Field(..., min_length=1, max_length=64)
    model: str = Field(..., min_length=1, max_length=128)
    api_key: str = Field(..., min_length=1, max_length=512)
    # Optional: override the provider's default endpoint (for third-party / self-hosted APIs)
    base_url: Optional[str] = Field(default=None, max_length=512)

class TestConnectionRequest(BaseModel):
    provider_name: str = Field(..., min_length=1, max_length=64)
    model: str = Field(..., min_length=1, max_length=128)
    api_key: str = Field(..., min_length=1, max_length=512)
    # Optional: custom base URL for third-party / self-hosted compatible APIs
    base_url: Optional[str] = Field(default=None, max_length=512)

class TestConnectionResponse(BaseModel):
    ok: bool
    model: Optional[str] = None
    message: str
    error_code: Optional[str] = None

# HTTP Requests / Responses
class CreateRoomRequest(BaseModel):
    mode: Literal["hvsh", "human_vs_ai"] = "hvsh"
    ai_config: Optional[BYOKProviderConfig] = None
    display_name: str = Field(default="Player 1", min_length=1, max_length=40)

    _clean_name = field_validator("display_name")(_clean_display_name)

class CreateRoomResponse(BaseModel):
    room_id: str
    player_id: str
    player_token: str

class JoinRoomRequest(BaseModel):
    display_name: str = Field(..., min_length=1, max_length=40)

    _clean_name = field_validator("display_name")(_clean_display_name)

class JoinRoomResponse(BaseModel):
    player_id: str
    player_token: str

class UpdateAIConfigRequest(BaseModel):
    player_token: str = Field(..., min_length=1, max_length=256)
    ai_config: BYOKProviderConfig

# WebSocket Incoming Actions
class WSPlayerAction(BaseModel):
    action: str = Field(..., min_length=1, max_length=32)
    amount: Optional[int] = Field(default=None, ge=0, le=10_000_000)
