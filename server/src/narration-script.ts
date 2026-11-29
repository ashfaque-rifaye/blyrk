// The demo film's narration (spoken by Gemini TTS via `npm run narrate`).
export const NARRATION: { id: string; text: string }[] = [
  {
    id: 'intro',
    text: 'Markets move on words. "Not a foregone conclusion." Seven words, and Bitcoin starts to slide. By the time you find the headline, the move is gone. This is Blyrk.',
  },
  {
    id: 'maya',
    text:
      'Meet Maya. She is long Bitcoin, and she is in a cafe when the central bank starts talking. She cannot stare at a chart. ' +
      'So she wears Blyrk, on Even Realities G2. She picks the event she is listening to, and sets one rule by voice. ' +
      'Labor market weakening means sell a quarter.',
  },
  {
    id: 'trigger',
    text:
      'There it is. Claude matches the meaning to her playbook rule. Three seconds to cancel, then it sells on Binance testnet, ' +
      'after Reflex Guard checks size, pace, price drift and her loss limit.',
  },
  { id: 'readd', text: 'Dovish. One tap on her glasses, and she buys back near the low.' },
  {
    id: 'sync',
    text:
      'And the rule she spoke earlier fires on its own. Everything stays in sync. The Even app on her phone, the web console, ' +
      'Telegram alerts, and a Notion journal, with a tamper-evident audit trail of who acted. Maya, her rules, or the AI.',
  },
  {
    id: 'outro',
    text:
      'This session? About seven dollars better than holding, on one small position. Twenty-two of twenty-four market-moving lines caught. ' +
      'Ten of ten trigger paraphrases. In a second and a half. Limit orders fire on price. Blyrk fires on words.',
  },
]

// Film v3: a tech-reviewer voice-over, plus Maya's own voice commands to the glasses.
const YT =
  'You are a popular tech YouTuber reviewing a gadget you genuinely love. Speak to camera: energetic, conversational, confident, quick pace, natural emphasis, a little playful. Read the following text aloud exactly as written, word for word'
const MAYA = 'A woman in her early thirties quietly giving a voice command to her smart glasses in a cafe, natural and relaxed. Say exactly these words'
export const NARRATION3: { id: string; text: string; voice?: string; style?: string }[] = [
  { id: 'intro', text: 'A Fed press conference. An earnings call. A rate decision. Thousands of words, and one sentence moves the price. By the time you have unlocked your phone, it is priced in. So let your glasses listen. This is Blyrk.' },
  { id: 'what', text: "Blyrk runs on the Even Realities G2. Even AI answers when you ask. Blyrk listens when you can't, and acts on your rules. Live captions on the lens, the exact quote, the move, and one action." },
  { id: 'maya', text: 'This is Maya. She owns sixty shares of Northwind Semiconductor, and its earnings call starts while she is grabbing a coffee.' },
  { id: 'ring', text: 'And she never touches the glasses. The R1 ring is the remote. Press to act, swipe to cancel, hold to talk.' },
  { id: 'setup', text: 'Setting up takes about a minute. Scan the code in the Even Realities app, and Blyrk opens on the glasses. Then connect Binance testnet, Telegram and Notion. Each one is tested live, and your keys never leave your own server.' },
  { id: 'earn1', text: 'Before the call, she arms a word trigger. Just by saying it.' },
  { id: 'cmd1', text: 'If they mention negative cash flow or drawing on credit, sell another quarter.', voice: 'Leda', style: MAYA },
  { id: 'earn2', text: 'That is a sell order that fires on words, not on price. Her playbook adds one more. Guidance cut, sell half.' },
  { id: 'earn3', text: 'Guidance cut. Blyrk matched the meaning, not the keywords. Three second countdown, swipe to cancel, and thirty shares are gone. Before the stock is done falling.' },
  { id: 'earn4', text: 'Free cash flow just turned negative. That is the trigger she spoke, so it trims eight more shares. On its own.' },
  { id: 'earn5', text: 'The result? Seventy-three fifty better than just holding. On one position, in one call.' },
  { id: 'analytics', text: 'Then Blyrk keeps score. Every call, how fast it came, what the price did next, and whether acting beat holding.' },
  { id: 'repo1', text: 'Monday morning in Mumbai. Same idea, different market. The repo rate decision.' },
  { id: 'cmd2', text: 'If they cut the repo rate, buy a quarter.', voice: 'Leda', style: MAYA },
  { id: 'repo2', text: 'Rate cut. Trigger fires. A hundred shares of a housing lender, bought in the first seconds of the move.' },
  { id: 'ana1', text: 'Back at her desk, she wants a read on Nvidia. So she asks.' },
  { id: 'cmd3', text: 'Analyze Nvidia.', voice: 'Leda', style: MAYA },
  { id: 'ana2', text: 'Live price, the intraday chart, VWAP, RSI and trend, with a one line read. Right on the lens.' },
  { id: 'cmd4', text: 'Buy two Nvidia puts, one forty five strike, expiring next Friday.', voice: 'Leda', style: MAYA },
  { id: 'ana3', text: 'Priced from live volatility, with the max loss shown before she confirms. One press of the ring. Shorts and futures work the same way.' },
  { id: 'cmd5', text: 'Short one micro Nasdaq future.', voice: 'Leda', style: MAYA },
  { id: 'crypto', text: 'Crypto trades on Binance. Real testnet orders, straight from the glasses.' },
  { id: 'sync', text: 'Everything stays in sync. Her phone, the web console, Telegram alerts, a Notion journal, and a tamper-evident audit trail of who acted.' },
  { id: 'arch', text: 'Under the hood, Gemini on Vertex AI turns speech into text. Claude Haiku reads every line for meaning and for her triggers. A deterministic rules engine sizes the order, and Reflex Guard checks it, before anything reaches the exchange.' },
  { id: 'outro', text: 'Markets move on words. Now your glasses read them, in the corner of your eye, and act the moment they are said. Blyrk. Limit orders fire on price. Blyrk fires on words.' },
].map(s => ({ ...s, style: s.style ?? YT }))
