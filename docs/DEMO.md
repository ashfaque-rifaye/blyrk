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

## 3-minute video script

| Time | On screen | Narration |
|---|---|---|
| 0:00–0:15 | Title card, then Broadcast page | "Markets move on words. 'Not a foregone conclusion.' By the time you read the headline, the move is gone. This is Blyrk, on Even Realities G2." |
| 0:15–0:30 | Simulator Home | "I'm long 0.05 BTC. My Notion playbook already armed a rule: if the chair rules out a December cut, sell half." |
| 0:30–0:45 | Hold to talk → `WORD TRIGGER ARMED` | "I add one by voice: if they say the labor market is weakening, sell a quarter. Limit orders fire on price. Blyrk fires on words." |
| 0:45–1:05 | Tap → live captions, tone needle | "Tap, and the press conference becomes captions on my lens. The needle is the room's tone: hawk to dove." |
| 1:05–1:25 | `TRIGGER FIRED` → auto-sell → `FILLED` + guard chips | "'Not a foregone conclusion.' Claude understood that means no December cut, my trigger fired, three seconds to cancel, sold on Binance testnet. Reflex Guard checked size, pace, drift and loss limits first." |
| 1:25–1:45 | Dovish card → tap re-add | "Then the balance-sheet news. Dovish. One tap to re-add near the low. The card shows the move since the quote, and what it means for my position." |
| 1:45–2:00 | Telegram trade card | "Every trade lands in Telegram with the exact quote that caused it." |
| 2:00–2:20 | Voice note, labor trigger fires | "A voice note, then my labor-market trigger fires on its own." |
| 2:20–2:45 | Double-tap → Recap → Notion page | "Double-tap to end. Blyrk Alpha: how my trades did against just holding, and what following every signal would have done. The full session, quotes, triggers and transcript, is in Notion." |
| 2:45–3:00 | Architecture slide | "G2 mic, Gemini on Vertex for speech, Claude Haiku for meaning, Binance, Telegram, Notion. Testnet only, every order needs your tap or your rule, and the whole session cost a fifth of a cent in AI." |

## Honesty notes for judges

- The press conference in the demo is a **scripted, fictional replay** written for Blyrk (no real person is quoted). Its price path is scripted so the replay is repeatable; it is labeled `REPLAY` on the lens.
- Live mode (`Listen: microphone` in the glasses menu) uses real audio and real Binance testnet prices and fills.
- Orders go to **Binance Spot Testnet** (or paper fills if no testnet keys). No real funds, no financial advice: Claude labels what was said; sizing is deterministic; nothing executes without a tap or a rule the wearer armed.
