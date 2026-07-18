import { CiStatus, Severity } from '../protocol';

export interface DiagnosticRecord {
  readonly id: string;
  readonly severity: Severity;
}

export interface DiagnosticsState {
  readonly items: ReadonlyMap<string, DiagnosticRecord>;
  readonly errors: number;
  readonly warnings: number;
}

export interface ActivityState {
  readonly idle: boolean;
  readonly lastActivityAt: number;
}

export interface ExtensionState {
  readonly diagnostics: DiagnosticsState;
  readonly activity: ActivityState;
  readonly ci: {
    readonly status: CiStatus;
  };
}

export function createInitialState(now = Date.now()): ExtensionState {
  return {
    diagnostics: {
      items: new Map(),
      errors: 0,
      warnings: 0,
    },
    activity: {
      idle: false,
      lastActivityAt: now,
    },
    ci: {
      status: 'disabled',
    },
  };
}
