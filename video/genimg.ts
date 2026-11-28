// `npx tsx genimg.ts [name]`: photoreal stills for the film (metered, AI Studio).
// People are fictional; glasses and ring are generic, unbranded.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { image } from '../server/src/media.ts'

const LOOK = 'Photorealistic, shot on a full-frame camera, natural light, cinematic color grade with deep shadows and a subtle green tint, 16:9. No text, no logos, no brand names.'
const SHOTS: Record<string, string> = {
  'pov-cafe': `First-person point of view, as seen through the wearer's own eyes, sitting at a small marble café table by a window in the afternoon. A flat white coffee in front, a closed laptop and a phone lying face down, the wearer's hands resting on the table. Busy café softly out of focus. Calm, ordinary moment. ${LOOK}`,
  'pov-office': `First-person point of view from a chair in a glass-walled office meeting room, colleagues out of focus across the table presenting a slide deck on a wall screen, a notebook and pen in the foreground. Late afternoon. ${LOOK}`,
  'pov-street': `First-person point of view walking on a busy city sidewalk in Mumbai in the morning, people and auto rickshaws out of focus, warm early sunlight and haze, the wearer holding a paper cup of chai in the lower right of frame. ${LOOK}`,
  maya: `A woman in her early thirties, South Asian, short dark hair, wearing slim round thin metal-frame eyeglasses with a straight thin brow bar across the top of the frame, sitting in a café, listening intently with one wireless earbud, slight smile, three-quarter view. Shallow depth of field, editorial portrait. ${LOOK}`,
  ring: `Extreme close-up of a hand resting on a café table: a slim brushed titanium smart ring on the index finger, the thumb lightly touching the top of the ring as if tapping it. Macro lens, shallow depth of field. ${LOOK}`,
  glasses: `Product still life: a pair of minimalist round eyeglasses with ultra-thin dark titanium frames, round lenses and a straight thin brow bar across the top, slim straight temples, lying on dark slate. Moody low-key studio light, a faint green glow reflecting in the lenses. ${LOOK}`,
}
const only = process.argv[2]
for (const [name, prompt] of Object.entries(SHOTS)) {
  if (only && name !== only) continue
  const out = fileURLToPath(new URL(`assets/pov/${name}.png`, import.meta.url))
  if (existsSync(out) && !only) continue
  // Vertex shared quota returns 429 under load: back off and retry.
  for (let i = 0; i < 6; i++) {
    try {
      console.log('ok', name, await image(prompt, out, '2K'))
      break
    } catch (e) {
      if ((e as { status?: number }).status !== 429 || i === 5) throw e
      console.log('429, retrying', name)
      await new Promise(r => setTimeout(r, 15000 * (i + 1)))
    }
  }
}
