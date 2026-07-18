import { HostToWebview, Mood, WebviewToHost } from '../src/protocol';
import { World } from './world';

declare function acquireVsCodeApi(): {
  postMessage(msg: WebviewToHost): void;
};

const vscode = acquireVsCodeApi();

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

let world: World | null = null;
let visible = true;
let rafHandle = 0;
let running = false;
let lastTs = 0;
let lastMood: Mood | null = null;

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0 || h === 0) {
    return;
  }
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  if (world) {
    world.setSize(w, h);
  }
}

new ResizeObserver(resize).observe(canvas);

function frame(ts: number): void {
  if (!running) {
    return;
  }
  const dt = Math.min(0.1, (ts - lastTs) / 1000);
  lastTs = ts;
  if (world) {
    world.update(dt);
    world.draw(ctx);
    const mood = world.mood();
    if (mood !== lastMood) {
      lastMood = mood;
      vscode.postMessage({ type: 'mood', mood });
    }
  }
  rafHandle = requestAnimationFrame(frame);
}

function start(): void {
  if (running) {
    return;
  }
  running = true;
  lastTs = performance.now();
  rafHandle = requestAnimationFrame(frame);
}

function stop(): void {
  running = false;
  cancelAnimationFrame(rafHandle);
}

window.addEventListener('message', (event: MessageEvent<HostToWebview>) => {
  const msg = event.data;
  switch (msg.type) {
    case 'init':
      if (world) {
        world.setConfig(msg.cat);
      } else {
        world = new World(msg.cat);
        resize();
      }
      if (visible) {
        start();
      }
      return;
    case 'visibility':
      visible = msg.visible;
      if (visible) {
        start();
      } else {
        stop(); // she keeps existing. she just stops performing.
      }
      return;
    default: {
      const w = world;
      if (!w) {
        return;
      }
      // full state syncs apply immediately; reactions arrive on her schedule
      if (msg.type === 'bugsSync' || msg.type === 'bugsAggregate') {
        w.handle(msg);
      } else {
        const delay = w.reactionDelayMs();
        if (delay === 0) {
          w.handle(msg);
        } else {
          setTimeout(() => w.handle(msg), delay);
        }
      }
    }
  }
});

vscode.postMessage({ type: 'ready' });
