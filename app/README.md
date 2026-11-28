# Blyrk glasses app

The Even Hub plugin that runs on **Even Realities G2** (and in the Even Hub simulator). Vite + TypeScript + `@evenrealities/even_hub_sdk` 0.0.16. It talks to the Blyrk server over `/api` and listens to `/api/stream` (Server-Sent Events).

## Run

```bash
npm install
npm run dev        # http://localhost:5173, proxies /api, /audio and /console to the server on :8790
npm run simulate   # opens the Even Hub simulator on the dev server
```

Real glasses: `npx evenhub qr --url http://<your-LAN-ip>:5173` and scan with the Even Realities app.

Package: `npm run pack` builds an `.ehpk` from `dist/`. Set `VITE_API_BASE` to a server the glasses can reach first (the phone's WebView can't reach `localhost` on your laptop).

URL flags: `?intro=skip` skips the intro cards, `?audio=1` plays event audio on the phone page, `?debug=1` shows state.

## Files

| File | What |
|---|---|
| `src/main.ts` | Layouts (splash, event picker, the four-slot main layout, the chart layout for the ticker lens), input (touch pads and R1: press, double press, swipe, long press for voice), state, timers, the G2 microphone |
| `src/screens.ts` | Every lens screen as a pure function of state: live captions, signal and trigger cards, analysis, voice order, sending, filled, recap, guided-tour tips |
| `src/companion.ts` | The phone-side page shown in the Even Realities app: live transcript, signals, triggers, fills, event audio |
| `src/api.ts` | Typed client for the server and the event stream |
| `src/audio.ts` | PCM buffering for the G2 microphone (16 kHz, 16-bit) |
| `app.json` | Even Hub manifest (`g2-microphone` permission) |
| `public/` | App icon, splash (288×144, shown on the lens at launch) |

## Display notes

- 576×288, monochrome green. The main layout is four text containers (header left/right, body, footer) updated in place with `textContainerUpgrade`, so screen changes don't flicker.
- The ticker chart is drawn on a canvas and sent as two 280×64 image containers (the SDK caps images at 288×144). Once a page has an image with a z-order, every container on it needs its own unique `zOrderIndex`.
- The firmware font has no chart glyphs and no ₹; prices in rupees show as `Rs`.

Scaffolded from Even Realities' official [`evenhub-templates/minimal`](https://github.com/even-realities/evenhub-templates) starter; everything else was built during the hackathon.
