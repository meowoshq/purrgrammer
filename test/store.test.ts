import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState, DiagnosticsState } from '../src/state/model';
import { SynchronousExtensionStateStore } from '../src/state/store';

function diagnostics(
  entries: readonly (readonly [string, 'error' | 'warning'])[]
): DiagnosticsState {
  return {
    items: new Map(entries.map(([id, severity]) => [id, { id, severity }])),
    errors: entries.filter(([, severity]) => severity === 'error').length,
    warnings: entries.filter(([, severity]) => severity === 'warning').length,
  };
}

test('store returns its initial state', () => {
  const store = new SynchronousExtensionStateStore(createInitialState(123));
  assert.equal(store.getState().activity.lastActivityAt, 123);
  assert.equal(store.getState().activity.idle, false);
  assert.equal(store.getState().ci.status, 'disabled');
  assert.equal(store.getState().diagnostics.items.size, 0);
});

test('store updates diagnostics, activity, and CI status', () => {
  const store = new SynchronousExtensionStateStore(createInitialState(0));
  store.setDiagnostics(diagnostics([['one', 'error'], ['two', 'warning']]));
  store.setActivity({ idle: true, lastActivityAt: 456 });
  store.setCiStatus('red');

  const state = store.getState();
  assert.equal(state.diagnostics.errors, 1);
  assert.equal(state.diagnostics.warnings, 1);
  assert.equal(state.activity.idle, true);
  assert.equal(state.activity.lastActivityAt, 456);
  assert.equal(state.ci.status, 'red');
});

test('store notifies synchronously only for meaningful changes', () => {
  const store = new SynchronousExtensionStateStore(createInitialState(0));
  const observed: string[] = [];
  const subscription = store.subscribe((state) => {
    observed.push(`${state.diagnostics.items.size}:${state.activity.idle}:${state.ci.status}`);
  });

  store.setDiagnostics(diagnostics([['one', 'error']]));
  store.setDiagnostics(diagnostics([['one', 'error']]));
  store.setActivity({ idle: false, lastActivityAt: 0 });
  store.setActivity({ idle: true, lastActivityAt: 0 });
  store.setCiStatus('red');
  store.setCiStatus('red');
  subscription.dispose();
  store.setCiStatus('green');

  assert.deepEqual(observed, ['1:false:disabled', '1:true:disabled', '1:true:red']);
});

test('store does not expose mutable internal diagnostics', () => {
  const source = diagnostics([['one', 'error']]);
  const store = new SynchronousExtensionStateStore(createInitialState(0));
  store.setDiagnostics(source);

  (source.items as Map<string, { id: string; severity: 'error' | 'warning' }>).set(
    'two',
    { id: 'two', severity: 'warning' }
  );
  const state = store.getState();
  assert.equal(state.diagnostics.items.size, 1);
  assert.equal('set' in state.diagnostics.items, false);
  assert.equal(Object.isFrozen(state), true);
  assert.equal(Object.isFrozen(state.diagnostics.items.get('one')), true);
  assert.throws(() => {
    (state.diagnostics.items as unknown as Map<string, unknown>).set('two', {});
  }, TypeError);
});

test('listener failures do not prevent later subscribers and state remains committed', () => {
  const errors: unknown[] = [];
  const store = new SynchronousExtensionStateStore(createInitialState(0), (error) => {
    errors.push(error);
  });
  let observed = false;
  store.subscribe(() => {
    throw new Error('subscriber failed');
  });
  store.subscribe(() => {
    observed = true;
  });

  store.setCiStatus('red');
  assert.equal(observed, true);
  assert.equal(store.getState().ci.status, 'red');
  assert.equal(errors.length, 1);
  assert.match(String(errors[0]), /subscriber failed/);
});

test('subscriber iteration tolerates unsubscribe and disposal is idempotent', () => {
  const store = new SynchronousExtensionStateStore(createInitialState(0));
  const observed: string[] = [];
  let second = { dispose() {} };
  store.subscribe(() => {
    observed.push('first');
    second.dispose();
  });
  second = store.subscribe(() => observed.push('second'));

  store.setCiStatus('red');
  assert.deepEqual(observed, ['first', 'second']);
  store.setCiStatus('disabled');
  assert.deepEqual(observed, ['first', 'second', 'first']);
  store.dispose();
  store.dispose();
  store.subscribe(() => observed.push('after-dispose'));
  store.setCiStatus('green');
  assert.deepEqual(observed, ['first', 'second', 'first']);
});

test('disabling CI replaces a prior red state immediately', () => {
  const store = new SynchronousExtensionStateStore(createInitialState(0));
  store.setCiStatus('red');
  store.setCiStatus('disabled');
  assert.equal(store.getState().ci.status, 'disabled');
});
