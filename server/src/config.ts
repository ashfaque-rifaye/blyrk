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
  // Demo guardrail: Haiku or Sonnet only (enforced in usage.assertModelAllowed).
  claudeModel: env('CLAUDE_MODEL', 'claude-haiku-5-5'),

  // Gemini via Google AI Studio (API key) and/or Vertex AI (Application Default Credentials).
  geminiApiKey: env('GEMINI_API_KEY'),
  vertexProject: env('VERTEX_PROJECT'),
  vertexLocation: env('VERTEX_LOCATION', 'global'),
  // AI Studio no longer serves 2.5 Flash-Lite to new keys; Vertex does (and it is cheaper).
  geminiStudioModel: env('GEMINI_STUDIO_MODEL', 'gemini-3.5-flash-lite'),
  geminiVertexModel: env('GEMINI_VERTEX_MODEL', 'gemini-2.5-flash-lite'),

  // Order in which text models are tried; the keyword heuristic is always the last resort.
  llmOrder: env('LLM_ORDER', 'claude,gemini-vertex,gemini-studio')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean),
  // Speech-to-text order: Gemini (AI Studio / Vertex) and/or an OpenAI-compatible endpoint.
  sttOrder: env('STT_ORDER', 'gemini-vertex,gemini-studio,openai-compat')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean),

  // Hard cap on total AI spend tracked in usage.json; calls stop (heuristics take over) once reached.
  usageBudgetUsd: num('USAGE_BUDGET_USD', 1),

  // Optional OpenAI-compatible /audio/transcriptions endpoint (e.g. Groq).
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
  // Optional page whose lines are word triggers: "If <something is said>, sell 50%".
  notionPlaybookPageId: env('NOTION_PLAYBOOK_PAGE_ID'),

  // Reflex Guard: pre-trade checks.
  guardMaxOrderQty: num('GUARD_MAX_ORDER_QTY', 0.05),
  guardMaxTradesPerMin: num('GUARD_MAX_TRADES_PER_MIN', 3),
  guardMaxDriftPct: num('GUARD_MAX_DRIFT_PCT', 0.8),
  guardMaxSessionLossUsd: num('GUARD_MAX_SESSION_LOSS_USD', 100),
  triggerAutoSeconds: num('TRIGGER_AUTO_SECONDS', 3),
}

export const has = {
  claude: () => !!config.anthropicKey,
  geminiStudio: () => !!config.geminiApiKey,
  geminiVertex: () => !!config.vertexProject,
  openaiStt: () => !!config.sttApiKey,
  stt: () => !!config.sttApiKey || !!config.geminiApiKey || !!config.vertexProject,
  binance: () => !!(config.binanceKey && config.binanceSecret),
  telegram: () => !!(config.telegramToken && config.telegramChatId),
  notion: () => !!(config.notionToken && config.notionParentPageId),
}
