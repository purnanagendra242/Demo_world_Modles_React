# LingBot World 2 Flight Landing Demo

## Start

```powershell
npm install
npm run dev
```

Open `http://localhost:5173`.

## Live Reactor setup

Copy `.env.example` to `.env`, then set `REACTOR_API_KEY` to your Reactor API key. The key stays in the local Express service (`server/index.js`); the browser only receives a short-lived session token. Without a key, the full UI remains usable in clearly marked demo mode.

The live adapter in `src/world/worldClient.js` uses the official `@reactor-models/lingbot-world-2` SDK. It uploads `public/runway-seed.png`, sets the prompt, starts the model, attaches the `main_video` stream, and forwards prompt/movement/look commands to the model.

## Test flow

1. Select **START APPROACH** for normal approach.
2. Select **SIMULATE LANDING ISSUE** for a crosswind drifting right.
3. Use **A** or **CORRECT COURSE** until alignment locks, then press **W** until touchdown.
4. Alternatively press **D** until the approach becomes unstable, then select **GO AROUND**.

Keyboard: `W/S` longitudinal movement, `A/D` lateral movement, arrows look, and `R` resets.
