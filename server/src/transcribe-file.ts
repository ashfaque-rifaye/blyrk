// `npx tsx src/transcribe-file.ts <audio>`: transcribe a local audio file (metered).
import { readFileSync } from 'node:fs'
import { transcribeAudio } from './llm.js'
const f = process.argv[2]
const mime = f.endsWith('.mp3') ? 'audio/mp3' : f.endsWith('.ogg') ? 'audio/ogg' : 'audio/wav'
console.log(await transcribeAudio(readFileSync(f), mime, undefined, 3000))
