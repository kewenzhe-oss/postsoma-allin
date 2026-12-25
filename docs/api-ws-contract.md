# Frontend/Backend Contract: Online 1v1 Poker

## 1. HTTP Endpoints

> 前端路由使用 `hvh` / `hva`，對應後端 API `mode` 值為 `hvsh` / `human_vs_ai`。

### 1.0 Health Check
- **URL**: `GET /health`
- **Response** (`200 OK`): `{"status": "ok"}`

### 1.1 Create Room
建立一個新的對局房間。
- **URL**: `POST /api/rooms`
- **Request Body**:
  ```json
  {
    "mode": "hvsh",
    "display_name": "Player 1"
  }
  ```
- 好友房使用 `hvsh`，AI 房使用 `human_vs_ai`。建立 AI 房時提供 `ai_config`，包含 `provider_name`（`openai` | `deepseek` | `openrouter` | `qwen` | `gemini` | `custom`）、`model`（最長 128 字元）、`api_key`（最長 512 字元）及選填的 `base_url`（HTTPS，最長 512 字元）。`display_name` 長度 1–40 字元，控制字元與 `<`/`>` 會被移除。
- 驗證錯誤回傳 HTTP `422`：`RequestValidationError` 會過濾輸入值，統一回傳 `{"detail": [{"loc": [...], "type": "...", "msg": "Invalid or missing request field."}]}`；路由層 `ProviderConfigError` 會回傳結構化 `{"detail": {"error_code": "...", "message": "..."}}`，其他錯誤回傳 `{"detail": "<string>"}`。達房間上限（`MAX_ROOMS`）回傳 `503`；達單 IP 房間上限（`MAX_ROOMS_PER_IP`）或觸發限流回傳 `429`。
- **Response** (200 OK):
  ```json
  {
    "room_id": "12-char-urlsafe-id",
    "player_id": "8-char-hex-id",
    "player_token": "secret-token-for-ws"
  }
  ```

### 1.2 Join Room
加入一個已經存在的對局房間。
- **URL**: `POST /api/rooms/{room_id}/join`
- **Request Body**:
  ```json
  {
    "display_name": "Player 2"
  }
  ```
- **Response** (200 OK):
  ```json
  {
    "player_id": "8-char-uuid",
    "player_token": "secret-token-for-ws"
  }
  ```
- **Errors**: 
  - 404 Room not found
  - 400 Room is full

### 1.3 BYOK 連線測試

`POST /api/ai/test-connection` 接收與 `ai_config` 相同的欄位，即使驗證或連線失敗亦回傳 HTTP `200`（`ok: false`），包含 `ok`、`model`、`message` 與 `error_code`。

常見 `error_code`：`UNSUPPORTED_PROVIDER`、`MISSING_BASE_URL`、`HTTPS_REQUIRED`、`INVALID_ENDPOINT`、`ENDPOINT_NOT_ALLOWED`、`CONFIG_ERROR`、`TIMEOUT`、`NETWORK_ERROR`、`INVALID_RESPONSE`、`RESPONSE_TOO_LARGE`、`HTTP_<status>`。HTTP `200` 也必須包含可讀的 assistant 回覆，錯誤包絡不會被當成成功。內建 HTTPS 端點與 `api.gptsapi.net`、`api.mistral.ai` 預設核准。其他自訂主機須列入 `BYOK_ALLOWED_HOSTS`、在連線層綁定已驗證的公開全域 IP（防止 DNS rebinding），且回應體受解碼字節上限保護。

### 1.4 更新局內 AI 設定（可選恢復）

- **URL**: `PATCH /api/rooms/{room_id}/ai-config`
- **Request Body**: `{"player_token": "...", "ai_config": { ...BYOKProviderConfig }}`
- 僅限進行中的 `human_vs_ai` 房間與有效人類席位 token（無效回傳 `403`）。會重新執行端點與公開 IP 驗證、更新記憶體內的 `ai_config` 並嘗試恢復暫停中的 AI 回合，同時遵守短暫金鑰保留上限。

---

## 2. WebSocket Connection

- **URL**：`wss://<domain>/ws/rooms/{room_id}?token={player_token}`

連線建立或重連時，伺服器先驗證 `Origin`（依據 `ALLOWED_ORIGINS`），再送出最多 400 條該玩家可見的近期歷史事件與權威 `state_sync`，接著推播即時訊息。每條連線上可見的事件 `seq` 遞增。其他玩家的私牌事件與僅即時事件會讓全域序號留空。房間事件歷史上限為 3,000 條，完整當前局面由 `state_sync` 還原。新連線接管同一席位，舊連線收到 `4001` 關閉。

常見關閉代碼：`4000`（房間關閉/過期）、`4001`（被新連線接管）、`4003`（無效 token 或 Origin 不允許）、`4004`（房間不存在/已關閉）、`1001`（伺服器關閉）、`1008`（慢速消費者佇列超限）、`1011`（初始化或傳送失敗）。

所需真人全部連線後才開第一手。短暫斷線會暫停玩家回合，重連後延續剩餘時間。主動離房或重連寬限用盡時，房間結束並釋放資源。已完成對局可在保留期間查看結果。

預設閒置房間保留 30 分鐘，斷線寬限 30 秒，已結束的對局保留 15 分鐘。部署方可分別調整 `ROOM_TTL_SECONDS`、`CONNECTION_GRACE_SECONDS` 和 `GAME_OVER_RETENTION_SECONDS`。

WebSocket 文字訊息應用層上限為 8 KiB。以 `online.app` 直接啟動時會同步設定 Uvicorn 的 `ws_max_size`；外部啟動指令仍應加上 `--ws-max-size 8192`，反向代理也應設定相同或更低的上限。

---

## 3. Server-to-Client Messages

Server 主動推播給 Client 的訊息格式。所有訊息最外層都有 `type` 屬性。

### 3.1 State Sync (`state_sync`)
用於完整同步當前玩家可見的遊戲狀態。
```json
{
  "type": "state_sync",
  "payload": {
    "state": {
      "public_state": {
        "seats": [
          {"player_id": "...", "display_name": "P1"},
          {"player_id": "...", "display_name": "P2"}
        ],
        "players": [
          {
            "player_id": "...",
            "display_name": "P1",
            "chips": 980,
            "bet_in_round": 20,
            "total_bet": 20,
            "folded": false,
            "all_in": false,
            "is_active": true,
            "revealed_hole_cards": null
          }
        ],
        "community_cards": ["♥A", "♠K", "♦5"],
        "pot": 40,
        "current_bet": 20,
        "stage": "flop",
        "current_turn_player_id": "player-id-of-p2",
        "dealer_position": 0,
        "dealer_player_id": "player-id-of-p1",
        "small_blind": 5,
        "big_blind": 10,
        "game_status": "in_hand",
        "match_winner": null,
        "can_start_next_hand": false
      },
      "private_player_state": {
        "player_id": "your-player-id",
        "hole_cards": ["♣J", "♠10"]
      }
    },
    "available_actions": [
      {"action": "FOLD", "amount": null, "min_amount": null, "max_amount": null},
      {"action": "CALL", "amount": 20, "min_amount": null, "max_amount": null},
      {"action": "RAISE", "amount": null, "min_amount": 40, "max_amount": 1000}
    ],
    "absent_players": {}
  }
}
```

### 3.2 Engine Event (`engine_event`)
用於廣播遊戲發生的特定事件（如：發牌、下注、結束）。
```json
{
  "type": "engine_event",
  "event": {
    "seq": 15,
    "type": "player_action_applied",
    "payload": {
      "player_id": "...",
      "action": "RAISE",
      "amount": 20
    }
  }
}
```
**常見 Event Type**:
- `hand_started`
- `blinds_posted` (`small_blind` / `big_blind` 是該手實際投入的籌碼；`public_state.small_blind` / `big_blind` 保留牌桌設定值)
- `private_hole_cards` (此事件會被 Server 過濾，只發給對應玩家)
- `community_cards_dealt`
- `player_action_applied`（注意：`amount` 為本動作**增量**投入；`raise_to` / `bet_in_round` 為本下注輪總額；`action` 統一正規化為 `FOLD`/`CHECK`/`CALL`/`RAISE`/`ALL_IN`）
- `hand_finished`
- `state_updated`
- `ai_thought`
- `ai_unavailable`（僅即時廣播，不重播）
- `game_over`
- `ai_match_review`（`status`: `pending` | `ready` | `error` | `unavailable`）
  - 失敗重試被拒絕時，`status=error` 並帶 `error_code`：`REVIEW_RETRY_EXPIRED`、`REVIEW_RETRY_LIMIT` 或 `REVIEW_RETRY_COOLDOWN`
  - `REVIEW_RETRY_COOLDOWN` 另帶 `retry_after_seconds`，用戶端可據此更新重試提示

### 3.3 Error (`error`)
用於通知使用者的操作被拒絕。
```json
{
  "type": "error",
  "error_code": "ACTION_REJECTED",
  "message": "Action rejected"
}
```
常見 `error_code`：`INVALID_MESSAGE`、`ACTION_REJECTED`、`RATE_LIMITED`。

### 3.4 Heartbeat (`pong`)
回覆客戶端的 `{"type": "ping"}` 心跳：
```json
{
  "type": "pong"
}
```

---

## 4. Client-to-Server Messages

客戶端可以提交伺服器允許的行動，或發送房間控制命令。

### 4.1 Player Action
前端必須**嚴格根據** Server 給的 `available_actions` 來構建此請求，不可自行發明 Action 或非法的 Amount。
```json
{
  "action": "RAISE",
  "amount": 40
}
```
如果沒有 `amount`（例如 FOLD 或 CHECK），則省略或設為 `null`：
```json
{
  "action": "FOLD"
}
```

`RAISE` 的 `amount` 是此下注輪加注後的**總額**（與 `player_action_applied.raise_to` 對應）。`ALL_IN`、`FOLD`、`CHECK`、`CALL` 不需 `amount`，跟注金額由伺服器計算。

### 4.2 房間控制

| `type` | 用途 |
| --- | --- |
| `ping` | 心跳保活，伺服器回覆 `{"type":"pong"}` |
| `leave_room` | 結束房間並離場 |
| `start_next_hand` | 在牌局允許時略過下一手的等待 |
| `retry_ai_turn` | 在 `ai_unavailable` 後顯式重試停滯的 AI 回合 |
| `retry_match_review` | 在回顧可重試時再次請求（含冷卻與次數上限） |

控制命令以 `{"type":"start_next_hand"}` 的形式發送。格式有誤時，伺服器回傳 `error` 並保留連線。
