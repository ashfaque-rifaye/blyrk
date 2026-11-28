// Collects 16 kHz s16le mono PCM frames (100 ms each) from the G2 mic and
// cuts them into chunks for speech-to-text.

export class PcmBuffer {
  private parts: Uint8Array[] = []
  private bytes = 0

  push(frame: Uint8Array | number[] | string) {
    const u8 = toBytes(frame)
    if (!u8.length) return
    this.parts.push(u8)
    this.bytes += u8.length
  }

  get seconds() {
    return this.bytes / 32000 // 16000 samples/s * 2 bytes
  }

  take(): Uint8Array {
    const out = new Uint8Array(this.bytes)
    let o = 0
    for (const p of this.parts) {
      out.set(p, o)
      o += p.length
    }
    this.parts = []
    this.bytes = 0
    return out
  }

  clear() {
    this.parts = []
    this.bytes = 0
  }
}

// The host may deliver PCM as Uint8Array, a number[] or a base64 string.
function toBytes(frame: Uint8Array | number[] | string): Uint8Array {
  if (frame instanceof Uint8Array) return frame
  if (Array.isArray(frame)) return Uint8Array.from(frame)
  if (typeof frame === 'string') {
    const bin = atob(frame)
    const u8 = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
    return u8
  }
  return new Uint8Array()
}
