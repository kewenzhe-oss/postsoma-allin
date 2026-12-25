# POSTSOMA · ALLIN

**Understand the spot before searching for an answer.**

POSTSOMA · ALLIN is an open-source poker decision-thinking tool. It uses the connected sequence **Hand → Context → Range → Price → Risk** to help players separate known information, stated assumptions, and remaining uncertainty before choosing an action.

[Live product](https://www.205033.xyz/) · [简体中文](README.md) · [Method & evidence](https://www.205033.xyz/about/) · [Source repository](https://github.com/kewenzhe-oss/postsoma-allin)

## Product position

The project is designed to build a transferable decision habit—not to reward volume, make users memorize charts, or let AI act as a strategy judge.

1. **Hand**: What do I have? Inspect made value, improvement paths, blockers, and postflop playability.
2. **Context**: What spot am I in? Confirm position, effective stack, pot state, prior action, and format.
3. **Range**: What could we each have? Think in combinations, frequencies, primary tendencies, and boundaries.
4. **Price**: What does investing more require? Build the final pot and calculate required equity.
5. **Risk**: What could distort the decision? Check dirty outs, rake, future betting, missing information, and result bias.

> This project is not a complete GTO (Game Theory Optimal) solver, an authoritative strategy database, a real-money poker platform, or a verified AI strategy judge.

## Current capabilities

### Learn

- Decision Guide: learn the five-question process without entering cards or pot values.
- Guided River Decision Case: step through all five questions and the final action while separating frozen assumptions, math thresholds, and single-hand outcomes.
- One global English / Simplified Chinese interface preference stored locally in the browser.
- Visible separation between math facts, versioned references, AI explanations, user observations, and hand results.

### Tools

- **Scenario Library (`scenario-library-v1`)**: now exposed on the home screen (`/?training=scenario-library`) as the unified training foundation, pairing deterministic HU (Heads-Up) Button 100 BB scenarios (`L3_versioned_training_baseline`) with independent price bridge nodes (`L1_math_fact`). A cross-tool weak-skill review bar aggregates due mistakes across all local storage keys.
- **Range Reference**: a 169-cell HU preflop matrix with versioned frequencies and assumptions (`hu-btn-rfi-100bb-v1`).
- **Preflop Reference Drill**: compare Raise / Limp / Fold choices inside one explicitly limited scenario, with reasoning and single-condition variation follow-ups.
- **Price Builder**: build the final pot, calculate required equity, then compare a stated equity assumption (`pot-odds-catalog-v2`, 32 frozen math questions, 8 per round, backward compatible with `pot-odds-v1`), saving per-skill mistakes.
- **Range Updating Drill**: 12 frozen questions (6 per round) covering raise, call, and check likelihood updates using combo counts and supplied frequencies.
- **Combos and Blockers**: 12 card-removal and frozen range-share questions (6 per round) verified by deck enumeration.
- **Board Changes**: 12 turn made-hand judgment questions (6 per round) verified against the existing hand evaluator.
- **Betting Price**: 12 zero-showdown-equity river math questions (6 per round) contrasting break-even bluff fold frequency and call equity thresholds, plus betting EV (Expected Value).
- **Position, SPR & Equity Realization**: 12 questions (1 SPR [Stack-to-Pot Ratio] case + 2 branch-EV cases per round) with explicit conditional variations.
- **Betting Purpose & Relative Strength**: 3 fixed cases (12 follow-up prompts total) examining value sources, opponent responses, missing information, and outcome bias with the same top pair.
- **Explorer**: inspect Hero cards, a flop, made hands, draw-hit probability, board texture, and a simplified manual price experiment.

### Apply

- Private heads-up friend rooms.
- BYOK (Bring Your Own Key) AI free play with configured OpenAI-compatible, Gemini, and other supported providers.
- Server-authoritative table state over FastAPI and WebSocket.

Friend and AI games are free-play environments with no verified training score. AI and a single runout are not training judges.

## Data and evidence boundaries

| Data / feature | Evidence type | Scope and limitation |
|---|---|---|
| `hu-btn-rfi-100bb-v1` / `baseline-v1` | Internal versioned training reference | Only Heads-up · SB/Button · 100 BB · Unopened Pot · Open 2.5 BB; not solver output and not applicable to 6-max, MTT, BB defend, or different stack/rake/open-size assumptions |
| `pot-odds-v1` / `pot-odds-catalog-v2` | Fixed math model and current 32-question catalog | Hero equity comes from the exercise assumptions |
| Explorer outs / Rule of 2/4 | Conceptual aid | Draw-hit probability is not real equity versus a range and cannot independently judge Call/Fold |
| Friend / BYOK AI | Free-play outcome and explanation | Does not override a math fact or become authoritative strategy scoring |

See [llms-full.txt](frontend/poker_llm_web/public/llms-full.txt) for the complete machine-readable product boundary. Scenario Library is now publicly accessible as the unified training entry at `/?training=scenario-library`.

## Architecture

```text
Browser
├── Vue 3 + Vite + Vue Router
├── Pinia + Element Plus
├── Versioned training data / seed / localStorage
└── HTTP + WebSocket
        │
        ▼
FastAPI
├── Private rooms and connection management
├── Server-authoritative poker state machine
├── BYOK provider adapters
└── In-memory room state (no account database)
```

| Layer | Technology |
|---|---|
| Frontend | Vue 3, Vite, Vue Router, Pinia, Element Plus |
| Backend | Python, FastAPI, Pydantic, WebSocket, Uvicorn (single worker: `--workers 1`) |
| Training data | Versioned JavaScript snapshots, fixed math questions, localStorage |
| Online state | FastAPI process memory; persistence across room deletion or restart is not guaranteed |
| Frontend deployment | Vercel configuration with SPA routing, a static About entry, and indexing boundaries |

## Repository structure

```text
postsoma-allin/
├── frontend/poker_llm_web/       # Vue app, learning tools, and SEO/GEO assets
├── online/                       # FastAPI rooms, WebSocket, AI providers, sessions
├── tests/                        # API and online-engine regression tests
├── docs/                         # API/WebSocket and architecture notes
├── archive/legacy_cli/           # Archived multi-AI CLI and prompt templates
├── poker_engine.py               # Poker engine shared by online play and the CLI
├── engine_info.py                # Core card/suit/stage definitions
├── game_info.py                  # Table state data structures
├── requirements.txt              # Upgradable Python runtime bounds
├── requirements.lock             # Reproducible runtime dependency lock
├── requirements-dev.txt          # Python test dependency bounds
├── requirements-dev.lock         # Full CI test dependency lock
└── LICENSE                       # MIT License
```

## Local development

### Requirements

- Node.js 22+
- npm
- Python 3.11+

### 1. Clone

```bash
git clone https://github.com/kewenzhe-oss/postsoma-allin.git
cd postsoma-allin
```

### 2. Start the frontend

Preflop, Price Builder, Decision Guide, and Explorer work without an API key or backend.

```bash
cd frontend/poker_llm_web
npm install
npm run dev
```

Open `http://localhost:5173`.

### 3. Start the online-room backend

From the repository root in another terminal:

```bash
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.lock
ALLOWED_ORIGINS=http://localhost:5173 uvicorn online.app:app --reload --port 8000 --ws-max-size 8192
```

Windows PowerShell activation and startup:

```powershell
.venv\Scripts\Activate.ps1
$env:ALLOWED_ORIGINS="http://localhost:5173"
uvicorn online.app:app --reload --port 8000 --ws-max-size 8192
```

> Rooms and WebSocket connections live in FastAPI process memory, so production deployments must run a single worker (`--workers 1`). See [.env.example](.env.example) for all environment variables.

Create `frontend/poker_llm_web/.env.local`:

```env
VITE_API_URL=http://localhost:8000
```

`npm run build` validates `VITE_API_URL`. Production builds require an HTTPS origin (local loopback `http://localhost` / `http://127.0.0.1` / `http://[::1]` is also accepted for local builds), with no credentials, query parameters, or fragments. In dev mode, `vite.config.js` proxies `/api` and `/ws` directly to `http://127.0.0.1:8000`.

Health check: `http://localhost:8000/health`.

### 4. Archived multi-AI CLI

The original simulator lives in [archive/legacy_cli](archive/legacy_cli/README.md). Web development starts with FastAPI and Vite.

## Frontend commands

Run inside `frontend/poker_llm_web`:

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite development server |
| `npm run build` | Generate SEO assets, build the app, and create the static `/about/` entry |
| `npm run preview` | Preview the production build |
| `npm run check` | Run the full frontend verification suite |
| `npm run check:preflop-range` | Validate all 169 hands, frequencies, coordinates, actions, and explanations |
| `npm run check:pot-odds` | Validate pot-odds formulas, EV boundaries, and the fixed catalog |
| `npm run check:decision-learning` | Validate guided-case EV, single-condition changes, thresholds, and bilingual questions |
| `npm run check:learning-review` | Validate skill isolation, legacy migration, weak-skill priority, and Bayesian updates |
| `npm run check:decision-labs` | Validate card removal, bluff EV, bilingual options, paired sessions, and isolated mistake logs |
| `npm run check:scenario-library` | Validate evidence, adapters, nodes, scheduling, and safe storage |
| `npm run check:unified-training` | Validate unified training catalog, mistake deduplication, and overview |
| `npm run check:bet-sizing` | Validate pot-proportion bet sizing math |
| `npm run check:gameplay-interaction` | Validate gameplay submission and turn recovery state machine |
| `npm run check:typography` | Validate font tokens, WCAG contrast, and weight guardrails |
| `npm run check:seo-geo` | Validate canonical URLs, JSON-LD, robots, sitemap, and machine knowledge |
| `npm run generate:seo` | Regenerate `robots.txt` and `sitemap.xml` from shared metadata |

`npm run check` runs every `scripts/check-*.mjs` check automatically.

## Python tests

```bash
python3 -m pip install -r requirements-dev.lock
python3 -m pytest
```

## BYOK, privacy, and security

- Training answers, language preference, and review history may be stored in browser localStorage/sessionStorage. There is no learning-account database.
- BYOK keys are kept in browser memory during use. Connection tests and AI games transmit the credential to the POSTSOMA backend and the selected provider. Browser storage can retain non-secret provider settings.
- Built-in HTTPS endpoints work by default, together with the approved BYOK-compatible hosts `api.gptsapi.net` and `api.mistral.ai`. Operators can add trusted endpoint overrides with the comma-separated `BYOK_ALLOWED_HOSTS` setting and restrict outbound traffic at the network layer.
- GA4 and Umami receive page categories and sanitized referrers. The manual page-view payloads omit invite IDs, query strings and fragments.
- Room tokens and live state are operational data and are not published in the sitemap, JSON-LD, or `llms.txt`.
- Current room state lives in server memory and is not guaranteed to survive a restart.
- Production deployments should restrict `ALLOWED_ORIGINS`, use HTTPS/WSS, and never log API keys or player tokens.

## API and protocol

- HTTP / WebSocket contract (Traditional Chinese): [docs/api-ws-contract.md](docs/api-ws-contract.md)
- Online 1v1 architecture (Traditional Chinese): [docs/online-1v1-architecture.md](docs/online-1v1-architecture.md)
- Gameplay & cross-device audit log (Simplified Chinese): [docs/gameplay-audit-2026-10-04.md](docs/gameplay-audit-2026-10-04.md)
- FastAPI entry: `online.app:app`
- WebSocket: `/ws/rooms/{room_id}?token={player_token}`

## SEO / GEO

(GEO: Generative Engine Optimization)

- Canonical site: <https://www.205033.xyz/>
- Method, evidence, and citation guide: <https://www.205033.xyz/about/>
- Machine index: [llms.txt](frontend/poker_llm_web/public/llms.txt) · [llms-full.txt](frontend/poker_llm_web/public/llms-full.txt)
- Sitemap: [sitemap.xml](frontend/poker_llm_web/public/sitemap.xml)
- Maintenance rules: [GEO / SEO Skill](.agents/skills/geo-seo-optimization/SKILL.md)

These assets improve machine readability; they do not guarantee search ranking, AI citation, or rich-result eligibility.

## Contributing

Use [Issues](https://github.com/kewenzhe-oss/postsoma-allin/issues) for reproducible reports, or open a focused Pull Request. Range, probability, or strategy data must include its source, version, scenario assumptions, license, and validation method before it can be admitted as training truth.

## License

Project code is available under the [MIT License](LICENSE). Poker content, model providers, and external services remain subject to their own terms and applicable law.
