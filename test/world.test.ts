import assert from 'node:assert/strict';
import test from 'node:test';
import { WebviewStateSnapshot } from '../src/protocol';
import { World } from '../media/world';

interface WorldFacts {
  bugs: Map<string, { x: number }>;
  pendingBugs: Map<string, { readyAt: number }>;
  corpses: {
    kind: 'bug' | 'trophy';
    x: number;
    y: number;
    landed: boolean;
  }[];
  pile: { kind: 'bug' | 'trophy' }[];
  carrying: unknown;
  x: number;
  aggregate: { errors: number; warnings: number } | null;
  idleFlag: boolean;
  ciRed: boolean;
}

function snapshot(
  bugIds: readonly string[],
  options: { idle?: boolean; red?: boolean } = {}
): WebviewStateSnapshot {
  return {
    cat: { name: 'Poppy', coat: 'grey', personality: 'aloof' },
    diagnostics: {
      mode: 'individual',
      bugs: bugIds.map((id) => ({ id, severity: 'error' as const })),
      errors: bugIds.length,
      warnings: 0,
    },
    activity: { idle: options.idle ?? false },
    ci: { status: options.red ? 'red' : 'green' },
  };
}

function facts(world: World): WorldFacts {
  return world as unknown as WorldFacts;
}

function recordingCanvas(): {
  ctx: CanvasRenderingContext2D;
  fills: { color: string; x: number; y: number; width: number; height: number }[];
} {
  const fills: { color: string; x: number; y: number; width: number; height: number }[] = [];
  let fillStyle: string | CanvasGradient | CanvasPattern = '';
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: string | CanvasGradient | CanvasPattern) {
      fillStyle = value;
    },
    font: '',
    imageSmoothingEnabled: false,
    clearRect() {},
    fillRect(x: number, y: number, width: number, height: number) {
      fills.push({ color: String(fillStyle), x, y, width, height });
    },
    fillText() {},
    restore() {},
    save() {},
    scale() {},
    translate() {},
  } as unknown as CanvasRenderingContext2D;
  return { ctx, fills };
}

test('repeated snapshots are idempotent and update durable visual facts', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
  const current = snapshot(['one'], { idle: true, red: true });

  world.applySnapshot(current);
  const firstBug = facts(world).bugs.get('one');
  world.applySnapshot(current);

  assert.equal(facts(world).bugs.size, 1);
  assert.equal(facts(world).bugs.get('one'), firstBug);
  assert.equal(facts(world).corpses.length, 0);
  assert.equal(facts(world).idleFlag, true);
  assert.equal(facts(world).ciRed, true);
});

test('snapshot removal does not invent a trophy', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
  world.applySnapshot(snapshot(['one']));
  world.applySnapshot(snapshot([]));

  assert.equal(facts(world).bugs.size, 0);
  assert.equal(facts(world).corpses.length, 0);
});

test('later snapshot additions retain the stable-diagnostic visual delay', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
  world.applySnapshot(snapshot([]));
  world.applySnapshot(snapshot(['one']));

  assert.equal(facts(world).bugs.size, 0);
  assert.equal(facts(world).pendingBugs.size, 1);

  world.applySnapshot(snapshot([]));
  assert.equal(facts(world).pendingBugs.size, 0);
  assert.equal(facts(world).corpses.length, 0);
});

test('stale fixed event cannot remove a diagnostic that reappeared in current truth', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
  world.applySnapshot(snapshot(['one']));
  world.applySnapshot(snapshot([]));
  world.applySnapshot(snapshot(['one']));

  world.handle({ type: 'bugFixed', eventId: 1, id: 'one', severity: 'error' });

  assert.equal(facts(world).bugs.size, 0);
  assert.equal(facts(world).pendingBugs.size, 1);
  assert.equal(facts(world).corpses.length, 2);
});

test('snapshot-before-transient creates exactly one corpse and one trophy', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
  world.applySnapshot(snapshot(['one']));
  const originalX = facts(world).bugs.get('one')?.x;
  world.applySnapshot(snapshot([]));
  const fixed = { type: 'bugFixed' as const, eventId: 12, id: 'one', severity: 'error' as const };

  world.handle(fixed);
  world.handle(fixed);
  world.applySnapshot(snapshot([]));

  assert.equal(facts(world).bugs.size, 0);
  assert.equal(facts(world).corpses.length, 2);
  const corpse = facts(world).corpses.find((item) => item.kind === 'bug');
  const trophy = facts(world).corpses.find((item) => item.kind === 'trophy');
  assert.equal(corpse?.x, originalX);
  assert.equal(corpse?.landed, true);
  assert.equal(trophy?.landed, false);
});

test('the red dead bug is collected first and the trophy follows after landing', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'dramatic' });
  world.applySnapshot(snapshot(['one']));
  world.applySnapshot(snapshot([]));
  world.handle({ type: 'bugFixed', eventId: 44, id: 'one', severity: 'error' });

  const corpse = facts(world).corpses.find((item) => item.kind === 'bug');
  const trophy = facts(world).corpses.find((item) => item.kind === 'trophy');
  assert.ok(corpse);
  assert.ok(trophy);
  facts(world).x = corpse.x;
  world.update(1 / 60);

  assert.equal(facts(world).carrying, corpse);
  assert.equal(trophy.landed, false);

  facts(world).x = 200;
  world.update(1 / 60);
  for (let frame = 0; frame < 400 && facts(world).pile.length < 2; frame++) {
    world.update(1 / 60);
  }

  assert.deepEqual(
    facts(world).pile.map((item) => item.kind).sort(),
    ['bug', 'trophy']
  );
  for (let frame = 0; frame < 90; frame++) {
    world.update(1 / 60);
  }
  assert.ok(Math.abs(facts(world).x - 200) >= 36);

  const firstDraw = recordingCanvas();
  world.draw(firstDraw.ctx);
  assert.ok(firstDraw.fills.some(({ color }) => color === '#7e2a33'));

  world.applySnapshot(snapshot([], { idle: true }));
  for (let frame = 0; frame < 600; frame++) {
    world.update(1 / 60);
  }
  const laterDraw = recordingCanvas();
  world.draw(laterDraw.ctx);
  assert.ok(laterDraw.fills.some(({ color }) => color === '#7e2a33'));
  assert.deepEqual(
    facts(world).pile.map((item) => item.kind).sort(),
    ['bug', 'trophy']
  );
});

test('a fixed-bug trophy falls from above and cannot be carried before landing', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'dramatic' });
  world.applySnapshot(snapshot(['one']));
  world.applySnapshot(snapshot([]));
  world.handle({ type: 'bugFixed', eventId: 45, id: 'one', severity: 'error' });

  const trophy = facts(world).corpses.find((item) => item.kind === 'trophy');
  assert.ok(trophy);
  const corpseIndex = facts(world).corpses.findIndex((item) => item.kind === 'bug');
  facts(world).corpses.splice(corpseIndex, 1);
  trophy.x = 300;
  facts(world).x = 24;
  assert.equal(trophy.y, -10);
  assert.equal(trophy.landed, false);
  for (let frame = 0; frame < 10; frame++) {
    world.update(1 / 60);
  }
  assert.equal(facts(world).carrying, null);

  for (let frame = 0; frame < 80; frame++) {
    world.update(1 / 60);
  }
  assert.equal(trophy.landed, true);
  assert.equal(trophy.y, 106);

  facts(world).x = trophy.x;
  world.update(1 / 60);
  assert.equal(facts(world).carrying, trophy);
});

test('diagnostic removed during incubation cannot be resurrected by its stale deadline', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
  world.applySnapshot(snapshot([]));
  world.applySnapshot(snapshot(['one']));
  const pending = facts(world).pendingBugs.get('one');
  assert.ok(pending);
  pending.readyAt = 0;
  world.applySnapshot(snapshot([]));

  world.update(0.016);

  assert.equal(facts(world).bugs.size, 0);
  assert.equal(facts(world).pendingBugs.size, 0);
});

test('opening or recreating a panel with existing diagnostics creates bugs, not trophies', () => {
  for (let attempt = 0; attempt < 2; attempt++) {
    const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
    world.applySnapshot(snapshot(['one']));
    assert.equal(facts(world).bugs.size, 1);
    assert.equal(facts(world).corpses.length, 0);
  }
});

test('repeated snapshots during incubation preserve one pending deadline', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
  world.applySnapshot(snapshot([]));
  world.applySnapshot(snapshot(['one']));
  const pending = facts(world).pendingBugs.get('one');
  world.applySnapshot(snapshot(['one']));
  assert.equal(facts(world).pendingBugs.size, 1);
  assert.equal(facts(world).pendingBugs.get('one'), pending);
});

test('a surviving incubated diagnostic appears once and a changed diagnostic replaces it', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
  world.applySnapshot(snapshot([]));
  world.applySnapshot(snapshot(['old']));
  world.applySnapshot(snapshot(['new']));
  assert.equal(facts(world).pendingBugs.has('old'), false);
  const pending = facts(world).pendingBugs.get('new');
  assert.ok(pending);
  pending.readyAt = 0;

  world.update(0.016);
  world.update(0.016);

  assert.equal(facts(world).bugs.has('new'), true);
  assert.equal(facts(world).bugs.size, 1);
});

test('cat configuration snapshots replace renderer configuration immediately', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
  const beforeRenderer = (world as unknown as { renderer: unknown }).renderer;
  world.applySnapshot({
    ...snapshot([]),
    cat: { name: 'Mochi', coat: 'calico', personality: 'dramatic' },
  });
  assert.deepEqual(world.config, {
    name: 'Mochi',
    coat: 'calico',
    personality: 'dramatic',
  });
  assert.notEqual((world as unknown as { renderer: unknown }).renderer, beforeRenderer);
});

test('aggregate and individual snapshots reconcile across the visual threshold', () => {
  const world = new World({ name: 'Poppy', coat: 'grey', personality: 'aloof' });
  const aggregate: WebviewStateSnapshot = {
    ...snapshot([]),
    diagnostics: { mode: 'aggregate', errors: 20, warnings: 6 },
  };
  world.applySnapshot(snapshot(['one']));
  world.applySnapshot(aggregate);
  assert.deepEqual(facts(world).aggregate, { errors: 20, warnings: 6 });
  assert.equal(facts(world).bugs.size, 0);

  world.handle({ type: 'bugFixed', eventId: 30, id: 'fixed-in-aggregate', severity: 'warning' });
  world.applySnapshot(snapshot(['two']));

  assert.equal(facts(world).aggregate, null);
  assert.equal(facts(world).bugs.size, 1);
  assert.equal(facts(world).bugs.has('two'), true);
  assert.equal(facts(world).corpses.length, 2);
});
