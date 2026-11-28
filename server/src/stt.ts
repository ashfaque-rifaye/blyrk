import { transcribeAudio } from './llm.js'

/** Wrap raw PCM (16 kHz, s16le, mono) from the G2 mic in a WAV container. */
export function pcmToWav(pcm: Buffer, sampleRate = 16000): Buffer {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16) // PCM chunk size
  header.writeUInt16LE(1, 20) // PCM format
  header.writeUInt16LE(1, 22) // mono
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28) // byte rate
  header.writeUInt16LE(2, 32) // block align
  header.writeUInt16LE(16, 34) // bits per sample
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

/** Root-mean-square level of s16le PCM, 0..1. Used to skip silent chunks (no model call, no cost). */
export function pcmLevel(pcm: Buffer): number {
  const n = Math.floor(pcm.length / 2)
  if (!n) return 0
  let sum = 0
  for (let i = 0; i < n; i++) {
    const s = pcm.readInt16LE(i * 2) / 32768
    sum += s * s
  }
  return Math.sqrt(sum / n)
}

/** Transcribe audio through the configured speech-to-text chain (Gemini first). */
export async function transcribe(audio: Buffer, _filename: string, mime: string, prompt?: string): Promise<string> {
  return transcribeAudio(audio, mime, prompt)
}

// Models sometimes emit these on silence/noise; drop them.
const NOISE = /^(thank you\.?|thanks for watching!?|you|\.|bye\.?|\[.*\]|\(.*\))$/i
export function isNoise(text: string) {
  return !text || text.length < 3 || NOISE.test(text.trim())
}
