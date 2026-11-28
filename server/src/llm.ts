// One entry point for structured model calls and transcription, with a
// provider chain (Claude -> Gemini AI Studio -> Gemini Vertex), per-call
// usage/cost metering, a budget cap and per-endpoint circuit breakers.
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { GoogleGenAI, ThinkingLevel, type GenerateContentResponse } from '@google/genai'
import { z } from 'zod'
import { config, has } from './config.js'
import { assertModelAllowed, BudgetExceeded, preflight, record, type CallRecord } from './usage.js'

const ENDPOINT = {
  anthropic: 'api.anthropic.com',
  studio: 'generativelanguage.googleapis.com',
  vertex: config.vertexLocation === 'global' ? 'aiplatform.googleapis.com' : `${config.vertexLocation}-aiplatform.googleapis.com`,
}

const anthropic = has.claude() ? new Anthropic({ apiKey: config.anthropicKey, maxRetries: 1, timeout: 20_000 }) : null
const studio = has.geminiStudio() ? new GoogleGenAI({ apiKey: config.geminiApiKey }) : null
const vertex = has.geminiVertex()
  ? new GoogleGenAI({ vertexai: true, project: config.vertexProject, location: config.vertexLocation, apiKey: undefined })
  : null

type Provider = CallRecord['provider']

export interface StructuredRequest<T extends z.ZodType> {
  task: string
  system: string
  user: string
  schema: T
  maxTokens?: number
}

/** Try each configured provider in order; null if all fail or the budget is spent. */
export async function generateStructured<T extends z.ZodType>(req: StructuredRequest<T>): Promise<z.infer<T> | null> {
  for (const name of config.llmOrder) {
    try {
      if (name === 'claude' && anthropic) return await viaClaude(req)
      if (name === 'gemini-studio' && studio) return await viaGemini(req, studio, 'gemini-studio', ENDPOINT.studio)
      if (name === 'gemini-vertex' && vertex) return await viaGemini(req, vertex, 'gemini-vertex', ENDPOINT.vertex)
    } catch (err) {
      if (err instanceof BudgetExceeded) {
        console.warn(`[llm] ${err.message}; using heuristics`)
        return null
      }
      console.warn(`[llm] ${req.task} via ${name} failed: ${errMsg(err)}`)
    }
  }
  return null
}

async function viaClaude<T extends z.ZodType>(req: StructuredRequest<T>): Promise<z.infer<T> | null> {
  const model = config.claudeModel
  assertModelAllowed(model)
  preflight(ENDPOINT.anthropic)
  const t0 = Date.now()
  try {
    // No server-side `fallbacks`: they can route to other Claude models (e.g. Opus),
    // which this demo must never use. Failures fall through to Gemini instead.
    const response = await anthropic!.messages.parse({
      model,
      max_tokens: req.maxTokens ?? 1500,
      output_config: { effort: 'low', format: zodOutputFormat(req.schema) },
      system: req.system,
      messages: [{ role: 'user', content: req.user }],
    })
    const u = response.usage
    record({
      provider: 'anthropic',
      endpoint: ENDPOINT.anthropic,
      model,
      task: req.task,
      inputTokens: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      audioTokens: 0,
      outputTokens: u.output_tokens,
      latencyMs: Date.now() - t0,
      ok: response.stop_reason !== 'refusal',
      error: response.stop_reason === 'refusal' ? 'refusal' : undefined,
    })
    if (response.stop_reason === 'refusal') return null
    return (response.parsed_output ?? null) as z.infer<T> | null
  } catch (err) {
    record({ provider: 'anthropic', endpoint: ENDPOINT.anthropic, model, task: req.task, inputTokens: 0, audioTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: errMsg(err) })
    throw err
  }
}

function geminiUsage(res: GenerateContentResponse) {
  const u = res.usageMetadata ?? {}
  const audio = (u.promptTokensDetails ?? []).filter(d => String(d.modality) === 'AUDIO').reduce((s, d) => s + (d.tokenCount ?? 0), 0)
  return {
    inputTokens: u.promptTokenCount ?? 0,
    audioTokens: audio,
    outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
  }
}

const geminiModel = (provider: Provider) => (provider === 'gemini-vertex' ? config.geminiVertexModel : config.geminiStudioModel)

// Gemini 3.x uses thinkingLevel; 2.5 uses thinkingBudget. Keep thinking minimal either way.
const thinking = (model: string) => (/^gemini-2\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: ThinkingLevel.MINIMAL })

async function viaGemini<T extends z.ZodType>(req: StructuredRequest<T>, ai: GoogleGenAI, provider: Provider, endpoint: string): Promise<z.infer<T> | null> {
  const model = geminiModel(provider)
  assertModelAllowed(model)
  preflight(endpoint)
  const t0 = Date.now()
  try {
    const { $schema: _drop, ...jsonSchema } = z.toJSONSchema(req.schema) as Record<string, unknown>
    const res = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts: [{ text: req.user }] }],
      config: {
        systemInstruction: req.system,
        responseMimeType: 'application/json',
        responseJsonSchema: jsonSchema,
        maxOutputTokens: req.maxTokens ?? 1000,
        thinkingConfig: thinking(model),
        abortSignal: AbortSignal.timeout(20_000),
      },
    })
    record({ provider, endpoint, model, task: req.task, ...geminiUsage(res), latencyMs: Date.now() - t0, ok: true })
    const parsed = req.schema.safeParse(JSON.parse(res.text ?? 'null'))
    return parsed.success ? (parsed.data as z.infer<T>) : null
  } catch (err) {
    record({ provider, endpoint, model, task: req.task, inputTokens: 0, audioTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: errMsg(err) })
    throw err
  }
}

// ---------------------------------------------------------------------------
// Speech-to-text
// ---------------------------------------------------------------------------

const STT_INSTRUCTION =
  'Transcribe the speech in this audio verbatim in English. Output only the transcript text, no labels or commentary. ' +
  'If there is no intelligible speech, output nothing.'

/** Transcribe with Gemini (AI Studio, then Vertex), then an OpenAI-compatible endpoint if configured. */
export async function transcribeAudio(audio: Buffer, mime: string, hint?: string, maxTokens = 300): Promise<string> {
  let lastErr: unknown = new Error('No speech-to-text provider configured')
  for (const name of config.sttOrder) {
    try {
      if (name === 'gemini-studio' && studio) return await geminiTranscribe(studio, 'gemini-studio', ENDPOINT.studio, audio, mime, hint, maxTokens)
      if (name === 'gemini-vertex' && vertex) return await geminiTranscribe(vertex, 'gemini-vertex', ENDPOINT.vertex, audio, mime, hint, maxTokens)
      if (name === 'openai-compat' && has.openaiStt()) return await openaiTranscribe(audio, mime, hint)
    } catch (err) {
      if (err instanceof BudgetExceeded) throw err
      lastErr = err
      console.warn(`[stt] ${name} failed: ${errMsg(err)}`)
    }
  }
  throw lastErr
}

async function geminiTranscribe(ai: GoogleGenAI, provider: Provider, endpoint: string, audio: Buffer, mime: string, hint?: string, maxTokens = 300) {
  const model = geminiModel(provider)
  assertModelAllowed(model)
  preflight(endpoint)
  const t0 = Date.now()
  try {
    const res = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: mime, data: audio.toString('base64') } },
            { text: hint ? `${STT_INSTRUCTION}\nContext of what was said just before: ${hint}` : STT_INSTRUCTION },
          ],
        },
      ],
      config: { maxOutputTokens: maxTokens, thinkingConfig: thinking(model), abortSignal: AbortSignal.timeout(60_000) },
    })
    record({ provider, endpoint, model, task: 'stt', ...geminiUsage(res), latencyMs: Date.now() - t0, ok: true })
    return (res.text ?? '').trim()
  } catch (err) {
    record({ provider, endpoint, model, task: 'stt', inputTokens: 0, audioTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: errMsg(err) })
    throw err
  }
}

async function openaiTranscribe(audio: Buffer, mime: string, hint?: string) {
  const endpoint = new URL(config.sttBaseUrl).host
  preflight(endpoint)
  const t0 = Date.now()
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(audio)], { type: mime }), mime.includes('ogg') ? 'audio.ogg' : 'audio.wav')
  form.append('model', config.sttModel)
  form.append('language', 'en')
  form.append('response_format', 'json')
  if (hint) form.append('prompt', hint)
  try {
    const r = await fetch(`${config.sttBaseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.sttApiKey}` },
      body: form,
      signal: AbortSignal.timeout(20000),
    })
    if (!r.ok) throw new Error(`${r.status}: ${(await r.text()).slice(0, 200)}`)
    const j: any = await r.json()
    // Per-minute pricing varies by provider; logged with zero token cost.
    record({ provider: 'openai-compat', endpoint, model: config.sttModel, task: 'stt', inputTokens: 0, audioTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: true })
    return String(j.text ?? '').trim()
  } catch (err) {
    record({ provider: 'openai-compat', endpoint, model: config.sttModel, task: 'stt', inputTokens: 0, audioTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: errMsg(err) })
    throw err
  }
}

function errMsg(err: unknown) {
  if (err instanceof Anthropic.APIError) return `${err.status} ${err.message}`.slice(0, 300)
  return (err instanceof Error ? err.message : String(err)).slice(0, 300)
}
