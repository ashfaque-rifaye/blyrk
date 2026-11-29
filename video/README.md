# Blyrk demo film

The submitted film (v4, 2:59) is rendered from **real sessions**: the lens frames, events, console, phone and analytics pages are recorded from the running app in the Even Hub simulator, then composited and mixed deterministically.

Watch it: [`docs/media/blyrk-demo-720p.mp4`](../docs/media/blyrk-demo-720p.mp4). The 4K and 1080p masters are rendered locally into `video/out/` (not committed, too large for git).

## Pipeline

```bash
npm install                      # puppeteer-core (uses your local Chrome/Edge), tsx

# 1. Record real sessions (server :8790 and app :5173 running; launches a fresh simulator)
npx tsx capture.ts earnings      # Q4 earnings call: voice-armed trigger, playbook trigger, fills, recap
npx tsx capture.ts repo          # repo rate decision
npx tsx capture.ts fomc          # Fed presser, Binance Spot Testnet orders
npx tsx capture.ts ticker        # "Analyze Nvidia", NVDA puts, a micro Nasdaq short
npx tsx capture-connect.ts       # setup walkthrough: the Connect page tests each account live while the plugin launches

# 2. Voice-over (from ../server; Gemini TTS on Vertex AI, every take checked against the script)
TTS_BACKEND=vertex NARR_SET=v3 npm run narrate

# 3. Render
npx tsx render4.ts --plan        # print the timeline (must stay under 3:00)
npx tsx render4.ts --preview 12,56,99    # PNG previews
npx tsx render4.ts               # 1080p
npx tsx render4.ts --4k          # native 3840x2160 from the AI-upscaled assets
npx tsx render4.ts --mix-only    # re-mix audio onto the last silent render
```

## Pieces

| Path | What |
|---|---|
| `capture.ts` | Drives a fresh simulator through a scenario (typed voice commands, ring presses) and records the lens at ~8 fps, every server event, and the console, phone, analytics and Even-app pages at ~3 fps |
| `capture-connect.ts` | Records the Connect page (3200×1800) and the lens while a fresh simulator launches the plugin and Binance testnet, Telegram and Notion are tested live; uses keys already saved on the server, never types them |
| `stage4/` | The film stage: `renderAt(t)` draws one deterministic frame. Inner-lens POV (real lens captures over first-person scenes), green pill labels pinned to the lens rows, kinetic title beats, check chips, sync grid, the "How Blyrk works" lanes |
| `render4.ts` | Builds the timeline from the captures (voice-over and live event audio never overlap), renders with headless Chrome on the GPU, mixes voice-over, event audio (conference-line EQ), music and fill blips, loudness-normalized to -15 LUFS |
| `market.ts` | Screenshots public market pages (TradingView, Yahoo Finance, CNN) for the intro, ads and pop-ups hidden |
| `genimg.ts` | Generates the photoreal stills (first-person scenes, Maya, the ring, the glasses) |
| `assets/` | Stills (`pov/`, AI-upscaled `pov4k/`), screenshots, music, narration, the FOMC session capture |
| `stage/`, `stage2/`, `stage3/`, `render*.ts` | Earlier film versions, kept for reference |

## Local AI upscale (4K)

The photo stills and the Telegram/Notion screenshots were upscaled 4× with **Real-ESRGAN** (`realesrgan-x4plus`, ncnn-vulkan on an RTX 4060), and every console/phone capture frame 2× with `realesr-animevideov3`. `render4.ts --4k` then renders the stage at 2× pixel density, so all text and UI is native 4K; the lens frames stay pixel-sharp on purpose, like the real display.

```bash
realesrgan-ncnn-vulkan -i assets/pov/maya.png -o assets/pov4k/maya-x4.png -n realesrgan-x4plus -g 0
realesrgan-ncnn-vulkan -i assets/session/earnings/desk -o assets/session/earnings/desk-2x -n realesr-animevideov3 -s 2 -f jpg
```

Maya, the first-person scenes, the voices and the music are AI-generated. Every event speaker, company and official in the scenarios is fictional; the NVDA and Nasdaq futures data in the ticker lens is real.
