# Blyrk demo runbook

## What Blyrk is, in one line

**Limit orders fire on price. Blyrk fires on words.** Live captions of market-moving events on Even G2, with orders you can arm on what will be *said*.

## Feature list

| # | Feature | What the wearer sees / does | Under the hood |
|---|---|---|---|
| 1 | **Live captions** | The event (Fed presser, CPI, earnings call) as rolling captions on the lens | G2 mic → 16 kHz PCM → Gemini speech-to-text (Vertex AI) |
| 2 | **Market-moving detection** | `▼ HAWKISH ■■□` card with the exact quote, a headline, and the live move since the quote | Claude Haiku reads every line in context; keyword rules if offline |
| 3 | **Position-aware impact** | "BTC ▼0.62% since quote · your long −$18.40" updating live | Price from Binance; impact computed on *your* position |
| 4 | **One-tap action** | `> Hedge 50%: SELL 0.025 BTC` → tap → filled | Deterministic rules engine sizes it; Binance Spot Testnet order |
| 5 | **Word triggers ("say-if orders")** | Arm "If they say the labor market is weakening, sell a quarter" by voice. When it's said: `■ TRIGGER FIRED · AUTO SELL in 3s · swipe cancel` | Claude matches meaning, not keywords ("not a foregone conclusion" ⇒ "rules out a December cut") |
| 6 | **Notion playbook** | Your trading rules live in a Notion page; they arm themselves at session start | Notion API reads `If …, sell 50%` lines |
| 7 | **Hawk–Dove meter** | `H ───●──── D` needle in the header moves with every signal | Strength-weighted tone score |
| 8 | **Reflex Guard** | `GUARD ■ price moved 0.9% since quote` blocks a bad tap; fills show `■ size ■ pace ■ drift ■ loss` | Max size, trades/min, stale-quote drift, session loss limit |
| 9 | **5-second undo** | `tap undo · 4s` after every fill | Reverse market order |
| 10 | **Voice orders & notes** | Hold: "sell half", "flatten", "note: chair sounded unsure" → confirm with a tap | Gemini STT → Claude intent parsing |
| 11 | **Telegram both ways** | Trade cards post to your channel; voice notes sent to the bot become captions and can fire triggers | Telegram Bot API (send + long-poll, OGG voice → STT) |
| 12 | **Blyrk Alpha recap** | "P&L +$19 · vs hold +$8.20 · if every signal followed +$11" | Compares your trades with holding and with following every signal |
| 13 | **Notion session page** | Recap, alpha, triggers, signals with quotes, trades with order ids, notes, full transcript | Notion API |
| 14 | **Cost & endpoint monitor** | AI cost shown live on the broadcast page; hard budget cap | Per-call token ledger, circuit breakers, Cloud Monitoring cross-check |
| 15 | **Ticker lens** | "Analyze Nvidia": intraday chart with VWAP, RSI, trend, levels, volume, IV and a one-line read | Yahoo Finance chart API; chart drawn as two image containers; Claude describes the numbers |
| 16 | **Options, shorts, futures by voice** | "Buy two Nvidia puts, one forty five strike, next Friday" → cost and max loss → press to confirm | Black-Scholes on live realized vol; live MNQ front month; Reflex Guard for derivatives; paper broker |
| 17 | **Session analytics** | Console → Analytics: price tape, every call's latency, +10 s / +30 s move, right or wrong, edge | `GET /api/analytics` |
| 18 | **R1 ring** | Press to act, swipe to cancel, hold to talk, double press to end | Same SDK input events as the touch pads |
| 19 | **Phone page in the Even app** | Live transcript, signals, triggers and fills; event audio | The plugin's WebView page (`app/src/companion.ts`) |

## Run it

```bash
# terminal 1
cd server && npm run dev
# terminal 2
cd app && npm run dev
# terminal 3
evenhub-simulator http://localhost:5173 --automation-port 9898
# browser
open http://localhost:8790/broadcast/     # the "TV" + what reached the glasses
# terminal 4: drive the demo on cue (optional MP4 of the lens)
cd server && npm run demo -- --record out/demo.mp4
```

`--live-voice` makes the director pause so you can hold the simulator's input and speak the voice steps yourself (the simulator uses your PC microphone).

## Recording layout

Screen-record a 1920×1080 desktop with:

- **left 2/3**: the Broadcast page (`/broadcast/`), click *Enable event audio* so the event is read aloud
- **right 1/3**: the Even Hub simulator window (the actual glasses display)
- optional picture-in-picture: Telegram (phone or desktop) and the Notion page at the end

## The submitted film (v4, 2:59)

Built from real captures by `video/render4.ts` (see [video/README.md](../video/README.md)).

| Time | Chapter | What it shows |
|---|---|---|
| 0:00 | Words move markets | Kinetic intro over real TradingView / Yahoo Finance / CNN pages; one Fed sentence; "priced in"; the logo |
| 0:13 | What Blyrk is | Even AI answers when you ask; Blyrk listens when you can't and acts on your rules. Live captions, the quote, the move, one action |
| 0:26 | Maya + the R1 ring | A product designer, 60 shares of Northwind Semiconductor; press, swipe, hold |
| 0:40 | Setup, step by step | The real Connect page, recorded live: the plugin launches on the simulator, Binance Spot Testnet, Telegram and Notion are each tested |
| 0:53 | Q4 earnings call | Voice-armed trigger; CFO cuts guidance; trigger fires, sells 30; cash-flow line fires her voice rule; +$73.50 vs. holding; analytics |
| 1:44 | Ticker lens | "Analyze Nvidia" on real data; two NVDA puts by voice with max loss; short one micro Nasdaq future |
| 2:20 | Binance | Real Binance Spot Testnet orders from the Fed presser |
| 2:25 | In sync + how it works | Phone, console, Telegram, Notion, audit trail together; the architecture lanes and measured bars |
| 2:47 | Blyrk | The numbers and the tagline |

## Honesty notes for judges

- Every event in the demo (Fed presser, Northwind Semiconductor earnings call, repo rate decision) is a **scripted, fictional replay** written for Blyrk; no real person or company is quoted. Price paths are scripted so replays are repeatable; the lens labels them `REPLAY`.
- The ticker lens uses **real market data** (NVDA, Nasdaq futures). Maya, the first-person scenes, the voices and the music in the film are AI-generated.
- Live mode (`Listen: microphone` in the glasses menu) uses real audio and real Binance testnet prices and fills.
- Orders go to **Binance Spot Testnet** (or paper fills if no testnet keys). No real funds, no financial advice: Claude labels what was said; sizing is deterministic; nothing executes without a tap or a rule the wearer armed.
