// Metered media generation for the demo video: narration (TTS) and stills.
// Google AI Studio key only; every call is recorded in usage.json.
import { writeFileSync } from 'node:fs'
import { GoogleGenAI } from '@google/genai'
import { config } from './config.js'
import { assertModelAllowed, preflight, record } from './usage.js'
import { pcmToWav } from './stt.js'

const ENDPOINT = 'generativelanguage.googleapis.com'
// TTS_BACKEND=vertex uses Gemini TTS on Vertex AI (paid, no free-tier daily cap).
const VERTEX_TTS = process.env.TTS_BACKEND === 'vertex'
const ai = () => {
  if (VERTEX_TTS) return new GoogleGenAI({ vertexai: true, project: config.vertexProject, location: 'us-central1', apiKey: undefined })
  if (!config.geminiApiKey) throw new Error('GEMINI_API_KEY not set')
  // Speech and image output need the v1beta API surface.
  return new GoogleGenAI({ apiKey: config.geminiApiKey, apiVersion: 'v1beta' })
}
const TTS_ENDPOINT = VERTEX_TTS ? 'us-central1-aiplatform.googleapis.com' : 'generativelanguage.googleapis.com'
const TTS_PROVIDER = VERTEX_TTS ? 'gemini-vertex' : 'gemini-studio'

export const TTS_MODEL = process.env.TTS_MODEL ?? (process.env.TTS_BACKEND === 'vertex' ? 'gemini-2.5-flash-tts' : 'gemini-3.8-flash-tts')
// IMAGE_BACKEND=vertex generates stills on Vertex AI (paid; AI Studio free tier has no image quota).
const VERTEX_IMAGE = process.env.IMAGE_BACKEND === 'vertex'
export const IMAGE_MODEL = process.env.IMAGE_MODEL ?? (VERTEX_IMAGE ? 'gemini-2.5-flash-image' : 'gemini-nano-banana-2.1')
const imageAi = () => (VERTEX_IMAGE ? new GoogleGenAI({ vertexai: true, project: config.vertexProject, location: 'global', apiKey: undefined }) : ai())
const IMG_PROVIDER = VERTEX_IMAGE ? 'gemini-vertex' : 'gemini-studio'
const IMG_ENDPOINT = VERTEX_IMAGE ? 'aiplatform.googleapis.com' : ENDPOINT

function usageOf(res: any) {
  const u = res.usageMetadata ?? {}
  return { inputTokens: u.promptTokenCount ?? 0, audioTokens: 0, outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) }
}

/** Speak `text` (with optional style direction) into a 24 kHz mono WAV. Returns duration in seconds. */
export async function tts(text: string, outWav: string, voice = 'Charon', style = ''): Promise<number> {
  assertModelAllowed(TTS_MODEL)
  preflight(ENDPOINT)
  const t0 = Date.now()
  try {
    const res = await ai().models.generateContent({
      model: TTS_MODEL,
      contents: [{ role: 'user', parts: [{ text: style ? `${style}\n\n${text}` : text }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      },
    })
    record({ provider: TTS_PROVIDER, endpoint: TTS_ENDPOINT, model: TTS_MODEL, task: 'tts', ...usageOf(res), latencyMs: Date.now() - t0, ok: true })
    const part = res.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data)
    if (!part?.inlineData?.data) throw new Error('No audio in TTS response')
    const bytes = Buffer.from(part.inlineData.data, 'base64')
    if (/wav/i.test(part.inlineData.mimeType ?? '')) {
      // Already a WAV container: duration = data bytes / byte rate.
      writeFileSync(outWav, bytes)
      const byteRate = bytes.readUInt32LE(28)
      const dataAt = bytes.indexOf('data')
      return (dataAt > 0 ? bytes.readUInt32LE(dataAt + 4) : bytes.length - 44) / byteRate
    }
    const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType ?? '')?.[1] ?? 24000)
    writeFileSync(outWav, pcmToWav(bytes, rate))
    return bytes.length / 2 / rate
  } catch (err) {
    record({ provider: TTS_PROVIDER, endpoint: TTS_ENDPOINT, model: TTS_MODEL, task: 'tts', inputTokens: 0, audioTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: (err as Error).message.slice(0, 300) })
    throw err
  }
}

/**
 * Two-speaker dialogue in one take. `speakers` maps the names used in `script`
 * ("A: line") to prebuilt voices. Writes a WAV; returns its duration in seconds.
 */
export async function ttsDialogue(script: string, speakers: Record<string, string>, outWav: string, style = ''): Promise<number> {
  assertModelAllowed(TTS_MODEL)
  preflight(ENDPOINT)
  const t0 = Date.now()
  try {
    const res = await ai().models.generateContent({
      model: TTS_MODEL,
      contents: [{ role: 'user', parts: [{ text: `${style}

${script}` }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: Object.entries(speakers).map(([speaker, voiceName]) => ({ speaker, voiceConfig: { prebuiltVoiceConfig: { voiceName } } })),
          },
        },
      },
    })
    record({ provider: TTS_PROVIDER, endpoint: TTS_ENDPOINT, model: TTS_MODEL, task: 'tts', ...usageOf(res), latencyMs: Date.now() - t0, ok: true })
    const part = res.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data)
    if (!part?.inlineData?.data) throw new Error('No audio in TTS response')
    const bytes = Buffer.from(part.inlineData.data, 'base64')
    if (/wav/i.test(part.inlineData.mimeType ?? '')) {
      writeFileSync(outWav, bytes)
      return (bytes.length - 44) / bytes.readUInt32LE(28)
    }
    const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType ?? '')?.[1] ?? 24000)
    writeFileSync(outWav, pcmToWav(bytes, rate))
    return bytes.length / 2 / rate
  } catch (err) {
    record({ provider: TTS_PROVIDER, endpoint: TTS_ENDPOINT, model: TTS_MODEL, task: 'tts', inputTokens: 0, audioTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: (err as Error).message.slice(0, 300) })
    throw err
  }
}

/** Generate one 16:9 still. Writes PNG/JPEG bytes to `outFile`. */
export async function image(prompt: string, outFile: string, size: '1K' | '2K' = '2K') {
  assertModelAllowed(IMAGE_MODEL)
  preflight(IMG_ENDPOINT)
  const t0 = Date.now()
  try {
    const res = await imageAi().models.generateContent({
      model: IMAGE_MODEL,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '16:9', imageSize: size } },
    })
    record({ provider: IMG_PROVIDER, endpoint: IMG_ENDPOINT, model: IMAGE_MODEL, task: 'image', ...usageOf(res), latencyMs: Date.now() - t0, ok: true })
    const part = res.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data)
    if (!part?.inlineData?.data) throw new Error('No image in response')
    writeFileSync(outFile, Buffer.from(part.inlineData.data, 'base64'))
    return part.inlineData.mimeType
  } catch (err) {
    record({ provider: IMG_PROVIDER, endpoint: IMG_ENDPOINT, model: IMAGE_MODEL, task: 'image', inputTokens: 0, audioTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: (err as Error).message.slice(0, 300) })
    throw err
  }
}
