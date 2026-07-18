# development

## run it

```bash
npm install
npm run build      # or: npm run watch
npm test
```

open the folder in vs code and press **F5**. an extension development host launches with Purrgrammer loaded; open the **Purrgrammer** panel at the bottom. `npm run typecheck` runs `tsc --noEmit` over everything (extension + webview share one tsconfig). `npm test` bundles the TypeScript unit tests with the existing esbuild dependency and runs them with Node's built-in test runner.

quick ways to make her do things:

- create a syntax error in any file with a language server → a bug spawns
- fix it → trophy delivery
- save a clean file → slow blink
- commit → treat (and sometimes zoomies)
- set `purrgrammer.idleMinutes` to `1` and go make coffee → nap + gutter icon

## architecture

```
src/extension.ts      wires everything, owns commands
src/protocol.ts       typed postMessage protocol (the only shared surface)
src/state/*           authoritative diagnostics/activity/ci state + projections
src/events/*.ts       one module per event source (activity, diagnostics, git, saves, ci)
src/panel.ts          projects snapshots to the webview; queues transient events only
src/statusBar.ts      {name}: {mood}
src/adopt.ts          quick-pick adoption flow, globalState
media/webview.ts      webview entry: messaging, personality delay, rAF loop
media/world.ts        creature state machine, bugs, treats, trophy pile
media/sprites.ts      rendering: RectCat placeholder + SpriteSheet for real art
```

the extension host owns durable diagnostics, idle, and ci truth. every ready webview receives a complete snapshot; only one-time visual events such as treats, clean-save blinks, and fixed-bug trophies use the bounded queue. the webview owns transient animation and rendering state. nothing else crosses the boundary. esbuild produces two bundles: `dist/extension.js` (node/cjs) and `dist/webview.js` (browser/iife).

## where real sprite sheets plug in

everything visual goes through the `CatRenderer` interface in `media/sprites.ts`. game logic only ever requests a `Pose` (`sit`, `walk`, `run`, `sleep`, `wake`, `arch`, `stalk`, `pounce`, `carry`, `eat`, `proud`, `blinkFront`) — it knows nothing about frames.

`RectCat` is the placeholder. `SpriteSheet` is the real thing, already implemented:

```ts
new SpriteSheet(
  spriteUrl,          // webview uri of the PNG
  32, 32,             // frame width/height in the sheet
  {                   // named animations: row in the sheet, frame count, fps
    'idle-sit':  { row: 0, frames: 4, fps: 4 },
    'walk':      { row: 1, frames: 6, fps: 10 },
    // ...
  },
  {                   // pose -> animation name
    sit: 'idle-sit',
    walk: 'walk',
    // ... one entry per Pose
  }
);
```

to swap art in:

1. drop the PNG in `media/`, add it to `localResourceRoots`/html in `src/panel.ts` (or pass its uri through the `init` message)
2. in `media/world.ts`, replace `new RectCat(PALETTES[config.coat])` with a `SpriteSheet` instance
3. nothing else changes — the state machine, movement, and event handling are untouched

coats are palette swaps (`PALETTES` in `sprites.ts`). for sheet-based art, either ship one recolored sheet per coat or recolor at load time on an offscreen canvas; the seven palettes define the target colors.

## packaging

`vsce package` — `.vscodeignore` already excludes sources and ships only `dist/`, `media/*.svg`, and the manifest/readme.
