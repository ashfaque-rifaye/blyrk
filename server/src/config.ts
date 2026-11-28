import 'dotenv/config'

const env = (k: string, d = '') => (process.env[k] ?? d).trim()
const num = (k: string, d: number) => {
  const v = Number(process.env[k])
  return Number.isFinite(v) && process.env[k] !== '' ? v : d
}

export const config = {
  port: num('PORT', 8790),

  // Claude: market-signal detection, voice-command parsing, session recap.
  // Without a key Blyrk falls back to a keyword heuristic so the demo still runs.
  anthropicKey: env('ANTHROPIC_API_KEY'),
  claudeModel: env('CLAUDE_MODEL', 'claude-opus-5-5'),

  // Speech-to-text: any OpenAI-compatible /audio/transcriptions endpoint
  // (Groq has a free tier: https://api.groq.com/openai/v1, model whisper-large-v3-turbo).
  sttBaseUrl: env('STT_BASE_URL', 'https://api.groq.com/openai/v1'),
  sttApiKey: env('STT_API_KEY'),
  sttModel: env('STT_MODEL', 'whisper-large-v3-turbo'),

  // Binance Spot Testnet (https://testnet.binance.vision). Without keys orders are paper fills.
  binanceBaseUrl: env('BINANCE_BASE_URL', 'https://testnet.binance.vision'),
  binanceKey: env('BINANCE_API_KEY'),
  binanceSecret: env('BINANCE_API_SECRET'),
  symbol: env('SYMBOL', 'BTCUSDT'),
  startPositionQty: num('START_POSITION_QTY', 0.05),
  startEntryPrice: num('START_ENTRY_PRICE', 0), // 0 = use first live price

  // Telegram bot (create with @BotFather). Trade cards go to TELEGRAM_CHAT_ID;
  // voice notes sent to the bot from that chat are transcribed into the session.
  telegramToken: env('TELEGRAM_BOT_TOKEN'),
  telegramChatId: env('TELEGRAM_CHAT_ID'),

  // Notion internal integration; sessions are written as child pages of NOTION_PARENT_PAGE_ID.
  notionToken: env('NOTION_TOKEN'),
  notionParentPageId: env('NOTION_PARENT_PAGE_ID'),
}

export const has = {
  claude: () => !!config.anthropicKey,
  stt: () => !!config.sttApiKey,
  binance: () => !!(config.binanceKey && config.binanceSecret),
  telegram: () => !!(config.telegramToken && config.telegramChatId),
  notion: () => !!(config.notionToken && config.notionParentPageId),
}
