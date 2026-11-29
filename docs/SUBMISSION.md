# Blyrk: DoraHacks build submission

Field by field, in the order of the "Create a new Build" form.

| Field | Value |
|---|---|
| **Logo** | `brand/blyrk-icon-1024.png` (upload; square, works at small sizes) |
| **Name of your Build** | Blyrk |
| **Brief description** | Live captions that can trade. Even G2 glasses listen to earnings calls and central-bank pressers, and act the moment the words are said. |
| **Tags** | Even Realities, Smart Glasses, Trading, Exchanges & Stocks, AI, Claude, Gemini, Binance, Telegram, Notion |
| **Team Info** | Ashfaque Rifaye (solo) |
| **Website** | (leave empty, or the repo URL; the console is not deployed publicly because it can place testnet orders) |
| **GitHub Repo** | https://github.com/ashfaque-rifaye/blyrk |
| **Video** | YouTube link (upload `video/out/blyrk-film-v4-4k.mp4` as Unlisted or Public; 2:59, 4K) |
| **X / LinkedIn** | optional, your own profiles |
| **Contact Info** | your email / Telegram (visible only to organizers) |
| **Track** (if asked) | Exchanges & Stocks. Also eligible for Best Telegram integration. |

---

## Description (paste into the editor)

**Limit orders fire on price. Blyrk fires on words.**

Blyrk is a trading co-pilot for **Even Realities G2** glasses and the **R1 ring**. It captions the market event you are listening to, right on the lens, and when someone says something that moves your position, it shows the exact quote, the move since it was said, and one action. It can also pull up a live read on any US stock and take a voice order on stocks, shorts, options and futures. Everything syncs to your phone, a web console, Telegram and Notion, with a tamper-evident audit trail.

**What it does that Even AI can't do on its own:** Even AI answers when you ask. Blyrk listens when you can't: it follows the live call, matches what is said to *your* positions and *your* rules, and places the order (testnet or paper) with Reflex Guard in between.

### The problem

Markets move on words. One earnings call is about nine thousand words; one sentence in it ("we are lowering guidance") reprices the stock in seconds. People who hold positions have day jobs: by the time they unlock a phone, find the headline, open the broker and size the order, the move is priced in. Glasses are the only screen that is already in front of your eyes when the words are spoken.

### How it works

1. **Listen.** The G2 microphone (or a replay, or your desk's Telegram voice notes) becomes live captions on the lens. Gemini 2.5 Flash-Lite on Vertex AI does speech to text.
2. **Understand.** Claude Haiku 5.5 reads every line in context: is it market-moving, which way, how strong, and does it satisfy one of your **word triggers**? It matches meaning, not keywords ("we are lowering first quarter guidance" fires "if they cut guidance").
3. **Decide in code.** A deterministic rules engine sizes every order; the model only labels words. **Reflex Guard** checks size, pace, stale-quote drift, defined risk and the session loss limit before anything is sent.
4. **Act.** Crypto orders go to **Binance Spot Testnet** (signed orders, real order ids). Stocks, shorts, options and futures go to a built-in paper broker priced from live market data. A word trigger auto-executes after a 3-second, swipe-to-cancel countdown; anything else is one press of the ring.
5. **Sync everywhere.** Glasses, the Blyrk page in the Even Realities phone app, the web **Blyrk Console**, **Telegram** (alerts and trade cards with the quote that caused them) and a **Notion** journal per session, plus an append-only **SHA-256 hash-chained audit trail** of who acted: the wearer, a rule, the AI, the guard, or the system.

### Connecting your accounts (about a minute)

The **Connect** page (`/connect/`) walks a new user through four steps, each tested live: (1) scan a QR code with the Even Realities app and Blyrk opens on the G2; (2) paste Binance Spot Testnet keys, checked with a signed read-only account call; (3) link Telegram by tapping Start on the bot, then send a test alert; (4) paste a Notion integration token and journal page, which reads the page and the playbook rules. Keys stay on the user's own server; the page only sees masked hints. The film shows this flow recorded live.

### Key features

- **Word triggers ("say-if orders").** Arm by voice ("if they mention negative cash flow or drawing on credit, sell another quarter") or keep them as plain sentences in a Notion playbook.
- **Ticker lens.** "Analyze Nvidia" puts real intraday data on the lens: a chart with VWAP (drawn as an image on the 576x288 display), RSI, trend, support and resistance, volume vs. average, live volatility, and a one-line read that describes the numbers and never recommends a trade.
- **Derivatives by voice.** "Buy two Nvidia puts, one forty five strike, expiring next Friday" is priced with Black-Scholes on live realized volatility; the lens shows cost and **max loss** before you confirm. "Short one micro Nasdaq future" uses the live front-month price. Naked short options are blocked; futures are micro contracts only.
- **R1 ring control.** Press to act, swipe to skip or cancel, hold to talk, double press to end and journal the session.
- **Session analytics.** Every call Blyrk made with its latency, the move 10 s and 30 s later, right or wrong, the edge acting on it earned, hit rate, and the result vs. simply holding.
- **Six real-time scenarios**, voiced and aligned to the captions: Q4 earnings call with a guidance cut, repo rate decision, Fed press conference, CPI print, Ethereum core devs call, desk voice notes on Telegram. Plus live microphone mode and a guided tour on the lens.

### Results from the demo sessions (real captures, not mock-ups)

- **Q4 earnings call (stock, paper broker):** two word triggers sold 30 and 8 shares into the guidance cut and the cash-flow warning, with no taps: **+$73.50 vs. holding** on a 60-share position.
- **Repo rate decision (₹, paper broker):** the trigger Maya spoke bought 100 shares seconds after the cut: **+₹4,972 vs. holding** (in the repo; cut from the film for the setup walkthrough).
- **Fed press conference (BTC, Binance Spot Testnet):** orders #18664399, #18664459, #18664523.
- **Ticker lens (real NVDA data, close 11/27):** BUY 2 NVDA 145P 12/04 @ $5.71 (max loss $1,142); SHORT 1 MNQ Dec @ 26,765.
- **Measured** (`npm run eval`): 22/24 market-moving lines caught, 10/10 trigger paraphrases (including 4 must-not-fire), median 1.4 s from quote to verdict (p90 2.0 s), about $0.002 of AI per session with per-call cost metering and a hard budget.

### Tech stack

Even Hub SDK 0.0.16 (text, list and image containers, contextual menu, long press, G2 microphone) · TypeScript · Vite · Node · Express · Server-Sent Events · Claude Haiku 5.5 (structured output) · Gemini 2.5 / 3.5 Flash-Lite (Vertex AI, AI Studio) · Gemini TTS and Lyria (film only) · Binance Spot Testnet · Yahoo Finance chart API (market data) · Telegram Bot API · Notion API · puppeteer + ffmpeg + three.js (film) · Real-ESRGAN on the local GPU (film upscale).

### Safety

Testnet and paper only; no user funds are held. Claude labels what was said; code sizes every order; nothing executes without a tap or a rule the wearer armed; Reflex Guard checks every order; every action is in the audit trail. Market reads describe numbers and never recommend trades. API keys live only on the server. All event speakers, companies (Northwind Semiconductor, Kestrel Housing Finance) and officials in the scenarios are fictional; the NVDA and Nasdaq futures data is real.

### Hackathon requirements

- Public repo with setup instructions: https://github.com/ashfaque-rifaye/blyrk (README: run in the Even Hub simulator with zero keys; add keys to light up each integration).
- Demo video: 2:59, recorded from the Even Hub simulator and real sessions, including the account setup step by step.
- Built during the hackathon (Nov 23 to 29, 2026); the app was scaffolded from Even Realities' `evenhub-templates/minimal`.

### Feature requests for the API teams

1. **Even Hub: background notifications for plugins.** Plugins are foreground-only, so a fired word trigger can't alert the wearer once they leave the app; Blyrk routes alerts through Telegram instead.
2. **Even Hub: larger image containers** (today 288x144 max), so charts can span the full 576 px width without splitting.
3. **Even Hub: word-level timestamps and voice activity detection on the G2 mic stream**, to cut speech-to-text latency and cost.
4. **Binance: a market-data replay or sandbox clock on Spot Testnet**, so event-driven strategies can be tested against a past price path.
5. **Telegram Bot API: read access to a bot's own sent messages**, so apps can render a trade log without storing it separately.
