<p align="center"><img src="brand/blyrk-icon-192.png" alt="Blyrk icon" width="96" /></p>
<p align="center"><img src="brand/blyrk-logo-dark.png" alt="Blyrk" width="720" /></p>

# Blyrk

**Limit orders fire on price. Blyrk fires on words.**

**Live captions that can trade.** Blyrk listens to market-moving events (a Fed press conference, a CPI print, an earnings call, a voice note in your trading group) and puts the words on your **Even Realities G2** glasses. When something is said that moves your position, Blyrk shows the exact quote, the impact on *your* P&L and one action. One tap executes it on Binance (testnet), posts the trade card to Telegram, and the whole session lands in Notion.

Built for the [Heads Up: Even Realities Hackathon](https://dorahacks.io/hackathon/even-realities/detail) (TVM Ventures × Daos Hub, Nov 23–29, 2026).

**Track:** Exchanges & Stocks (Binance) · also eligible for *Best Telegram integration*

> Built during the hackathon (Nov 23–29, 2026). Runs fully in the Even Hub simulator with **zero keys** (replay scenarios, paper fills, keyword rules); add keys for Claude, Gemini, Binance testnet, Telegram and Notion to light everything up.

## The problem

Markets move in seconds on *words*: "not appropriate to cut", "guidance raised", "we see no recession". Traders watch the stream, a chart and an order ticket at the same time. By the time they've read the headline on X and switched to the exchange app, the move is gone. Afterwards nobody remembers why they traded.

Smart glasses already do live captions (Meta Ray-Ban Display). Nobody has connected captions to *your positions* and *your exchange*.

## What makes Blyrk different

- **Word triggers ("say-if orders").** *Limit orders fire on price. Blyrk fires on words.* Arm "If they say the labor market is weakening, sell a quarter" by voice, or keep your rules in a Notion playbook. Claude matches **meaning**, not keywords: "a December cut is not a foregone conclusion" fires "if the chair rules out a December cut". The order auto-executes after a 3-second, swipe-to-cancel countdown.
- **Position-aware signal cards.** The exact quote, a headline, and the live move since the quote in dollars on *your* position.
- **Hawk–Dove meter.** A tone needle in the lens header that moves with every statement.
- **Reflex Guard.** Pre-trade checks (size, pace, stale-quote drift, session loss limit) that block impulsive taps.
- **Blyrk Alpha.** The recap scores your session against simply holding, and against following every signal.
- **Telegram both ways, Notion both ways.** Trade cards out, voice notes in; playbook in, session journal out.
- **Metered, multi-model AI.** Claude Haiku → Gemini (Vertex AI, AI Studio) → rules, with per-call cost, a hard budget and endpoint health checks. A full session costs about $0.002.

Full feature list and the 3-minute demo script: [docs/DEMO.md](docs/DEMO.md).

## Try it in 60 seconds (no glasses, no keys)

1. Start the server, the app and the simulator (see **Setup** below).
2. The lens shows the **Blyrk logo**, then a 5-card intro to the capabilities.
3. Pick **▶ Guided tour** in the scenario list. The event plays in real time with its own voices (on the Broadcast page `http://localhost:8790/broadcast/` and the phone companion) and the lens coaches you: `TIP > Claude flagged it · tap = act · swipe = skip`.

### Scenarios (real time; crypto on live Binance prices, stocks on a paper broker)

| Scenario | Event | Asset | Built-in word trigger |
|---|---|---|---|
| Q4 earnings call | A chipmaker beats on revenue, then cuts guidance; free cash flow turns negative | NWSC (fictional stock, paper broker) | If they cut guidance, sell 50% |
| Repo rate decision | A central bank cuts the repo rate 25 bp and turns accommodative | KSTRL (fictional housing lender, ₹, paper broker) | If the governor signals more cuts ahead, buy 25% |
| FOMC presser | Central bank press conference, live Q&A | BTC | If the chair rules out a December rate cut, sell 50% |
| CPI print | Inflation release read live on a markets desk | BTC | If core inflation comes in hotter than expected, sell 50% |
| Core devs call | Protocol developers discuss an upgrade | ETH | If the upgrade is delayed, sell 50% |
| Desk voice notes | Your trading desk's Telegram voice notes | SOL | If someone mentions a token unlock, sell 25% |
| Live microphone | Whatever you are listening to | any | your Notion playbook + whatever you arm by voice |

All scenario lines, companies and officials are fictional and written for Blyrk; each is voiced (two speakers, Gemini TTS) and aligned so captions fire with the audio.

### Everything stays in sync

| Surface | What it does |
|---|---|
| **G2 glasses** | Captions, signal cards, word triggers, one-tap orders, voice commands |
| **Even Realities app (phone)** | Companion: live transcript, event audio (the G2 has no speaker), link to the console |
| **Blyrk Console** (`/console`, any browser, phone or desktop) | Live session, lens mirror, tone, P&L, arm/disarm word triggers, activity, session history; can start a scenario that the glasses pick up |
| **Telegram** (`@Blyrk_bot`) | Alerts when listening starts, triggers arm, Reflex Guard blocks; trade cards with the quote that caused them; session recap |
| **Notion** | Playbook page (word triggers in, as plain sentences) and a journal page per session (recap, alpha, triggers, signals, trades with Binance order ids, notes, audit trail, transcript) |
| **Analytics** (Console → Analytics) | Price tape with every signal and fill, hawk/dove tone line, and per call: latency, the move 10 s and 30 s later, right or wrong, the edge acting on it earned; hit rate, vs. holding, if-followed-all (`GET /api/analytics`) |
| **Audit trail** | Append-only, SHA-256 hash-chained log of every decision and who acted (wearer, rule, ai, guard, system); `GET /api/audit`, `/api/audit/verify` |

### Measured, not guessed

`npm run eval` (server) runs a labeled set through the live model chain:

| | Result |
|---|---|
| Market-moving line detection (24 lines) | **22 / 24** |
| Word-trigger paraphrase matching (10 cases, incl. 4 must-not-fire) | **10 / 10** |
| Latency, quote → verdict (Claude Haiku) | median **1.4 s**, p90 2.0 s |
| AI cost of a full session | **~$0.002** |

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
| **Trigger fired** | IF *your condition* · HEARD *the quote* · AUTO SELL in 3s | swipe = cancel · tap = now |
| **Done** | Fill price, "posted to Telegram" | tap = undo (5 s) |
| **Recap** | Signals, trades, P&L · saved to Notion | double-tap = exit |

### Ticker lens: analyze a US stock, then trade it by voice

Say **"Analyze Nvidia"** and the lens shows real market data (Yahoo Finance public chart API): price and change, an intraday chart with VWAP (drawn as an image on the lens), RSI, trend (20 vs 50 bars), the day's range, support and resistance, volume vs. average, realized volatility, and a one-line read from Claude that describes the numbers and never recommends a trade.

Then speak the order, on any instrument:

| Say | Lens shows before you confirm | Reflex Guard |
|---|---|---|
| "Buy two Nvidia puts, one forty five strike, expiring next Friday" | `BUY 2 NVDA 145P 12/04` · premium from Black-Scholes on live realized vol · cost and **max loss** | size, pace, defined risk, drift |
| "Short one micro Nasdaq future" | `SHORT 1 MNQ Dec` · live front-month price · $ per point · notional | micro contracts only (max 2), pace, stop, drift |
| "Short 20 shares of Tesla" | price, notional, "risk: unlimited, stop advised" | size, pace, drift |

One press of the R1 ring confirms; the paper broker fills at a fresh price, posts a Telegram card and writes the audit trail. Naked short options are blocked.

### The R1 ring

Every lens input works from the **Even Realities R1** ring as well as the glasses' touch pads: **press** to act, **swipe** to skip a signal or cancel a trigger countdown, **hold** to talk (orders, notes, new word triggers), **double press** to end the session and save the journal.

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
| `server/` | Node backend: session engine, scenarios, Claude, Gemini speech-to-text, Binance, Telegram, Notion, usage meter |
| `server/public/broadcast/` | The "TV" view of an event, with its voiced audio and a mirror of what reached the lens |
| `brand/` | Logo (SVG + PNG), G2 splash (288×144 grey), 24×24 store icon |
| `video/` | Reproducible demo film: `capture.ts` records a real simulator session, `stage/` renders every frame, `render.ts` mixes narration and sound |

## Pre-existing work

Per the hackathon rules: everything in this repo was built during the hackathon (from Nov 23, 2026) unless listed here.

- `app/` was scaffolded from Even Realities' official [`evenhub-templates/minimal`](https://github.com/even-realities/evenhub-templates) starter (Vite + TypeScript + SDK wiring).

## Demo

_Demo video link TBD (up to 3 min)._
