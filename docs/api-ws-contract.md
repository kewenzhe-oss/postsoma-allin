# Frontend/Backend Contract: Online 1v1 Poker

## 1. HTTP Endpoints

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
- 好友房使用 `hvsh`，AI 房使用 `human_vs_ai`。建立 AI 房時提供 `ai_config`，包含 `provider_name`、`model`、`api_key` 及選填的 `base_url`。設定有誤時回傳 422。
- **Response** (200 OK):
  ```json
  {
    "room_id": "8-char-uuid",
    "player_id": "8-char-uuid",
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

`POST /api/ai/test-connection` 接收與 `ai_config` 相同的欄位，回傳 `ok`、`model`、`message` 與 `error_code`。內建 HTTPS 端點預設可用。自訂主機須由部署方核准。

---

## 2. WebSocket Connection

- **URL**：`wss://<domain>/ws/rooms/{room_id}?token={player_token}`

連線建立或重連時，伺服器先送出該玩家可見的歷史事件與 `state_sync`，再接續即時推播。每條連線上可見的事件 `seq` 應遞增。其他玩家的私牌事件與僅即時事件會讓全域序號留空。新連線接管同一席位，舊連線收到 4001 關閉。

所需真人全部連線後才開第一手。短暫斷線會暫停玩家回合，重連後延續剩餘時間。主動離房或重連寬限用盡時，房間結束並釋放資源。已完成對局可在保留期間查看結果。

預設閒置房間保留 30 分鐘，斷線寬限 30 秒，已結束的對局保留 15 分鐘。部署方可分別調整 `ROOM_TTL_SECONDS`、`CONNECTION_GRACE_SECONDS` 和 `GAME_OVER_RETENTION_SECONDS`。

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
            "is_active": true
          }
        ],
        "community_cards": ["♥A", "♠K", "♦5"],
        "pot": 40,
        "current_bet": 20,
        "stage": "flop",
        "current_turn_player_id": "player-id-of-p2",
        "dealer_position": 0,
        "small_blind": 5,
        "big_blind": 10
      },
      "private_player_state": {
        "player_id": "your-player-id",
        "hole_cards": ["♣J", "♠10"]
      }
    },
    "available_actions": [],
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
- `player_action_applied`
- `hand_finished`

### 3.3 Error (`error`)
用於通知使用者的操作被拒絕。
```json
{
  "type": "error",
  "message": "Action rejected"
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

`RAISE` 的 `amount` 是此下注輪加注後的總額。跟注金額由伺服器計算。

### 4.2 房間控制

| `type` | 用途 |
| --- | --- |
| `leave_room` | 結束房間並離場 |
| `start_next_hand` | 在牌局允許時略過下一手的等待 |
| `retry_match_review` | 在回顧可重試時再次請求 |

控制命令以 `{"type":"start_next_hand"}` 的形式發送。格式有誤時，伺服器回傳 `error` 並保留連線。
