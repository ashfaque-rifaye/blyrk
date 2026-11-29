<p align="center"><img src="brand/blyrk-icon-192.png" alt="Blyrk icon" width="96" /></p>
<p align="center"><img src="brand/blyrk-logo-dark.png" alt="Blyrk" width="640" /></p>

<h3 align="center">Limit orders fire on price. Blyrk fires on words.</h3>

<p align="center">
Live captions that can trade, on <b>Even Realities G2</b> smart glasses and the <b>R1</b> ring.<br/>
Built for the <a href="https://dorahacks.io/hackathon/even-realities/detail">Heads Up: Even Realities Hackathon</a> · Track: <b>Exchanges &amp; Stocks</b> · also eligible for <i>Best Telegram integration</i>
</p>

<p align="center">
<img alt="Even Realities G2" src="https://img.shields.io/badge/Even%20Realities-G2%20%2B%20R1-3dff7a?labelColor=0b1a10" />
<img alt="Even Hub SDK" src="https://img.shields.io/badge/Even%20Hub%20SDK-0.0.16-3dff7a?labelColor=0b1a10" />
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-Node%20%2B%20Vite-3dff7a?labelColor=0b1a10" />
<img alt="Claude Haiku" src="https://img.shields.io/badge/Claude-Haiku%205.5-3dff7a?labelColor=0b1a10" />
<img alt="Gemini" src="https://img.shields.io/badge/Gemini-Vertex%20AI-3dff7a?labelColor=0b1a10" />
<img alt="Binance" src="https://img.shields.io/badge/Binance-Spot%20Testnet-3dff7a?labelColor=0b1a10" />
</p>

<p align="center"><a href="docs/media/blyrk-demo-720p.mp4"><img src="docs/img/hero.jpg" alt="Watch the Blyrk demo (2:59)" width="820" /></a><br/><sub>▶ <a href="docs/media/blyrk-demo-720p.mp4">Watch the 2:59 demo</a> (720p, in this repo) · recorded from the Even Hub simulator and real sessions</sub></p>

---

**Blyrk** captions the market event you are listening to, right on the lens. When someone says something that moves your position, it shows **the exact quote, the move since it was said, and one action**. It can pull up a live read on any US stock, and take a voice order on **stocks, shorts, options and futures**. Everything syncs to your phone, a web console, Telegram and Notion, with a tamper-evident audit trail.

**What it does that Even AI can't do on its own:** Even AI answers when you ask. Blyrk listens when you can't: it follows the live call, matches what is said to *your* positions and *your* rules, and places the order (testnet or paper) with Reflex Guard in between.

> Runs fully in the Even Hub simulator with **zero keys** (replays, paper fills, keyword rules). Add keys for Claude, Gemini, Binance Spot Testnet, Telegram and Notion to light up each integration. [Run it in 60 seconds ↓](#run-it-in-60-seconds)

## Contents

[The problem](#the-problem) · [What it does](#what-it-does) · [Results](#results) · [How it works](#how-it-works) · [On the glasses](#on-the-glasses) · [Scenarios](#scenarios) · [Safety](#safety) · [AI, cost and monitoring](#ai-cost-and-monitoring) · [Run it](#run-it-in-60-seconds) · [Connect your accounts](#connect-your-accounts) · [Configuration](#configuration) · [API](#api) · [Project layout](#project-layout) · [The demo film](#the-demo-film) · [Hackathon notes](#hackathon-notes)

## The problem

Markets move on **words**. One earnings call is about nine thousand words; one sentence in it, "we are lowering guidance", reprices the stock in seconds. People who hold positions have day jobs: by the time they unlock a phone, find the headline, open the broker and size the order, the move is priced in. Afterwards, nobody remembers why they traded.

Glasses are the only screen already in front of your eyes when the words are spoken. Smart glasses can caption speech; nobody had connected those captions to *your* positions and *your* broker.

## What it does

### 1. Word triggers: orders that fire on what is said

<img src="docs/img/pov-trigger.jpg" alt="Inside the G2: a word trigger fires during an earnings call" width="100%" />

Arm a rule by voice, *"if they mention negative cash flow or drawing on credit, sell another quarter"*, or keep rules as plain sentences in a **Notion playbook**. Claude matches **meaning, not keywords**: "we are lowering first quarter revenue guidance" fires "if they cut guidance". The lens shows the rule, the quote, the move since the words and your P&L, then auto-executes after a **3-second, swipe-to-cancel** countdown.

### 2. Ticker lens: analyze a US stock, then trade it by voice

<img src="docs/img/pov-analysis.jpg" alt="Inside the G2: NVDA analysis with an intraday chart" width="100%" />

Say **"Analyze Nvidia"**. The lens shows real market data: price and change, an **intraday chart with VWAP** (drawn as an image on the 576×288 display), RSI, trend, support and resistance, volume vs. average, live volatility, and a one-line read that describes the numbers and never recommends a trade.

<img src="docs/img/pov-order.jpg" alt="Inside the G2: a voice order for NVDA puts with cost and max loss" width="100%" />

Then speak the order on any instrument. It is priced from live data, and you see the cost and **max loss** before you confirm with one press of the ring:

| Say | Lens shows before you confirm | Reflex Guard |
|---|---|---|
| "Buy two Nvidia puts, one forty five strike, expiring next Friday" | `BUY 2 NVDA 145P 12/04` · Black-Scholes premium on live realized volatility · cost and max loss | size, pace, defined risk, drift |
| "Short one micro Nasdaq future" | `SHORT 1 MNQ Dec` · live front-month price · $ per point · notional | micro contracts only (max 2), pace, stop, drift |
| "Short 20 shares of Tesla" | price, notional, "risk: unlimited, stop advised" | size, pace, drift |

Naked short options are blocked. Fills go to Blyrk's paper broker at a fresh price, with an order id, a Telegram card and an audit entry.

### 3. The R1 ring is the remote

Every action works from the **Even Realities R1** ring as well as the glasses' touch pads: **press** to act, **swipe** to skip a signal or cancel a trigger, **hold** to talk (orders, notes, new triggers), **double press** to end the session and save the journal.

### 4. In sync everywhere

<img src="docs/img/sync.jpg" alt="Phone, web console, lens, Telegram, Notion and the audit trail in sync" width="100%" />

| Surface | What it does |
|---|---|
| **G2 glasses** | Captions, signal and trigger cards, the ticker lens, voice orders, fills |
| **Even Realities app (phone)** | The Blyrk page: live transcript, signals, triggers and fills, event audio (the G2 has no speaker), link to the console |
| **Blyrk Console** (`/console`, desktop or phone) | Live session, lens mirror, hawk/dove tone, P&L, arm and disarm word triggers, analytics, activity, session history |
| **Telegram** (your bot) | Alerts when listening starts, triggers arm, Reflex Guard blocks; trade cards with the quote that caused them; the recap. Voice notes sent to the bot are transcribed into the session. |
| **Notion** | Playbook in (word triggers as plain sentences) and a journal page per session out: recap, alpha, triggers, signals, trades with order ids, notes, audit trail, transcript |
| **Audit trail** | Append-only, SHA-256 hash-chained log of every decision and who acted: `wearer`, `rule`, `ai`, `guard` or `system` |

<img src="docs/img/phone.jpg" alt="The Blyrk page in the Even Realities phone app, and the console's audit trail" width="100%" />

### 5. Session analytics: measured, not guessed

<img src="docs/img/console-analytics.jpg" alt="Console analytics: price tape, signals, latency, +10 s / +30 s move, edge" width="100%" />

Every call Blyrk made: its latency, the move 10 s and 30 s later, right or wrong, and the edge acting on it earned. Plus hit rate, the result vs. simply holding, and what following every signal would have made.

### All lens screens (real captures from the Even Hub simulator)

<img src="docs/img/lens-screens.png" alt="Lens screens: word trigger armed, trigger fired, filled, NVDA analysis, voice order, paper broker fill" width="100%" />

## Results

From the sessions recorded for the demo (real captures, not mock-ups):

| Session | What happened | Result |
|---|---|---|
| **Q4 earnings call** (stock, paper broker) | Two word triggers sold 30 and 8 shares into the guidance cut and the cash-flow warning. No taps. | **+$73.50 vs. holding** on 60 shares |
| **Repo rate decision** (₹, paper broker) | The trigger Maya spoke bought 100 shares seconds after the cut | **+₹4,972 vs. holding** |
| **Fed press conference** (BTC, Binance Spot Testnet) | A playbook trigger, a tap and a voice trigger | Orders **#18664399, #18664459, #18664523** |
| **Ticker lens** (real NVDA data, close 11/27) | Analysis, then two orders by voice | BUY 2 NVDA 145P 12/04 @ $5.71 (max loss $1,142); SHORT 1 MNQ Dec @ 26,765 |

`npm run eval` (server) runs a labeled set through the live model chain:

| | Result |
|---|---|
| Market-moving line detection (24 lines) | **22 / 24** |
| Word-trigger paraphrase matching (10 cases, incl. 4 must-not-fire) | **10 / 10** |
| Latency, quote → verdict (Claude Haiku) | median **1.4 s**, p90 2.0 s |
| AI cost of a full session | **≈ $0.002** |

## How it works

<img src="docs/img/architecture.jpg" alt="How Blyrk works: glasses, plugin, understand, decide, act and sync" width="100%" />

```
 G2 mic · Telegram voice notes · event replay              "Analyze Nvidia" / voice orders
            │ 16 kHz PCM, OGG                                          │
            ▼                                                          ▼
   Blyrk server ── Gemini (Vertex AI): speech → text      market data (Yahoo Finance chart API)
            │                                                          │
            ├─ Claude Haiku: market-moving? which way? which trigger?  ├─ technicals + one-line read
            ├─ rules engine: your position + signal → one sized action ├─ Black-Scholes on live vol
            ├─ Reflex Guard: size · pace · drift · risk · loss         ┘
            │
            ├─ Binance Spot Testnet (crypto) · paper broker (stocks, options, futures)
            ├─ SSE → G2 lens · phone · console      ├─ Telegram: cards out, voice notes in
            └─ Notion: playbook in, journal out     └─ audit: SHA-256 hash chain
```

1. **Listen.** The G2 microphone (or a replay, or your desk's Telegram voice notes) becomes live captions on the lens.
2. **Understand.** Claude Haiku reads every line in context and returns structured JSON: direction, strength, a headline, the verbatim quote, and the id of any trigger it satisfies.
3. **Decide in code.** A deterministic rules engine sizes every order; the model only labels words. Reflex Guard checks every order before it is sent.
4. **Act.** Crypto goes to Binance Spot Testnet (signed market orders, real order ids). Stocks, shorts, options and futures go to the paper broker, priced from live data.
5. **Sync.** Every event is pushed over Server-Sent Events to the glasses, the phone page and the console; trades go to Telegram; the session goes to Notion; every decision goes to the audit chain.

## On the glasses

576×288, monochrome green. Text containers update in place (no flicker); the ticker chart is an image (two 280 px image containers, the SDK's limit is 288×144).

| Screen | What you see | Input (touch pad or R1) |
|---|---|---|
| **Event picker** | Scenarios, live microphone, guided tour | press = start · hold = voice |
| **Live** | Rolling captions, event clock, hawk/dove needle, live price, armed triggers | hold = voice · double press = end |
| **Signal** | `▼ RISK OFF ■■□` · the exact quote · move since quote · *your* P&L · one action | press = execute · swipe = skip |
| **Trigger fired** | IF *your condition* · HEARD *the quote* · AUTO SELL in 3 s | swipe = cancel · press = now |
| **Ticker analysis** | Intraday chart + VWAP, RSI, trend, levels, volume, IV, one-line read | hold = speak an order · swipe = back |
| **Voice order** | What you said · the order · price, cost, max loss · Guard checks | press = confirm · swipe = cancel |
| **Filled** | Fill price, order id, Reflex Guard checks, "posted to Telegram" | press = undo (5 s, session orders) |
| **Recap** | Signals, trades, triggers fired, P&L vs. holding, saved to Notion | press = new session · double press = exit |

**Voice (hold to talk):** "sell half", "flatten", "note: the chair sounded unsure", "if they say X, sell a quarter", "analyze Nvidia", "buy two Nvidia puts, one forty five strike, next Friday", "short one micro Nasdaq future". Gemini transcribes; Claude parses the intent; you confirm with a press.

## Scenarios

Real-time replays with their own voices; captions fire in sync with the audio. Crypto uses live Binance prices; stocks use the paper broker.

| Scenario | Event | Asset | Built-in word trigger |
|---|---|---|---|
| Q4 earnings call | Northwind Semiconductor beats on revenue, then cuts guidance; free cash flow turns negative | NWSC (paper) | If they cut guidance, sell 50% |
| Repo rate decision | A central bank cuts the repo rate 25 bp and turns accommodative | KSTRL, ₹ (paper) | If the governor signals more cuts ahead, buy 25% |
| FOMC presser | Central bank press conference, live Q&A | BTC | If the chair rules out a December rate cut, sell 50% |
| CPI print | Inflation release read live on a markets desk | BTC | If core inflation comes in hotter than expected, sell 50% |
| Core devs call | Protocol developers discuss an upgrade | ETH | If the upgrade is delayed, sell 50% |
| Desk voice notes | Your trading desk's Telegram voice notes | SOL | If someone mentions a token unlock, sell 25% |
| Live microphone | Whatever you are listening to | any | your Notion playbook + whatever you arm by voice |

All scenario speakers, companies and officials are fictional and written for Blyrk. NVDA and Nasdaq futures data in the ticker lens is real.

## Safety

- **Testnet and paper only.** No user funds are held. API keys live only on the server, never in the glasses app.
- **The model labels, code decides.** Claude labels what was *said*; a deterministic rules engine sizes every order. Market reads describe numbers and never recommend trades. Not financial advice.
- **Nothing executes on its own** except a rule the wearer armed, and that has a 3-second cancel window.
- **Reflex Guard** on every order: max size, trades per minute, stale-quote drift, session loss limit, defined risk for options, micro-only futures; naked short options are blocked.
- **Undo** within 5 seconds for session orders, and every action is in the hash-chained audit trail (`GET /api/audit/verify`).

## AI, cost and monitoring

| Job | Default model | Fallbacks |
|---|---|---|
| Market-moving detection, trigger matching, voice-command parsing, ticker read, recap | Claude Haiku 5.5 (structured output) | Gemini 2.5 Flash-Lite (Vertex AI) → Gemini 3.5 Flash-Lite (AI Studio) → keyword rules |
| Speech-to-text (G2 mic, Telegram voice notes) | Gemini 2.5 Flash-Lite (Vertex AI) | Gemini 3.5 Flash-Lite (AI Studio) → any OpenAI-compatible endpoint |

- **Every call is metered**: tokens (text, audio, output incl. thinking), cost, latency and endpoint go to `server/usage.json`.
- **Hard budget**: `USAGE_BUDGET_USD` (default $1). Once reached, Blyrk stops calling models and falls back to keyword rules.
- **Endpoint health**: per-endpoint error rate and latency; three consecutive failures pause an endpoint for 60 s (circuit breaker) and the next provider takes over.
- **Model guardrail**: only Claude Haiku / Sonnet and priced Gemini models are allowed (`assertModelAllowed`).

```bash
npm run usage            # tokens + cost per model, endpoint health
npm run usage:google 24  # Google's own Vertex AI numbers (Cloud Monitoring) vs. Blyrk's meter
npm run check-keys       # which integrations are configured and reachable
npm run selftest <wav>   # one tiny call per provider + a transcription
npm run eval             # the labeled accuracy / latency set above
```

## Run it in 60 seconds

Requires Node.js 20+ (developed on Node 22).

```bash
# Even Hub tooling (global)
npm install -g @evenrealities/evenhub-cli @evenrealities/evenhub-simulator

# 1. Backend
cd server
cp .env.example .env      # every key is optional: missing services fall back to demo / paper mode
npm install
npm run dev               # http://localhost:8790

# 2. Glasses app (second terminal)
cd app
npm install
npm run dev               # http://localhost:5173 (proxies /api to the server)

# 3. Simulator (third terminal)
cd app
npm run simulate
```

Then in the simulator: the Blyrk logo, a short intro, and the event picker. Pick **▶ Guided tour** and the lens coaches you through the first signal, trigger and fill. Click the canvas to press, double-click to double press, hold for long press (voice).

- **Connect your accounts:** http://localhost:8790/connect/ ([step by step ↓](#connect-your-accounts))
- **Console:** http://localhost:8790/console/ (desktop or phone)
- **Broadcast / TV view with the event audio:** http://localhost:8790/broadcast/
- **Real G2 glasses:** `npx evenhub qr --url http://<your-LAN-ip>:5173` and scan it with the Even Realities app.
- **Package:** `cd app && npm run pack` builds an `.ehpk`. Set `VITE_API_BASE` to a reachable server first, since the glasses' WebView can't reach `localhost` on your laptop.

## Connect your accounts

Open **http://localhost:8790/connect/** (or *Connect accounts* in the console). Four steps, each checked live against the real service:

<img src="docs/img/connect.jpg" alt="The Blyrk Connect page: G2 installed, Binance Spot Testnet, Telegram and Notion connected" width="100%" />

| Step | What you do | How Blyrk checks it |
|---|---|---|
| **1. Put Blyrk on your G2** | Scan the QR code with the **Even Realities app** (same as `npx evenhub qr --url http://<LAN-ip>:5173`), or install the `.ehpk` | The plugin says hello once it has drawn its first page on the glasses; the step turns green |
| **2. Binance Spot Testnet** | Create an API key at [testnet.binance.vision](https://testnet.binance.vision), paste key and secret | A signed, read-only account call: shows *can trade* and your testnet balances. No order is placed |
| **3. Telegram** | Paste a bot token from @BotFather, press **Link my chat**, scan the QR or open the bot and tap **Start** | The server sees `/start <code>` from your chat, saves the chat id and sends a welcome. **Send test alert** delivers a real message |
| **4. Notion** | Create an internal integration, share your journal page with it, paste the token and the page link | Reads the page title, and counts the rules on your playbook page that will arm as word triggers |

Keys are saved on your own server (`server/.env`) and never sent back to the browser; the page only shows masked hints like `••••jf3s`. Every key is optional: skip a step and that part runs in demo or paper mode.

## Configuration

`server/.env` (copy from [`server/.env.example`](server/.env.example)):

| Variables | Lights up |
|---|---|
| `ANTHROPIC_API_KEY`, `CLAUDE_MODEL` | Claude analysis, triggers, voice commands, ticker read, recap |
| `GEMINI_API_KEY` and/or `VERTEX_PROJECT`, `VERTEX_LOCATION` | Gemini speech-to-text and fallback analysis (Vertex uses gcloud Application Default Credentials) |
| `BINANCE_API_KEY`, `BINANCE_API_SECRET` | Signed orders on Binance Spot Testnet ([testnet.binance.vision](https://testnet.binance.vision)) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Alerts, trade cards and voice notes in |
| `NOTION_TOKEN`, `NOTION_PARENT_PAGE_ID`, `NOTION_PLAYBOOK_PAGE_ID` | Session journals out, playbook triggers in |
| `GUARD_*`, `TRIGGER_AUTO_SECONDS` | Reflex Guard limits and the trigger countdown |
| `USAGE_BUDGET_USD`, `LLM_ORDER`, `STT_ORDER` | AI budget and provider order |

The ticker lens needs no key (public market data).

## API

The server is the single source of truth; every client listens to `GET /api/stream` (Server-Sent Events).

| Method | Path | What |
|---|---|---|
| GET | `/api/stream` | Live events: snapshot, caption, signal, analysis, command, trade, guard, recap, audit |
| GET | `/api/state` · `/api/health` · `/api/usage` | Session snapshot · integrations · AI usage and cost |
| POST | `/api/session/start` · `/api/session/end` · `/api/scenario` | Start a replay or the microphone · end and journal · select a scenario |
| POST | `/api/audio` | G2 microphone PCM (listen, command or note) |
| POST | `/api/command/text` · `/api/caption/text` | Same as speaking a command · inject a caption line |
| POST | `/api/signal/:id/execute` · `/api/signal/:id/skip` | Act on or skip a signal (`?auto=1` for a fired trigger) |
| POST | `/api/order` · `/api/trade/:id/undo` | Place an order (session asset or an instrument) · undo |
| GET / POST / DELETE | `/api/triggers` | List, arm, disarm word triggers |
| GET | `/api/analytics` · `/api/audit` · `/api/audit/verify` | Session analytics · audit entries · verify the hash chain |
| GET | `/api/connect/status` · `/api/connect/install-qr` | Setup status (masked) · QR code to install the plugin on the G2 |
| POST | `/api/connect/binance` · `/api/connect/telegram/link` · `/api/connect/telegram/test` · `/api/connect/notion` | Save (optional) and test each account live |
| POST | `/api/connect/hello` | The glasses app checking in (setup step 1) |

## Project layout

| Path | What |
|---|---|
| [`app/`](app/) | Glasses app: Vite + TypeScript + Even Hub SDK. `main.ts` (layouts, input, state), `screens.ts` (every lens screen), `companion.ts` (the phone page) |
| [`server/src/`](server/src/) | `session.ts` (session engine, Reflex Guard, orders, analytics), `analyst.ts` (Claude prompts and schemas), `markets.ts` (market data, technicals, option pricing), `scenarios.ts`, `llm.ts` / `stt.ts` / `usage.ts` (models, metering), `binance.ts`, `telegram.ts`, `notion.ts`, `connect.ts` (account setup and live checks), `audit.ts`, `triggers.ts` |
| [`server/public/`](server/public/) | Blyrk Console, the Connect page (`connect/`), the broadcast page, voiced scenario audio |
| [`brand/`](brand/) | Logo, app icon, G2 splash (288×144), YouTube thumbnail |
| [`video/`](video/) | The reproducible demo film (see below) |
| [`docs/`](docs/) | [Submission text](docs/SUBMISSION.md), [demo runbook](docs/DEMO.md), README images, the demo film |

## The demo film

The [2:59 film](docs/media/blyrk-demo-720p.mp4) is built from real sessions, not mock-ups:

1. `video/capture.ts <scenario>` drives a fresh Even Hub simulator through a real session (voice-armed trigger, picker, taps) and records the lens at 8 fps, every server event, and the console, phone and analytics pages.
   `video/capture-connect.ts` records the setup walkthrough: the Connect page while a fresh simulator launches the plugin and each account is tested live.
2. `video/stage4/` composites each frame: the real lens captures over first-person scenes, pill labels pinned to the lens rows, kinetic titles, the architecture.
3. `video/render4.ts [--4k]` renders it deterministically with headless Chrome and mixes the voice-over (Gemini TTS, verified word by word against the script), the event audio and the score (Lyria).
4. For 4K, the photo stills and screenshots are AI-upscaled locally with **Real-ESRGAN** on the GPU and the stage renders at 2× pixel density (3840×2160).

Maya, the scenes, the voices and the music are AI-generated.

## Hackathon notes

- **Built during the hackathon** (Nov 23 to 29, 2026). Pre-existing work: `app/` was scaffolded from Even Realities' official [`evenhub-templates/minimal`](https://github.com/even-realities/evenhub-templates) starter (Vite + TypeScript + SDK wiring).
- **Feature requests for the API teams** (background notifications for plugins, larger image containers, word timestamps and VAD on the mic stream, a Binance testnet replay clock, Telegram bot message history): see [docs/SUBMISSION.md](docs/SUBMISSION.md#feature-requests-for-the-api-teams).
- **Not financial advice.** Testnet and paper trading only.
