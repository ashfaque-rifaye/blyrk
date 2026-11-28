# Blyrk

**Live captions that can trade.** Blyrk listens to market-moving events (a Fed press conference, a CPI print, an earnings call, a voice note in your trading group) and puts the words on your **Even Realities G2** glasses. When something is said that moves your position, Blyrk shows the exact quote, the impact on *your* P&L and one action. One tap executes it on Binance (testnet), posts the trade card to Telegram, and the whole session lands in Notion.

Built for the [Heads Up: Even Realities Hackathon](https://dorahacks.io/hackathon/even-realities/detail) (TVM Ventures × Daos Hub, Nov 23–29, 2026).

**Track:** Exchanges & Stocks (Binance) · also eligible for *Best Telegram integration*

> Status: work in progress. Built during the hackathon.

## The problem

Markets move in seconds on *words*: "not appropriate to cut", "guidance raised", "we see no recession". Traders watch the stream, a chart and an order ticket at the same time. By the time they've read the headline on X and switched to the exchange app, the move is gone. Afterwards nobody remembers why they traded.

Smart glasses already do live captions (Meta Ray-Ban Display). Nobody has connected captions to *your positions* and *your exchange*.

## How it works

```
 G2 mic / Telegram voice notes / event replay
            │ 16 kHz PCM, OGG
            ▼
   Blyrk server ── speech-to-text ──► live captions ──► G2 lens
            │
            ├─ Claude: "is this market-moving? which way? quote it"
            │
            ├─ rules engine: your position + signal ─► one suggested action
            │
            ├─ Binance (testnet): price feed + order on one tap
            ├─ Telegram: trade cards out, voice notes in
            └─ Notion: session timeline, quotes, trades, AI recap
```

### On the glasses (576×288, monochrome)

| Screen | What you see | Input |
|---|---|---|
| **Home** | Position, P&L, "ready" | tap = start listening · hold = voice note |
| **Live** | Rolling captions, event clock, live price | hold = voice command · double-tap = end |
| **Signal** | ▼ HAWKISH · the exact quote · BTC move · *your* P&L impact · "Hedge 50%?" | tap = execute · swipe = skip |
| **Done** | Fill price, "posted to Telegram" | tap = undo (5 s) |
| **Recap** | Signals, trades, P&L · saved to Notion | double-tap = exit |

### Voice modes

1. **Listen:** ambient captions from the G2 mic (or a scripted replay for demos).
2. **Command (hold to talk):** "sell a quarter", "note: Powell sounded uncertain", "flatten". Claude parses it into an action you confirm with a tap.
3. **Voice notes:** dictate a thought mid-session; it's timestamped into the Notion recap. Voice notes sent to the Telegram bot during a session are transcribed and analyzed too.

### Safety

- Testnet / paper only. No user funds are held. No financial advice: Claude labels what was *said*; a deterministic rules engine sizes the suggestion; nothing executes without your tap; every trade has a 5-second undo.
- API keys stay on the server and are never shipped in the glasses app.

## AI models, cost and monitoring

| Job | Default model | Fallbacks |
|---|---|---|
| Is this line market-moving? Voice-command parsing. Session recap. | Claude Haiku 5.5 | Gemini 2.5 Flash-Lite (Vertex AI) → Gemini 3.5 Flash-Lite (AI Studio) → keyword rules |
| Speech-to-text (G2 mic, Telegram voice notes) | Gemini 2.5 Flash-Lite (Vertex AI) | Gemini 3.5 Flash-Lite (AI Studio) → any OpenAI-compatible endpoint |

- **Every call is metered**: tokens (text, audio, output incl. thinking), cost, latency and endpoint go to `server/usage.json`.
- **Hard budget**: `USAGE_BUDGET_USD` (default $1). Once reached, Blyrk stops calling models and falls back to keyword rules.
- **Endpoint health**: per-endpoint error rate and latency; three consecutive failures pause that endpoint for 60 s (circuit breaker) and the next provider takes over.
- **Model guardrail**: only Claude Haiku/Sonnet and priced Gemini Flash-Lite models are allowed (`assertModelAllowed`).

```bash
npm run usage            # tokens + cost per model, endpoint health
npm run usage:google 24  # Google's own Vertex AI numbers (Cloud Monitoring) vs. Blyrk's meter
npm run selftest <wav>   # one tiny call per provider + transcription
curl localhost:8790/api/usage
```

A full 80-second replay session with live Claude analysis costs about **$0.002**.

## Setup

Requires Node.js 20+ (developed on Node 22).

```bash
# Even Hub tooling (global)
npm install -g @evenrealities/evenhub-cli @evenrealities/evenhub-simulator

# Backend
cd server
cp .env.example .env      # fill in the keys you have; everything is optional in demo mode
npm install
npm run dev               # http://localhost:8790

# Glasses app (second terminal)
cd app
npm install
npm run dev               # http://localhost:5173 (proxies /api to the server)

# Simulator (third terminal)
cd app
npm run simulate
```

Click the green canvas to tap, double-click to double-tap, hold for long press.

**On real G2 glasses:** `npx evenhub qr --url http://<your-LAN-ip>:5173` and scan it with the Even Realities App.

## Project layout

| Path | What |
|---|---|
| `app/` | Glasses app: Vite + TypeScript + Even Hub SDK |
| `server/` | Node backend: session engine, Claude, speech-to-text, Binance, Telegram, Notion |

## Pre-existing work

Per the hackathon rules: everything in this repo was built during the hackathon (from Nov 23, 2026) unless listed here.

- `app/` was scaffolded from Even Realities' official [`evenhub-templates/minimal`](https://github.com/even-realities/evenhub-templates) starter (Vite + TypeScript + SDK wiring).

## Demo

_Demo video link TBD (up to 3 min)._
