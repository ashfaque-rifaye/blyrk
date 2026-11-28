# Blyrk: DoraHacks submission text

**Name:** Blyrk
**Tagline:** Limit orders fire on price. Blyrk fires on words.
**Track:** Exchanges & Stocks (Binance). Also eligible for *Best Telegram integration*.
**Repo:** https://github.com/ashfaque-rifaye/blyrk
**Demo video:** _link_

## The problem

Markets move on words. "Not a foregone conclusion." Seven words from a central bank chair, and Bitcoin slides 1.4%. Traders hear it at the same moment as everyone else, but then they have to find the headline, unlock the phone, open the exchange, find the ticker and size the order. By then the move is gone. Most people who hold crypto or stocks have a day job: they can't stare at a stream, a chart and an order ticket at the same time.

## Who it's for

People with a position and a life: the product designer in a café when her chipmaker's earnings call starts, the commuter in Mumbai during a repo rate decision, the founder in a meeting during a Fed press conference, the trader whose desk shares calls as Telegram voice notes.

## How it works

1. **Listen.** The G2 microphone (or a replay, or your desk's Telegram voice notes) becomes live captions on the lens. Gemini on Vertex AI does the speech-to-text.
2. **Understand.** Claude Haiku reads every line in context: is this market-moving, which way, and does it satisfy one of your **word triggers**? It matches meaning, not keywords ("a December cut is not a foregone conclusion" fires "if the chair rules out a December cut").
3. **Act.** The lens shows the exact quote, the move since the quote and the impact on *your* position, plus one action. Tap to execute, swipe to skip. A word trigger auto-executes after a 3-second, swipe-to-cancel countdown. Everything works from the **R1 ring** (press, swipe, hold to talk, double press). Before any order, **Reflex Guard** checks size, pace, stale-quote drift and the session loss limit. Crypto orders go to **Binance Spot Testnet**; stocks go to a built-in paper broker.
4. **Sync everywhere.** The glasses, the Even Realities app on the phone, the web **Blyrk Console** (live session, triggers, activity) and **Telegram** (alerts and trade cards with the quote that caused them) all stay in sync. Each session is written to **Notion**: recap, Blyrk Alpha, triggers, signals, trades with order ids, voice notes, transcript, and a **tamper-evident audit trail** (SHA-256 hash chain) recording who acted: the wearer, a rule, the AI, the guard, or the system.

## What makes it different

- **Word triggers ("say-if orders")**: arm by voice ("if they say the labor market is weakening, sell a quarter") or keep them in a Notion playbook.
- **Read and write in one glance**: one card, one tap. Hold to speak orders, notes or new triggers.
- **Blyrk Alpha and analytics**: every session is scored against simply holding and against following every signal; each call gets its latency, the move 10 s and 30 s later, right or wrong, and the edge it earned.
- **Ticker lens + derivatives by voice**: "Analyze Nvidia" puts real intraday data on the lens (chart with VWAP, RSI, trend, levels, volume, live volatility, a one-line read); then "buy two Nvidia puts, one forty five strike, next Friday" or "short one micro Nasdaq future" is priced from live data, shows cost and max loss, passes Reflex Guard and fills on the paper broker with one press of the ring.
- **Stocks, macro and crypto**: a Q4 earnings call with a guidance cut (in the demo, two word triggers sold into the drop and finished $73.50 ahead of holding on 60 shares), a repo rate decision, Fed and CPI pressers, a core devs call, desk voice notes.
- **Measured**: 22/24 market-moving lines and 10/10 trigger paraphrases on a labeled set; median 1.4 s from quote to verdict; about $0.002 of AI per session, with per-call cost metering and a hard budget.
- **Six real-time scenarios** (Q4 earnings call, repo rate decision, FOMC presser, CPI print, Ethereum core devs call, desk voice notes on Telegram), each voiced and aligned to the captions, plus live microphone mode. A guided tour coaches first-time users on the lens.

## Safety

Testnet only. Claude labels what was said; a deterministic rules engine sizes every suggestion; nothing executes without a tap or a rule the wearer armed; every order passes Reflex Guard and has a 5-second undo; every action is in the audit trail. No financial advice. API keys live only on the server.

## Built with

Even Hub SDK 0.0.16 (text, list and image containers, contextual menu, long press, G2 microphone) · TypeScript · Node · Claude Haiku 5.5 · Gemini 2.5/3.5 Flash-Lite (Vertex AI, AI Studio) · Gemini TTS · Lyria (film score) · Binance Spot Testnet · Telegram Bot API · Notion API · three.js (film).

## Feature requests for the API teams (optional, up to 5)

1. **Even Hub: background notifications for plugins.** Plugins are foreground-only, so a fired word trigger can't alert the wearer once they leave the app; Blyrk routes alerts through Telegram instead.
2. **Even Hub: an audio output channel** (to the phone speaker or earbuds) so a plugin can play a short cue when a trigger fires.
3. **Even Hub: word-level timestamps and voice activity detection from the G2 mic stream**, to cut speech-to-text latency and cost.
4. **Binance: a market-data replay or sandbox clock on Spot Testnet**, so event-driven strategies can be tested against a past price path.
5. **Telegram Bot API: read access to a bot's own sent messages** (history), so apps can render a trade log without storing it separately.
