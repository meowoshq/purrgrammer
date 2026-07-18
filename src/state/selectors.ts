import {
  CatConfig,
  INDIVIDUAL_BUG_LIMIT,
  Mood,
  WebviewStateSnapshot,
} from '../protocol';
import { ExtensionState } from './model';

export function selectOperationalMood(state: ExtensionState): Mood {
  if (state.ci.status === 'red') {
    return 'Claws Out';
  }
  const diagnosticCount = state.diagnostics.errors + state.diagnostics.warnings;
  if (diagnosticCount > 10) {
    return 'Hairball';
  }
  if (diagnosticCount > 0) {
    return 'Hissing';
  }
  if (state.activity.idle) {
    return 'Nap Mode';
  }
  return 'Purring';
}

export function selectWebviewSnapshot(
  state: ExtensionState,
  cat: CatConfig
): WebviewStateSnapshot {
  const total = state.diagnostics.errors + state.diagnostics.warnings;
  const diagnostics =
    total > INDIVIDUAL_BUG_LIMIT
      ? {
          mode: 'aggregate' as const,
          errors: state.diagnostics.errors,
          warnings: state.diagnostics.warnings,
        }
      : {
          mode: 'individual' as const,
          bugs: [...state.diagnostics.items.values()]
            .map(({ id, severity }) => ({ id, severity }))
            .sort((a, b) => a.id.localeCompare(b.id)),
          errors: state.diagnostics.errors,
          warnings: state.diagnostics.warnings,
        };
  return {
    cat: { ...cat },
    diagnostics,
    activity: {
      idle: state.activity.idle,
    },
    ci: {
      status: state.ci.status,
    },
  };
}

export function webviewProjectionChanged(
  previous: ExtensionState,
  next: ExtensionState
): boolean {
  return (
    previous.diagnostics !== next.diagnostics ||
    previous.activity.idle !== next.activity.idle ||
    previous.ci.status !== next.ci.status
  );
}

export function webviewSnapshotsEqual(
  a: WebviewStateSnapshot,
  b: WebviewStateSnapshot
): boolean {
  if (
    a.cat.name !== b.cat.name ||
    a.cat.coat !== b.cat.coat ||
    a.cat.personality !== b.cat.personality ||
    a.diagnostics.errors !== b.diagnostics.errors ||
    a.diagnostics.warnings !== b.diagnostics.warnings ||
    a.diagnostics.mode !== b.diagnostics.mode ||
    a.activity.idle !== b.activity.idle ||
    a.ci.status !== b.ci.status
  ) {
    return false;
  }
  if (a.diagnostics.mode === 'aggregate') {
    return true;
  }
  if (b.diagnostics.mode === 'aggregate') {
    return false;
  }
  const aBugs = a.diagnostics.bugs;
  const bBugs = b.diagnostics.bugs;
  if (aBugs.length !== bBugs.length) {
    return false;
  }
  return aBugs.every((bug, index) => {
    const other = bBugs[index];
    return bug.id === other.id && bug.severity === other.severity;
  });
}
