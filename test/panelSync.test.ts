import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HostToWebview,
  CiStatus,
  WebviewStateSnapshot,
} from '../src/protocol';
import {
  MAX_QUEUED_TREATS,
  MAX_QUEUED_TROPHIES,
  PanelDeliveryCoordinator,
  PanelStateProjection,
} from '../src/state/panelSync';
import { createInitialState } from '../src/state/model';
import { SynchronousExtensionStateStore } from '../src/state/store';

function snapshot(
  name: string,
  idle = false,
  ciStatus: CiStatus = 'disabled'
): WebviewStateSnapshot {
  return {
    cat: { name, coat: 'grey', personality: 'aloof' },
    diagnostics: { mode: 'individual', bugs: [], errors: 0, warnings: 0 },
    activity: { idle },
    ci: { status: ciStatus },
  };
}

test('ready sends the latest snapshot before queued transient events', () => {
  const messages: HostToWebview[] = [];
  const coordinator = new PanelDeliveryCoordinator(snapshot('first'), (message) => {
    messages.push(message);
  });
  coordinator.sendTransient({ type: 'treat' });
  coordinator.setSnapshot(snapshot('latest', true));
  coordinator.sendTransient({ type: 'cleanSave' });

  coordinator.markReady();

  assert.deepEqual(messages.map((message) => message.type), [
    'stateSnapshot',
    'treat',
    'cleanSave',
  ]);
  const first = messages[0];
  assert.equal(first.type, 'stateSnapshot');
  if (first.type === 'stateSnapshot') {
    assert.equal(first.snapshot.cat.name, 'latest');
    assert.equal(first.snapshot.activity.idle, true);
  }
});

test('hundreds of pre-ready durable changes collapse to current truth', () => {
  const messages: HostToWebview[] = [];
  const coordinator = new PanelDeliveryCoordinator(snapshot('0'), (message) => {
    messages.push(message);
  });
  for (let index = 1; index <= 250; index++) {
    coordinator.setSnapshot(snapshot(String(index), index % 2 === 0));
  }

  coordinator.markReady();

  assert.equal(messages.length, 1);
  const message = messages[0];
  assert.equal(message.type, 'stateSnapshot');
  if (message.type === 'stateSnapshot') {
    assert.equal(message.snapshot.cat.name, '250');
    assert.equal(message.snapshot.activity.idle, true);
  }
});

test('queue coalesces clean saves and independently bounds treats and trophies', () => {
  const messages: HostToWebview[] = [];
  const coordinator = new PanelDeliveryCoordinator(snapshot('Poppy'), (message) => {
    messages.push(message);
  });
  for (let index = 0; index < 50; index++) {
    coordinator.sendTransient({ type: 'cleanSave' });
  }
  for (let index = 0; index < MAX_QUEUED_TREATS + 5; index++) {
    coordinator.sendTransient({ type: 'treat' });
  }
  for (let index = 0; index < MAX_QUEUED_TROPHIES + 5; index++) {
    coordinator.sendTransient({
      type: 'bugFixed',
      eventId: index,
      id: String(index),
      severity: 'error',
    });
  }

  coordinator.markReady();

  assert.equal(messages.filter((message) => message.type === 'cleanSave').length, 1);
  assert.equal(messages.filter((message) => message.type === 'treat').length, MAX_QUEUED_TREATS);
  assert.equal(
    messages.filter((message) => message.type === 'bugFixed').length,
    MAX_QUEUED_TROPHIES
  );
  assert.equal(messages[0].type, 'stateSnapshot');
  const trophies = messages.filter((message) => message.type === 'bugFixed');
  if (trophies[0]?.type === 'bugFixed') {
    assert.equal(trophies[0].id, '5');
  }
});

test('queue ignores a duplicate trophy event without reordering retained events', () => {
  const messages: HostToWebview[] = [];
  const coordinator = new PanelDeliveryCoordinator(snapshot('Poppy'), (message) => {
    messages.push(message);
  });
  const fixed = { type: 'bugFixed' as const, eventId: 7, id: 'bug', severity: 'error' as const };
  coordinator.sendTransient({ type: 'treat' });
  coordinator.sendTransient(fixed);
  coordinator.sendTransient(fixed);
  coordinator.sendTransient({ type: 'cleanSave' });
  coordinator.markReady();

  assert.deepEqual(messages.map((message) => message.type), [
    'stateSnapshot',
    'treat',
    'bugFixed',
    'cleanSave',
  ]);
});

test('reopening reconstructs durable state without replaying delivered events', () => {
  const messages: HostToWebview[] = [];
  const coordinator = new PanelDeliveryCoordinator(snapshot('Poppy'), (message) => {
    messages.push(message);
  });
  coordinator.markReady();
  coordinator.sendTransient({ type: 'treat' });
  coordinator.markNotReady();
  coordinator.setSnapshot(snapshot('Mochi', true, 'red'));
  coordinator.markReady();

  assert.deepEqual(messages.map((message) => message.type), [
    'stateSnapshot',
    'treat',
    'stateSnapshot',
  ]);
  const reopened = messages[2];
  assert.equal(reopened.type, 'stateSnapshot');
  if (reopened.type === 'stateSnapshot') {
    assert.equal(reopened.snapshot.cat.name, 'Mochi');
    assert.equal(reopened.snapshot.activity.idle, true);
    assert.equal(reopened.snapshot.ci.status, 'red');
  }
});

test('timestamp-only activity changes do not send a snapshot but idle transitions do', () => {
  const messages: HostToWebview[] = [];
  const store = new SynchronousExtensionStateStore(createInitialState(0));
  const coordinator = new PanelDeliveryCoordinator(snapshot('Poppy'), (message) => {
    messages.push(message);
  });
  const projection = new PanelStateProjection(store, () => snapshot('Poppy').cat, coordinator);
  coordinator.markReady();

  store.setActivity({ idle: false, lastActivityAt: 100 });
  assert.equal(messages.length, 1);

  store.setActivity({ idle: true, lastActivityAt: 100 });
  assert.equal(messages.length, 2);
  const idle = messages[1];
  assert.equal(idle.type, 'stateSnapshot');
  if (idle.type === 'stateSnapshot') {
    assert.equal(idle.snapshot.activity.idle, true);
  }
  projection.dispose();
});

test('cat refresh updates an already-ready webview immediately', () => {
  const messages: HostToWebview[] = [];
  const store = new SynchronousExtensionStateStore(createInitialState(0));
  let cat = snapshot('Poppy').cat;
  const coordinator = new PanelDeliveryCoordinator(
    selectSnapshot(store, cat),
    (message) => messages.push(message)
  );
  const projection = new PanelStateProjection(store, () => cat, coordinator);
  coordinator.markReady();
  cat = { name: 'Mochi', coat: 'calico', personality: 'dramatic' };

  projection.refreshCat();

  assert.equal(messages.length, 2);
  const changed = messages[1];
  assert.equal(changed.type, 'stateSnapshot');
  if (changed.type === 'stateSnapshot') {
    assert.deepEqual(changed.snapshot.cat, cat);
  }
  projection.dispose();
});

test('disposing and recreating panel projections does not retain duplicate subscriptions', () => {
  const messages: HostToWebview[] = [];
  const store = new SynchronousExtensionStateStore(createInitialState(0));
  const coordinator = new PanelDeliveryCoordinator(snapshot('Poppy'), (message) => {
    messages.push(message);
  });
  const first = new PanelStateProjection(store, () => snapshot('Poppy').cat, coordinator);
  coordinator.markReady();
  first.dispose();
  first.dispose();
  const second = new PanelStateProjection(store, () => snapshot('Poppy').cat, coordinator);

  store.setCiStatus('red');
  assert.equal(messages.filter((message) => message.type === 'stateSnapshot').length, 2);

  second.dispose();
  store.setCiStatus('green');
  assert.equal(messages.filter((message) => message.type === 'stateSnapshot').length, 2);
});

function selectSnapshot(
  store: SynchronousExtensionStateStore,
  cat: WebviewStateSnapshot['cat']
): WebviewStateSnapshot {
  const state = store.getState();
  return {
    cat,
    diagnostics: { mode: 'individual', bugs: [], errors: 0, warnings: 0 },
    activity: { idle: state.activity.idle },
    ci: { status: state.ci.status },
  };
}
