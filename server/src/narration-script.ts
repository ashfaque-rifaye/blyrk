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
  { id: 'intro', text: 'One earnings call. Nine thousand words. Somewhere in there is one sentence that moves the price, and by the time you have unlocked your phone, it is priced in. So let your glasses listen for it. This is Blyrk.' },
  { id: 'what', text: 'Blyrk runs on the Even Realities G2. It captions the call you are already listening to, right on the lens. When someone says something that matters, you get the exact quote, the move since they said it, and one action. No phone. No charts.' },
  { id: 'maya', text: 'This is Maya. She owns sixty shares of a chipmaker, and its earnings call starts while she is grabbing a coffee.' },
  { id: 'ring', text: 'And she never touches the glasses. The R1 ring is the remote. Press to act. Swipe to skip, or to cancel. Hold to talk. Double press to wrap up the session.' },
  { id: 'earn1', text: 'Before the call, she arms a word trigger. Just by saying it.' },
  { id: 'cmd1', text: 'If they mention negative cash flow or drawing on credit, sell another quarter.', voice: 'Leda', style: MAYA },
  { id: 'earn2', text: 'That is a sell order that fires on words, not on price. Her playbook already has one more. Guidance cut, sell half. Now, the call.' },
  { id: 'earn3', text: 'Guidance cut. Blyrk matched the meaning, not the keywords. Three second countdown, swipe to cancel, and thirty shares are gone. Before the stock is done falling.' },
  { id: 'earn4', text: 'Free cash flow just turned negative. That is the trigger she spoke, so it trims eight more shares. On its own.' },
  { id: 'earn5', text: 'The result? Seventy-three fifty better than just holding. On one position, in one call.' },
  { id: 'analytics', text: 'And Blyrk does not just trade, it keeps score. Every call it made, how fast it was, about one and a half seconds from quote to verdict, what the price did ten and thirty seconds later, and whether acting beat holding.' },
  { id: 'repo1', text: 'Monday morning in Mumbai. Same idea, different market. The repo rate decision.' },
  { id: 'cmd2', text: 'If they cut the repo rate, buy a quarter.', voice: 'Leda', style: MAYA },
  { id: 'repo2', text: 'Rate cut. Trigger fires. A hundred shares of a housing lender, bought in the first seconds of the move.' },
  { id: 'crypto', text: 'And for crypto, Blyrk trades on Binance. These are real testnet orders, placed from the glasses during a Fed press conference.' },
  { id: 'sync', text: 'Everything stays in sync. The Even Realities app on her phone. A web console. Telegram alerts, with the exact quote behind every trade. A Notion journal for every session. And a tamper-evident audit trail of who acted. Maya, her rules, the AI, or the guard.' },
  { id: 'arch', text: 'Under the hood, Gemini on Vertex AI turns speech into text. Claude Haiku reads every line for meaning and for her triggers. A deterministic rules engine sizes the order, and Reflex Guard checks it, before anything reaches the exchange.' },
  { id: 'outro', text: 'Markets move on words. Now your glasses read them, in the corner of your eye, and act the moment they are said. Blyrk. Limit orders fire on price. Blyrk fires on words.' },
].map(s => ({ ...s, style: s.style ?? YT }))
