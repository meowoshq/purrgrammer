import { Coat } from '../src/protocol';

// every pose the game logic can request. real sprite sheets map these to
// named animations; the placeholder draws rectangles for each.
export type Pose =
  | 'sit'
  | 'walk'
  | 'run'
  | 'sleep'
  | 'wake'
  | 'arch'
  | 'stalk'
  | 'pounce'
  | 'carry'
  | 'eat'
  | 'proud'
  | 'blinkFront';

export interface DrawOpts {
  blink?: number; // 0 open .. 1 closed
  breathe?: number; // 0..1 breathing cycle for sleep
  carrying?: 'bug' | 'trophy';
}

export interface CatRenderer {
  // x,y is the point between her front feet on the floor line. facing 1 = right.
  draw(
    ctx: CanvasRenderingContext2D,
    pose: Pose,
    t: number,
    x: number,
    y: number,
    facing: 1 | -1,
    opts?: DrawOpts
  ): void;
}

export interface Palette {
  body: string;
  shade: string;
  belly: string;
  collar: string;
  eye: string;
}

export const PALETTES: Record<Coat, Palette> = {
  grey: { body: '#8f9aa6', shade: '#6e7a87', belly: '#b8c0c9', collar: '#7c3aed', eye: '#e8b23a' },
  orange: { body: '#e0883a', shade: '#b5661f', belly: '#f2c9a0', collar: '#2563eb', eye: '#3f7a3a' },
  tabby: { body: '#a8794a', shade: '#7c5530', belly: '#d9bb92', collar: '#dc2626', eye: '#3f7a3a' },
  tuxedo: { body: '#2b2b31', shade: '#17171b', belly: '#f5f5f0', collar: '#dc2626', eye: '#e8b23a' },
  calico: { body: '#e7dfd2', shade: '#d08a3e', belly: '#f7f2e8', collar: '#0d9488', eye: '#3f7a3a' },
  void: { body: '#141419', shade: '#050507', belly: '#20202a', collar: '#7c3aed', eye: '#e8b23a' },
  white: { body: '#f2f2ee', shade: '#d8d8d2', belly: '#ffffff', collar: '#db2777', eye: '#4a7ab5' },
};

// ---------------------------------------------------------------------------
// SpriteSheet: real pixel art plugs in here. one PNG, rows of fixed-size
// frames, named animations as (row, frame count, fps). game logic only ever
// asks for a Pose, so swapping RectCat -> SpriteSheet touches nothing else.
// ---------------------------------------------------------------------------

export interface AnimationDef {
  row: number;
  frames: number;
  fps: number;
}

export class SpriteSheet implements CatRenderer {
  private readonly img = new Image();
  private loaded = false;

  constructor(
    url: string,
    private readonly frameW: number,
    private readonly frameH: number,
    private readonly animations: Record<string, AnimationDef>,
    private readonly poseMap: Record<Pose, string>,
    private readonly scale = 2
  ) {
    this.img.onload = () => {
      this.loaded = true;
    };
    this.img.src = url;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    pose: Pose,
    t: number,
    x: number,
    y: number,
    facing: 1 | -1
  ): void {
    if (!this.loaded) {
      return;
    }
    const anim = this.animations[this.poseMap[pose]];
    if (!anim) {
      return;
    }
    const frame = Math.floor(t * anim.fps) % anim.frames;
    const w = this.frameW * this.scale;
    const h = this.frameH * this.scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing, 1);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.img,
      frame * this.frameW,
      anim.row * this.frameH,
      this.frameW,
      this.frameH,
      -w / 2,
      -h,
      w,
      h
    );
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// RectCat: the placeholder. a cat-shaped arrangement of rectangles.
// she is aware this is beneath her.
// ---------------------------------------------------------------------------

const S = 2.4; // pixel scale

export class RectCat implements CatRenderer {
  constructor(private readonly p: Palette) {}

  draw(
    ctx: CanvasRenderingContext2D,
    pose: Pose,
    t: number,
    x: number,
    y: number,
    facing: 1 | -1,
    opts: DrawOpts = {}
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing, 1);
    const r = (px: number, py: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(px * S, py * S, w * S, h * S);
    };

    switch (pose) {
      case 'sleep':
        this.drawSleep(r, opts.breathe ?? 0);
        break;
      case 'arch':
        this.drawArch(r, t);
        break;
      case 'stalk':
        this.drawStalk(r, t);
        break;
      case 'pounce':
        this.drawPounce(r);
        break;
      case 'walk':
      case 'run':
      case 'carry':
        this.drawWalk(r, t, pose === 'run', pose === 'carry' ? opts.carrying : undefined);
        break;
      case 'blinkFront':
        this.drawFront(r, opts.blink ?? 0);
        break;
      case 'wake':
        ctx.translate(Math.sin(t * 40) * 1.5, 0);
        this.drawSit(r, 1, false);
        break;
      case 'eat':
        this.drawSit(r, 0, true);
        break;
      case 'proud':
        this.drawSit(r, 0, false, true);
        break;
      case 'sit':
        this.drawSit(r, opts.blink ?? 0, false);
        break;
    }
    ctx.restore();
  }

  // upright sit: haunches back, front legs straight, tail wrapped
  private drawSit(
    r: (x: number, y: number, w: number, h: number, c: string) => void,
    blink: number,
    headDown: boolean,
    proud = false
  ): void {
    const p = this.p;
    const lift = proud ? 2 : 0;
    r(-14, -6, 8, 3, p.shade); // tail wrapped around front
    r(-10, -16 - lift, 18, 16 + lift, p.body); // body
    r(-8, -7, 14, 4, p.belly); // chest
    const hy = (headDown ? -22 : -27) - lift;
    r(1, hy, 12, 11, p.body); // head
    r(2, hy - 4, 3, 4, p.shade); // ear back
    r(8, hy - 4, 3, 4, p.shade); // ear front
    r(3, hy + 9, 12, 2, p.collar); // collar
    if (blink < 0.9) {
      r(9, hy + 4, 2, Math.max(1, 2 * (1 - blink)), p.eye); // eye
    } else {
      r(9, hy + 5, 2, 1, p.shade); // closed
    }
    r(12, hy + 7, 1, 1, p.shade); // nose
    if (headDown) {
      r(10, -10, 4, 3, '#c9903b'); // treat at her feet, mid-crunch
    }
    if (proud) {
      // tail up: extremely pleased with herself
      r(-14, -20, 3, 14, p.shade);
    }
  }

  private drawWalk(
    r: (x: number, y: number, w: number, h: number, c: string) => void,
    t: number,
    running: boolean,
    carrying: DrawOpts['carrying']
  ): void {
    const p = this.p;
    const rate = running ? 22 : 10;
    const gait = Math.sin(t * rate);
    r(-17, -24, 3, 11, p.shade); // tail up behind
    r(-14, -16, 24, 11, p.body); // body
    r(-11, -8, 18, 3, p.belly); // belly
    // legs, alternating pairs
    r(-12, -5 + Math.max(0, gait) * 2, 3, 5, p.shade);
    r(-5, -5 + Math.max(0, -gait) * 2, 3, 5, p.shade);
    r(3, -5 + Math.max(0, -gait) * 2, 3, 5, p.shade);
    r(9, -5 + Math.max(0, gait) * 2, 3, 5, p.shade);
    r(6, -26, 12, 11, p.body); // head
    r(7, -30, 3, 4, p.shade); // ears
    r(13, -30, 3, 4, p.shade);
    r(7, -17, 11, 2, p.collar); // collar
    r(14, -22, 2, 2, p.eye); // eye
    r(17, -20, 1, 1, p.shade); // nose
    if (carrying === 'trophy') {
      r(17, -24, 7, 5, '#ffd60a'); // bright trophy from the fixed bug
      r(18, -25, 2, 1, '#fff176');
      r(19, -19, 3, 2, '#e0a800');
    } else if (carrying === 'bug') {
      r(17, -22, 6, 4, '#7e2a33'); // the original dead-bug delivery
      r(22, -21, 2, 1, '#3c1418');
    }
  }

  private drawStalk(
    r: (x: number, y: number, w: number, h: number, c: string) => void,
    t: number
  ): void {
    const p = this.p;
    const wig = Math.sin(t * 14) * 0.6; // butt wiggle
    r(-18, -10 + wig, 3, 8, p.shade); // tail low, twitching
    r(-14, -10, 26, 8, p.body); // body low to the ground
    r(-11, -4, 20, 2, p.belly);
    r(-12, -3, 3, 3, p.shade); // crouched legs
    r(8, -3, 3, 3, p.shade);
    r(8, -17, 12, 10, p.body); // head forward, low
    r(9, -21, 3, 4, p.shade);
    r(15, -21, 3, 4, p.shade);
    r(16, -14, 3, 2, p.eye); // locked on
  }

  private drawPounce(
    r: (x: number, y: number, w: number, h: number, c: string) => void
  ): void {
    const p = this.p;
    r(-20, -14, 3, 8, p.shade); // tail streaming behind
    r(-16, -12, 30, 8, p.body); // fully stretched
    r(-14, -4, 4, 4, p.shade); // back legs pushing
    r(10, -6, 4, 4, p.shade); // front paws out
    r(10, -19, 12, 10, p.body);
    r(11, -23, 3, 4, p.shade);
    r(17, -23, 3, 4, p.shade);
    r(18, -16, 2, 2, p.eye);
  }

  private drawArch(
    r: (x: number, y: number, w: number, h: number, c: string) => void,
    t: number
  ): void {
    const p = this.p;
    const bristle = Math.sin(t * 30) * 0.5;
    r(-14, -26 + bristle, 3, 12, p.shade); // tail bolt upright
    r(-12, -22, 24, 10, p.body); // arched back, up high
    // fur spikes along the spine
    r(-10, -25, 2, 3, p.shade);
    r(-4, -26, 2, 4, p.shade);
    r(2, -25, 2, 3, p.shade);
    r(8, -24, 2, 2, p.shade);
    r(-11, -12, 3, 12, p.shade); // stiff legs
    r(-3, -12, 3, 12, p.shade);
    r(5, -12, 3, 12, p.shade);
    r(9, -30, 11, 10, p.body); // head
    r(10, -34, 3, 4, p.shade);
    r(16, -34, 3, 4, p.shade);
    r(15, -27, 3, 2, p.eye); // wide eye
    r(10, -21, 10, 2, p.collar);
  }

  private drawSleep(
    r: (x: number, y: number, w: number, h: number, c: string) => void,
    breathe: number
  ): void {
    const p = this.p;
    const rise = breathe * 1.2;
    r(-14, -8 - rise, 28, 8 + rise, p.body); // loaf
    r(-14, -4, 20, 3, p.shade); // tail wrapped over the front
    r(2, -12 - rise, 11, 8, p.body); // head tucked
    r(3, -15 - rise, 3, 3, p.shade); // one ear still on duty
    r(9, -15 - rise, 3, 3, p.shade);
    r(9, -8 - rise, 2, 1, p.shade); // eyes shut
  }

  // facing the camera for the clean-save slow blink
  private drawFront(
    r: (x: number, y: number, w: number, h: number, c: string) => void,
    blink: number
  ): void {
    const p = this.p;
    r(-10, -16, 20, 16, p.body); // seated body, front-on
    r(-6, -10, 12, 8, p.belly);
    r(-8, -28, 16, 13, p.body); // head, looking at you
    r(-8, -32, 4, 4, p.shade); // ears
    r(4, -32, 4, 4, p.shade);
    r(-7, -16, 14, 2, p.collar);
    const eyeH = Math.max(1, Math.round(3 * (1 - blink)));
    r(-5, -23, 3, eyeH, p.eye);
    r(2, -23, 3, eyeH, p.eye);
    r(-1, -19, 2, 1, p.shade); // nose
  }
}
