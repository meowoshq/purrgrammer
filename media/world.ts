import { CatConfig, HostToWebview, Mood, Severity } from '../src/protocol';
import { CatRenderer, PALETTES, Pose, RectCat } from './sprites';

const WALK = 55; // px/s
const STALK = 38;
const RUN = 300;
const FLOOR_PAD = 14;
const ARRIVE = 6;

type CatState = 'purr' | 'sleep' | 'zoomies' | 'trophy' | 'hunt' | 'claws';

// priority order: higher interrupts lower
const RANK: Record<CatState, number> = {
  purr: 0,
  sleep: 1,
  zoomies: 2,
  trophy: 3,
  hunt: 4,
  claws: 5,
};

interface LiveBug {
  id: string;
  severity: Severity;
  x: number;
  dir: 1 | -1;
  speed: number;
  pauseT: number;
  scootT: number;
}

interface DeadBug {
  severity: Severity;
  x: number;
}

interface Treat {
  x: number;
  y: number;
  landed: boolean;
}

type Overlay =
  | { kind: 'blink'; t: number } // clean save: one slow blink at the camera
  | { kind: 'eat'; t: number }
  | { kind: 'happy'; t: number };

export class World {
  private renderer: CatRenderer;

  // arena
  w = 400;
  h = 120;

  // entities
  private readonly bugs = new Map<string, LiveBug>();
  private corpses: DeadBug[] = []; // dead where fixed, awaiting delivery
  private readonly pile: DeadBug[] = []; // delivered trophies, persist for session
  private aggregate: { errors: number; warnings: number } | null = null;
  private treats: Treat[] = [];

  // external facts
  private ciRed = false;
  private idleFlag = false;

  // cat
  private x = 120;
  private facing: 1 | -1 = 1;
  private state: CatState = 'purr';
  private stateT = 0;
  private overlay: Overlay | null = null;

  // purr behaviour
  private purrT = 0;
  private purrMoving = false;
  private purrTarget = 0;

  // sleep
  private sleepPhase: 'settle' | 'asleep' | 'wake' | 'relocate' | 'done' = 'settle';
  private sleepTarget = 0;
  private phaseT = 0;

  // trophy
  private trophyPhase: 'fetch' | 'carry' | 'proud' = 'fetch';
  private carrying: DeadBug | null = null;

  // zoomies
  private zoomT = 0;
  private zoomDir: 1 | -1 = 1;

  // hunting
  private pounceT = 0;
  private pouncing = 0;

  private time = 0;

  constructor(public config: CatConfig) {
    this.renderer = new RectCat(PALETTES[config.coat]);
  }

  setConfig(config: CatConfig): void {
    this.config = config;
    this.renderer = new RectCat(PALETTES[config.coat]);
  }

  setSize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    // corpses are fetch targets; one stranded off-panel would trap her forever
    const clamp = (x: number) => Math.min(Math.max(x, 10), Math.max(10, w - 10));
    for (const corpse of this.corpses) {
      corpse.x = clamp(corpse.x);
    }
  }

  // aloof cats notice things one beat late. dramatic cats were already watching.
  reactionDelayMs(): number {
    switch (this.config.personality) {
      case 'dramatic':
        return 0;
      case 'feral':
        return 40;
      case 'anxious':
        return 150;
      case 'aloof':
        return 900;
    }
  }

  handle(msg: HostToWebview): void {
    switch (msg.type) {
      case 'active':
        this.idleFlag = false;
        break;
      case 'idle':
        this.idleFlag = true;
        break;
      case 'bugSpawned':
        if (!this.bugs.has(msg.id)) {
          this.bugs.set(msg.id, this.makeBug(msg.id, msg.severity));
        }
        break;
      case 'bugFixed': {
        const bug = this.bugs.get(msg.id);
        if (bug) {
          this.bugs.delete(msg.id);
          this.corpses.push({ severity: bug.severity, x: bug.x });
        }
        break;
      }
      case 'bugsAggregate':
        this.bugs.clear();
        this.aggregate = { errors: msg.errors, warnings: msg.warnings };
        break;
      case 'bugsSync':
        this.aggregate = null;
        this.bugs.clear();
        for (const b of msg.bugs) {
          this.bugs.set(b.id, this.makeBug(b.id, b.severity));
        }
        break;
      case 'treat':
        this.treats.push({ x: 30 + Math.random() * Math.max(40, this.w - 60), y: -10, landed: false });
        break;
      case 'cleanSave':
        if (this.state !== 'claws') {
          this.overlay = { kind: 'blink', t: 0 };
        }
        break;
      case 'ciRed':
        this.ciRed = true;
        break;
      case 'ciGreen':
        this.ciRed = false;
        break;
      case 'init':
      case 'visibility':
        break; // handled by the bootstrap layer
    }
  }

  private makeBug(id: string, severity: Severity): LiveBug {
    // warnings are smaller and slower. errors have somewhere to be.
    const speed = severity === 'error' ? 26 + Math.random() * 18 : 10 + Math.random() * 8;
    return {
      id,
      severity,
      x: 20 + Math.random() * Math.max(40, this.w - 40),
      dir: Math.random() < 0.5 ? -1 : 1,
      speed,
      pauseT: 0,
      scootT: 0,
    };
  }

  private bugCount(): number {
    return this.aggregate ? this.aggregate.errors + this.aggregate.warnings : this.bugs.size;
  }

  mood(): Mood {
    if (this.ciRed) {
      return 'Claws Out';
    }
    if (this.state === 'zoomies') {
      return 'Zoomies';
    }
    if (this.state === 'sleep' && this.sleepPhase === 'asleep') {
      return 'Nap Mode';
    }
    const n = this.bugCount();
    if (n > 10) {
      return 'Hairball';
    }
    if (n > 0) {
      return 'Hissing';
    }
    return 'Purring';
  }

  // -------------------------------------------------------------------------

  update(dt: number): void {
    this.time += dt;
    this.stateT += dt;
    this.phaseT += dt;
    if (this.zoomT > 0 && this.state !== 'zoomies') {
      this.zoomT = Math.max(0, this.zoomT - dt);
    }

    this.updateBugs(dt);
    this.updateTreats(dt);

    // overlays freeze locomotion briefly (never during claws out)
    if (this.overlay && this.state !== 'claws') {
      this.overlay.t += dt;
      const duration = this.overlay.kind === 'blink' ? 1.5 : this.overlay.kind === 'eat' ? 0.9 : 0.6;
      if (this.overlay.t >= duration) {
        if (this.overlay.kind === 'eat') {
          this.overlay = { kind: 'happy', t: 0 };
          this.maybeZoomies();
        } else {
          this.overlay = null;
        }
      }
      return;
    }
    this.overlay = null; // claws out cancels any overlay

    const desired = this.desired();
    if (desired !== this.state) {
      const interrupting = RANK[desired] > RANK[this.state];
      if (interrupting || !this.leaveBlocked()) {
        this.transition(desired);
      }
    }

    switch (this.state) {
      case 'claws':
        this.updateClaws(dt);
        break;
      case 'hunt':
        this.updateHunt(dt);
        break;
      case 'trophy':
        this.updateTrophy(dt);
        break;
      case 'zoomies':
        this.updateZoomies(dt);
        break;
      case 'sleep':
        this.updateSleep(dt);
        break;
      case 'purr':
        this.updatePurr(dt);
        break;
    }
  }

  private desired(): CatState {
    if (this.ciRed) {
      return 'claws';
    }
    if (this.bugCount() > 0) {
      return 'hunt';
    }
    if (this.corpses.length > 0 || this.carrying) {
      return 'trophy';
    }
    if (this.zoomT > 0) {
      return 'zoomies';
    }
    // stay "asleep" through the wake/relocate animation even once activity resumes
    if (this.idleFlag || (this.state === 'sleep' && this.sleepPhase !== 'done')) {
      return 'sleep';
    }
    return 'purr';
  }

  // some states finish on their own terms before a lower-priority one takes over
  private leaveBlocked(): boolean {
    if (this.state === 'sleep') {
      return this.sleepPhase !== 'done';
    }
    if (this.state === 'trophy') {
      return this.trophyPhase === 'proud' && this.stateT < 3;
    }
    return false;
  }

  private transition(next: CatState): void {
    if (this.state === 'trophy' && this.carrying) {
      // interrupted mid-delivery: drop it, come back for it later
      this.corpses.unshift({ ...this.carrying, x: this.x });
      this.carrying = null;
    }
    this.state = next;
    this.stateT = 0;
    this.phaseT = 0;
    switch (next) {
      case 'sleep':
        this.sleepPhase = 'settle';
        this.sleepTarget = this.x < this.w / 2 ? this.w * 0.18 : this.w * 0.82;
        break;
      case 'trophy':
        this.trophyPhase = 'fetch';
        break;
      case 'zoomies':
        this.zoomDir = this.facing;
        break;
      case 'purr':
        this.purrT = 0.5;
        this.purrMoving = false;
        break;
      case 'claws':
      case 'hunt':
        break;
    }
  }

  // move toward tx, return true on arrival
  private seek(tx: number, speed: number, dt: number): boolean {
    const dx = tx - this.x;
    if (Math.abs(dx) <= ARRIVE) {
      return true;
    }
    this.facing = dx > 0 ? 1 : -1;
    this.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
    return false;
  }

  private clampX(margin = 24): void {
    this.x = Math.min(Math.max(this.x, margin), Math.max(margin, this.w - margin));
  }

  // ------------------------------------------------------------ states

  private updateClaws(dt: number): void {
    // to the nearest edge, back arched, until the pipeline is green again
    const edge = this.x < this.w / 2 ? 28 : this.w - 28;
    if (this.seek(edge, RUN * 0.8, dt)) {
      this.facing = this.x < this.w / 2 ? 1 : -1; // glare inward
    }
  }

  private nearestBugX(): number {
    if (this.aggregate) {
      return this.w * 0.75; // the swarm loiters stage right
    }
    let best = this.x;
    let bestDist = Infinity;
    for (const bug of this.bugs.values()) {
      const d = Math.abs(bug.x - this.x);
      if (d < bestDist) {
        bestDist = d;
        best = bug.x;
      }
    }
    return best;
  }

  // a landed treat gets eaten from purr or hunt; claws out is above snacks
  private tryTreat(dt: number): boolean {
    const treat = this.treats.find((t) => t.landed);
    if (!treat) {
      return false;
    }
    if (this.seek(treat.x, WALK * 1.4, dt)) {
      this.treats = this.treats.filter((t) => t !== treat);
      this.overlay = { kind: 'eat', t: 0 };
    }
    return true;
  }

  private updateHunt(dt: number): void {
    if (this.tryTreat(dt)) {
      return;
    }
    const target = this.nearestBugX();
    const dist = Math.abs(target - this.x);

    if (this.pouncing > 0) {
      this.pouncing -= dt;
      this.x += this.facing * RUN * 0.7 * dt;
      this.clampX();
      if (this.pouncing <= 0) {
        this.batNearbyBugs();
        this.pounceT = 0.8 + Math.random() * 1.6;
      }
      return;
    }

    if (dist > 46) {
      this.seek(target, STALK, dt);
      return;
    }

    // in range: coil, then pounce. the bat accomplishes nothing. she knows.
    this.facing = target > this.x ? 1 : -1;
    this.pounceT -= dt;
    if (this.pounceT <= 0) {
      this.pouncing = 0.35;
    }
  }

  private batNearbyBugs(): void {
    for (const bug of this.bugs.values()) {
      if (Math.abs(bug.x - this.x) < 30) {
        bug.dir = (bug.x >= this.x ? 1 : -1) as 1 | -1;
        bug.scootT = 0.8; // it scurries. it is fine. nothing was accomplished.
        bug.pauseT = 0;
      }
    }
  }

  private updateTrophy(dt: number): void {
    // a backlog past 3 corpses is embarrassing. she picks up the pace.
    const rush = this.corpses.length > 3 ? 2 : 1;
    if (this.trophyPhase === 'fetch') {
      if (this.corpses.length === 0) {
        this.trophyPhase = 'proud';
        this.stateT = 0;
        return;
      }
      // nearest corpse first, not oldest — she optimizes her commute
      let idx = 0;
      let best = Infinity;
      for (let i = 0; i < this.corpses.length; i++) {
        const d = Math.abs(this.corpses[i].x - this.x);
        if (d < best) {
          best = d;
          idx = i;
        }
      }
      if (this.seek(this.corpses[idx].x, WALK * 1.2 * rush, dt)) {
        this.carrying = this.corpses.splice(idx, 1)[0] ?? null;
        this.trophyPhase = 'carry';
      }
      return;
    }
    if (this.trophyPhase === 'carry') {
      const drop = this.pileX(this.pile.length);
      if (this.seek(drop, WALK * rush, dt) && this.carrying) {
        this.pile.push({ ...this.carrying, x: drop });
        this.carrying = null;
        if (this.corpses.length > 0) {
          this.trophyPhase = 'fetch';
        } else {
          this.trophyPhase = 'proud';
          this.stateT = 0;
          this.facing = 1;
        }
      }
      return;
    }
    // proud: sit by the pile. look at what she has provided.
  }

  private pileX(index: number): number {
    const center = this.w / 2;
    const offset = Math.ceil(index / 2) * 9 * (index % 2 === 0 ? 1 : -1);
    return center + offset;
  }

  private updateZoomies(dt: number): void {
    this.zoomT -= dt;
    this.x += this.zoomDir * RUN * dt;
    this.facing = this.zoomDir;
    if (this.x < 24 || this.x > this.w - 24) {
      this.zoomDir = (this.zoomDir === 1 ? -1 : 1) as 1 | -1;
      this.clampX();
    }
  }

  private maybeZoomies(): void {
    const chance =
      this.config.personality === 'feral'
        ? 0.6
        : this.config.personality === 'dramatic'
          ? 0.45
          : 0.25;
    if (Math.random() < chance) {
      this.zoomT = 2.5;
    }
  }

  private updateSleep(dt: number): void {
    switch (this.sleepPhase) {
      case 'settle':
        if (!this.idleFlag) {
          this.sleepPhase = 'done'; // never actually fell asleep
          return;
        }
        if (this.seek(this.sleepTarget, WALK * 0.7, dt)) {
          this.sleepPhase = 'asleep';
          this.phaseT = 0;
        }
        return;
      case 'asleep':
        if (!this.idleFlag) {
          this.sleepPhase = 'wake'; // annoyed. visibly.
          this.phaseT = 0;
        }
        return;
      case 'wake':
        if (this.phaseT >= 1.1) {
          this.sleepPhase = 'relocate';
          this.sleepTarget = this.x < this.w / 2 ? this.w * 0.65 : this.w * 0.35;
        }
        return;
      case 'relocate':
        // pointedly moves somewhere else, as commentary
        if (this.seek(this.sleepTarget, WALK, dt)) {
          this.sleepPhase = 'done';
        }
        return;
      case 'done':
        return;
    }
  }

  private updatePurr(dt: number): void {
    // treats outrank ambience
    if (this.tryTreat(dt)) {
      return;
    }

    if (this.purrMoving) {
      if (this.seek(this.purrTarget, WALK, dt)) {
        this.purrMoving = false;
        this.purrT = 2 + Math.random() * 5;
      }
      return;
    }

    this.purrT -= dt;
    if (this.purrT <= 0) {
      const roll = Math.random();
      if (roll < 0.45) {
        this.purrMoving = true;
        this.purrTarget = 30 + Math.random() * Math.max(40, this.w - 60);
      } else if (roll < 0.7) {
        this.facing = Math.random() < 0.5 ? -1 : 1; // watches something you can't see
        this.purrT = 3 + Math.random() * 4;
      } else if (roll < 0.85) {
        this.overlay = { kind: 'blink', t: 0.6 }; // ambient half-blink
        this.purrT = 4 + Math.random() * 5;
      } else {
        this.purrT = 3 + Math.random() * 4; // sits. exists. judges.
      }
    }
  }

  // ------------------------------------------------------------ entities

  private updateBugs(dt: number): void {
    const rightEdge = this.w;
    for (const bug of this.bugs.values()) {
      if (bug.scootT > 0) {
        bug.scootT -= dt;
        bug.x += bug.dir * bug.speed * 5 * dt;
      } else if (bug.pauseT > 0) {
        bug.pauseT -= dt;
      } else {
        bug.x += bug.dir * bug.speed * dt;
        if (Math.random() < dt * 0.4) {
          bug.pauseT = 0.4 + Math.random() * 1.2;
        }
        if (Math.random() < dt * 0.15) {
          bug.dir = (bug.dir === 1 ? -1 : 1) as 1 | -1;
        }
      }
      if (bug.x < 10) {
        bug.x = 10;
        bug.dir = 1;
      }
      if (bug.x > rightEdge - 10) {
        bug.x = rightEdge - 10;
        bug.dir = -1;
      }
    }
  }

  private updateTreats(dt: number): void {
    for (const treat of this.treats) {
      if (!treat.landed) {
        treat.y += 140 * dt;
        if (treat.y >= this.floorY()) {
          treat.y = this.floorY();
          treat.landed = true;
        }
      }
    }
  }

  private floorY(): number {
    return this.h - FLOOR_PAD;
  }

  // ------------------------------------------------------------ drawing

  draw(ctx: CanvasRenderingContext2D): void {
    const floor = this.floorY();
    ctx.clearRect(0, 0, this.w, this.h);

    // floor line
    ctx.fillStyle = 'rgba(128, 128, 128, 0.25)';
    ctx.fillRect(0, floor + 1, this.w, 1);

    this.drawPile(ctx, floor);
    this.drawBugs(ctx, floor);
    this.drawTreats(ctx);
    this.drawCat(ctx, floor);
  }

  private drawCat(ctx: CanvasRenderingContext2D, floor: number): void {
    let pose: Pose;
    let opts: { blink?: number; breathe?: number } | undefined;
    let facing = this.facing;

    if (this.overlay?.kind === 'blink' && this.state !== 'claws') {
      pose = 'blinkFront';
      // eased slow blink: closed at the midpoint
      const phase = Math.min(1, this.overlay.t / 1.5);
      opts = { blink: Math.sin(phase * Math.PI) };
      facing = 1;
    } else if (this.overlay?.kind === 'eat') {
      pose = 'eat';
    } else if (this.overlay?.kind === 'happy') {
      pose = 'proud';
    } else {
      switch (this.state) {
        case 'claws':
          pose = 'arch';
          break;
        case 'hunt':
          if (this.treats.some((t) => t.landed)) {
            pose = 'walk';
          } else {
            pose = this.pouncing > 0 ? 'pounce' : 'stalk';
          }
          break;
        case 'trophy':
          pose = this.trophyPhase === 'carry' ? 'carry' : this.trophyPhase === 'proud' ? 'proud' : 'walk';
          break;
        case 'zoomies':
          pose = 'run';
          break;
        case 'sleep':
          if (this.sleepPhase === 'asleep') {
            pose = 'sleep';
            opts = { breathe: (Math.sin(this.phaseT * 1.6) + 1) / 2 };
          } else if (this.sleepPhase === 'wake') {
            pose = 'wake';
          } else {
            pose = 'walk';
          }
          break;
        case 'purr':
        default:
          pose = this.purrMoving || this.treats.some((t) => t.landed) ? 'walk' : 'sit';
          break;
      }
    }

    this.renderer.draw(ctx, pose, this.time, this.x, floor, facing, opts);

    if (this.state === 'sleep' && this.sleepPhase === 'asleep') {
      ctx.fillStyle = 'rgba(150, 150, 160, 0.7)';
      ctx.font = '10px monospace';
      const bob = Math.sin(this.phaseT * 1.6) * 2;
      ctx.fillText('z', this.x + 24, floor - 34 + bob);
      ctx.fillText('z', this.x + 32, floor - 44 - bob);
    }
  }

  private drawBugs(ctx: CanvasRenderingContext2D, floor: number): void {
    for (const bug of this.bugs.values()) {
      const err = bug.severity === 'error';
      const w = err ? 9 : 6;
      const h = err ? 6 : 4;
      const jig = bug.pauseT > 0 ? 0 : Math.sin((this.time + bug.x) * 18) * 0.8;
      ctx.fillStyle = err ? '#b3382f' : '#c99a2e';
      ctx.fillRect(bug.x - w / 2, floor - h + jig * 0, w, h);
      // legs
      ctx.fillStyle = err ? '#6e1f1a' : '#7c5e1c';
      ctx.fillRect(bug.x - w / 2 - 1, floor - 1 + (jig > 0 ? 0 : -1), 2, 2);
      ctx.fillRect(bug.x + w / 2 - 1, floor - 1 + (jig > 0 ? -1 : 0), 2, 2);
    }

    if (this.aggregate) {
      const n = this.aggregate.errors + this.aggregate.warnings;
      const cx = this.w * 0.75;
      ctx.fillStyle = '#b3382f';
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + this.time * (i % 3 === 0 ? 1.2 : -0.9);
        const rx = 18 + (i % 4) * 4;
        ctx.fillRect(cx + Math.cos(a) * rx, floor - 6 - Math.abs(Math.sin(a)) * 14, 3, 3);
      }
      ctx.fillStyle = 'rgba(160, 160, 170, 0.8)';
      ctx.font = '10px monospace';
      ctx.fillText(`${n} bugs. i am not counting them individually.`, Math.max(6, cx - 120), floor - 34);
    }
  }

  private drawPile(ctx: CanvasRenderingContext2D, floor: number): void {
    for (const [i, corpse] of this.pile.entries()) {
      const err = corpse.severity === 'error';
      const w = err ? 9 : 6;
      const h = err ? 5 : 3;
      const stack = Math.floor(i / 6) * (h + 1); // pile grows upward, eventually
      ctx.fillStyle = err ? '#7e2a33' : '#8a7030';
      ctx.fillRect(corpse.x - w / 2, floor - h - stack, w, h);
      // little legs up. it is very dead.
      ctx.fillStyle = '#3c3c40';
      ctx.fillRect(corpse.x - 2, floor - h - stack - 2, 1, 2);
      ctx.fillRect(corpse.x + 1, floor - h - stack - 2, 1, 2);
    }
    // corpses awaiting delivery
    for (const corpse of this.corpses) {
      const err = corpse.severity === 'error';
      ctx.fillStyle = err ? '#7e2a33' : '#8a7030';
      ctx.fillRect(corpse.x - 4, floor - 4, err ? 9 : 6, err ? 5 : 3);
    }
  }

  private drawTreats(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#c9903b';
    for (const treat of this.treats) {
      ctx.fillRect(treat.x - 3, treat.y - 4, 6, 4);
    }
  }
}
