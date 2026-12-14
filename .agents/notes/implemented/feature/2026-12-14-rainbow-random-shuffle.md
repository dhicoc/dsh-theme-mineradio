# Agent Note: Rainbow scene — periodic random colour shuffles

Status: implemented

## Problem

The rainbow scene drifted a single hue upward (`rainbowHue += 0.35`/frame) and built a FIXED 120°-spaced triad from it. The user asked for something stronger: automatically generate a brand-new random colour combination every few seconds and smoothly switch to it — a real tie-dye that keeps changing combinations, not one hue rotating a rigid spread. A related earlier fix had already established that the palette must be equally vivid across all three stops (the legibility palette crushes the third stop to near-black and hid one colour).

## Decision

Keep the vivid equal-weight palette but feed it a live, independently-drawn triad:

- `vividRainbowColors(hues: [h1,h2,h3], depth)` now takes three independent hues instead of one base; each is normalised and rendered at equal saturation (0.9) and lightness (0.44 + 0.18·depth).
- `theme-layer` holds a small cross-fade state machine, not persisted:
  - `rainbowTriad` — the three hues currently painted;
  - `rainbowFrom` / `rainbowTo` / `rainbowBlend` — ease from the held combination to the next;
  - every `RAINBOW_SHUFFLE_MS = 6000` ms, once the previous ease has settled, draw `randomTriad()` (three random hues, min circular gap `RAINBOW_MIN_GAP = 55°` so a combination never collapses to near-identical colours; bounded attempts with an even-spread fallback);
  - over `RAINBOW_EASE_MS = 1600` ms, interpolate each hue along the shortest signed arc (`hueArc`) with cubic ease, repainting the fluid palette each frame;
  - between shuffles the frame loop runs but does not repaint, so a held combination is byte-stable.
- Initial triad is still the user's `fluidHue` + 120/240, so entering the scene preserves the familiar look until the first shuffle.
- `applyScene('studio'|…)` sets `rainbow=false`, which stops the drift and clears state via `stopRainbowDrift()` as before; reduced-motion still disables the whole thing.

## Alternatives considered

- **Keep rotating one hue** — rejected: that is the old behaviour the user found not "绚丽" enough; a single rotating base can never produce independent combinations.
- **Hard-switch to a new triad every N seconds** — rejected: jarring; the user asked to change combinations, and a short cross-fade reads as the colours mixing into each other (on-brand for tie-dye).
- **Reuse `fluidToneColors` for the triad** — rejected: its third stop is near-black (lightness 0.075), which is exactly why only two colours were visible before.
- **Persist the shuffled combination** — rejected: it is ambient motion, not a setting; a fresh random palette on each session is fine and keeps the stored knobs byte-stable.

## Consequences

- The rainbow ribbon now genuinely changes colour combinations over time (new triad every 6 s, 1.6 s ease), all three colours equally vivid.
- The `fluidHue` knob still decides the starting combination and the non-rainbow scenes; it is never rewritten by the shuffle.
- Only the background fluid is affected — glass rims, text ink and accent glow from `autoTint`/wallpaper stay on their own paths.
- Verification: esbuild rebuild clean; `tsc --noEmit` error count unchanged (38 pre-existing), no new errors in `fluid-tones.ts` / `theme-layer.ts`; built `lib/client.js` contains the random-triad draw (`Math.random()*360`), the 55° gap, the 1.6 s ease and the three-independent-hue palette call.
