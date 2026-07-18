import assert from 'node:assert/strict';
import test from 'node:test';
import { CatConfig } from '../src/protocol';
import { createInitialState, DiagnosticRecord, ExtensionState } from '../src/state/model';
import {
  selectOperationalMood,
  selectWebviewSnapshot,
  webviewProjectionChanged,
  webviewSnapshotsEqual,
} from '../src/state/selectors';

const CAT: CatConfig = { name: 'Poppy', coat: 'grey', personality: 'aloof' };

function stateWith(options: {
  diagnostics?: number;
  idle?: boolean;
  ciRed?: boolean;
}): ExtensionState {
  const items = new Map<string, DiagnosticRecord>();
  for (let index = 0; index < (options.diagnostics ?? 0); index++) {
    const id = `bug-${index}`;
    items.set(id, { id, severity: index % 2 === 0 ? 'error' : 'warning' });
  }
  const errors = [...items.values()].filter((record) => record.severity === 'error').length;
  return {
    diagnostics: { items, errors, warnings: items.size - errors },
    activity: { idle: options.idle ?? false, lastActivityAt: 100 },
    ci: { status: options.ciRed ? 'red' : 'green' },
  };
}

test('operational mood uses stable precedence', () => {
  assert.equal(selectOperationalMood(stateWith({ ciRed: true, diagnostics: 20, idle: true })), 'Claws Out');
  assert.equal(selectOperationalMood(stateWith({ diagnostics: 11, idle: true })), 'Hairball');
  assert.equal(selectOperationalMood(stateWith({ diagnostics: 1, idle: true })), 'Hissing');
  assert.equal(selectOperationalMood(stateWith({ idle: true })), 'Nap Mode');
  assert.equal(selectOperationalMood(createInitialState(0)), 'Purring');
});

test('webview snapshot projects all durable state', () => {
  const state = stateWith({ diagnostics: 3, idle: true, ciRed: true });
  const snapshot = selectWebviewSnapshot(state, CAT);

  assert.deepEqual(snapshot.cat, CAT);
  assert.equal(snapshot.diagnostics.mode, 'individual');
  if (snapshot.diagnostics.mode === 'individual') {
    assert.equal(snapshot.diagnostics.bugs.length, 3);
  }
  assert.equal(snapshot.diagnostics.errors, 2);
  assert.equal(snapshot.diagnostics.warnings, 1);
  assert.equal(snapshot.activity.idle, true);
  assert.equal(snapshot.ci.status, 'red');
});

test('repeated snapshot projections are semantically equivalent and deterministic', () => {
  const state = stateWith({ diagnostics: 4, idle: false });
  const first = selectWebviewSnapshot(state, CAT);
  const second = selectWebviewSnapshot(state, CAT);

  assert.notEqual(first, second);
  assert.deepEqual(first, second);
  assert.equal(webviewSnapshotsEqual(first, second), true);
  assert.equal(first.diagnostics.mode, 'individual');
  if (first.diagnostics.mode === 'individual') {
    assert.deepEqual(first.diagnostics.bugs.map((bug) => bug.id), [
      'bug-0',
      'bug-1',
      'bug-2',
      'bug-3',
    ]);
  }
});

test('aggregate snapshots retain counts without serializing individual diagnostics', () => {
  const atLimit = selectWebviewSnapshot(stateWith({ diagnostics: 25 }), CAT);
  assert.equal(atLimit.diagnostics.mode, 'individual');
  if (atLimit.diagnostics.mode === 'individual') {
    assert.equal(atLimit.diagnostics.bugs.length, 25);
  }
  const snapshot = selectWebviewSnapshot(stateWith({ diagnostics: 26 }), CAT);
  assert.deepEqual(snapshot.diagnostics, {
    mode: 'aggregate',
    errors: 13,
    warnings: 13,
  });
});

test('webview projection ignores activity timestamps but observes idle transitions', () => {
  const first = stateWith({ idle: false });
  const timestampOnly: ExtensionState = {
    ...first,
    activity: { idle: false, lastActivityAt: 999 },
  };
  const idle: ExtensionState = {
    ...timestampOnly,
    activity: { idle: true, lastActivityAt: 999 },
  };
  assert.equal(webviewProjectionChanged(first, timestampOnly), false);
  assert.equal(webviewProjectionChanged(timestampOnly, idle), true);
});
