import assert from 'node:assert/strict';
import test from 'node:test';
import {
  diagnosticId,
  DiagnosticInput,
  reconcileDiagnostics,
} from '../src/state/diagnosticsReconciler';

function diagnostic(
  message: string,
  severity: 'error' | 'warning' | undefined = 'error',
  line = 1
): DiagnosticInput {
  return {
    startLine: line,
    startCharacter: 2,
    endLine: line,
    endCharacter: 5,
    message,
    severity,
  };
}

test('initial reconciliation seeds current diagnostics without removals', () => {
  const result = reconcileDiagnostics(new Map(), [
    { uri: 'file:///a.ts', diagnostics: [diagnostic('broken')] },
  ]);

  assert.equal(result.diagnostics.items.size, 1);
  assert.equal(result.added.length, 1);
  assert.equal(result.removed.length, 0);
});

test('reconciliation reports additions, removals, and unchanged diagnostics once', () => {
  const unchanged = diagnostic('unchanged');
  const removed = diagnostic('removed', 'warning', 2);
  const initial = reconcileDiagnostics(new Map(), [
    { uri: 'file:///a.ts', diagnostics: [unchanged, removed] },
  ]);
  const added = diagnostic('added', 'warning', 3);
  const next = reconcileDiagnostics(initial.byUri, [
    { uri: 'file:///a.ts', diagnostics: [unchanged, added] },
  ]);

  assert.deepEqual(next.added.map((record) => record.id), [diagnosticId('file:///a.ts', added)]);
  assert.deepEqual(next.removed.map((record) => record.id), [diagnosticId('file:///a.ts', removed)]);
  assert.equal(next.diagnostics.items.has(diagnosticId('file:///a.ts', unchanged)), true);

  const repeated = reconcileDiagnostics(next.byUri, [
    { uri: 'file:///a.ts', diagnostics: [unchanged, added] },
  ]);
  assert.equal(repeated.added.length, 0);
  assert.equal(repeated.removed.length, 0);
});

test('reconciliation counts only supported errors and warnings', () => {
  const result = reconcileDiagnostics(new Map(), [
    {
      uri: 'file:///a.ts',
      diagnostics: [
        diagnostic('error'),
        diagnostic('warning', 'warning', 2),
        { ...diagnostic('information', 'warning', 3), severity: undefined },
      ],
    },
  ]);

  assert.equal(result.diagnostics.errors, 1);
  assert.equal(result.diagnostics.warnings, 1);
  assert.equal(result.diagnostics.items.size, 2);
});

test('updating one URI preserves diagnostics from unchanged URIs', () => {
  const fromA = diagnostic('a');
  const fromB = diagnostic('b', 'warning');
  const initial = reconcileDiagnostics(new Map(), [
    { uri: 'file:///a.ts', diagnostics: [fromA] },
    { uri: 'file:///b.ts', diagnostics: [fromB] },
  ]);
  const next = reconcileDiagnostics(initial.byUri, [
    { uri: 'file:///a.ts', diagnostics: [] },
  ]);

  assert.equal(next.diagnostics.items.size, 1);
  assert.equal(next.diagnostics.items.has(diagnosticId('file:///b.ts', fromB)), true);
  assert.equal(next.removed.length, 1);
});

test('equivalent diagnostics keep stable IDs', () => {
  const first = diagnostic('same', 'warning', 8);
  const equivalent = { ...first };
  assert.equal(
    diagnosticId('file:///stable.ts', first),
    diagnosticId('file:///stable.ts', equivalent)
  );
});
