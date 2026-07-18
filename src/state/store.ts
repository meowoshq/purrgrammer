import { CiStatus } from '../protocol';
import {
  ActivityState,
  DiagnosticRecord,
  DiagnosticsState,
  ExtensionState,
} from './model';

export interface Disposable {
  dispose(): void;
}

export interface ExtensionStateStore {
  getState(): ExtensionState;
  subscribe(listener: (state: ExtensionState) => void): Disposable;
  setDiagnostics(diagnostics: DiagnosticsState): void;
  setActivity(activity: ActivityState): void;
  setCiStatus(status: CiStatus): void;
}

class ReadonlyMapView<K, V> implements ReadonlyMap<K, V> {
  readonly #source: Map<K, V>;

  constructor(source: Map<K, V>) {
    this.#source = source;
  }

  get size(): number {
    return this.#source.size;
  }

  get(key: K): V | undefined {
    return this.#source.get(key);
  }

  has(key: K): boolean {
    return this.#source.has(key);
  }

  entries(): MapIterator<[K, V]> {
    return this.#source.entries();
  }

  keys(): MapIterator<K> {
    return this.#source.keys();
  }

  values(): MapIterator<V> {
    return this.#source.values();
  }

  forEach(callbackfn: (value: V, key: K, map: ReadonlyMap<K, V>) => void): void {
    for (const [key, value] of this.#source) {
      callbackfn(value, key, this);
    }
  }

  [Symbol.iterator](): MapIterator<[K, V]> {
    return this.#source[Symbol.iterator]();
  }
}

function immutableDiagnostics(input: DiagnosticsState): DiagnosticsState {
  const items = new Map<string, DiagnosticRecord>();
  let errors = 0;
  let warnings = 0;
  for (const record of input.items.values()) {
    const immutable = Object.freeze({ id: record.id, severity: record.severity });
    items.set(immutable.id, immutable);
    if (immutable.severity === 'error') {
      errors++;
    } else {
      warnings++;
    }
  }
  return Object.freeze({
    items: Object.freeze(new ReadonlyMapView(items)),
    errors,
    warnings,
  });
}

function diagnosticsEqual(a: DiagnosticsState, b: DiagnosticsState): boolean {
  if (a.errors !== b.errors || a.warnings !== b.warnings || a.items.size !== b.items.size) {
    return false;
  }
  for (const [id, record] of a.items) {
    if (b.items.get(id)?.severity !== record.severity) {
      return false;
    }
  }
  return true;
}

function immutableState(input: ExtensionState): ExtensionState {
  return Object.freeze({
    diagnostics: immutableDiagnostics(input.diagnostics),
    activity: Object.freeze({ ...input.activity }),
    ci: Object.freeze({ ...input.ci }),
  });
}

export class SynchronousExtensionStateStore implements ExtensionStateStore, Disposable {
  private state: ExtensionState;
  private readonly listeners = new Set<(state: ExtensionState) => void>();
  private disposed = false;

  constructor(
    initialState: ExtensionState,
    private readonly onListenerError: (error: unknown) => void = (error) => {
      console.error('purrgrammer state subscriber failed', error);
    }
  ) {
    this.state = immutableState(initialState);
  }

  getState(): ExtensionState {
    return this.state;
  }

  subscribe(listener: (state: ExtensionState) => void): Disposable {
    if (this.disposed) {
      return { dispose() {} };
    }
    this.listeners.add(listener);
    let subscribed = true;
    return {
      dispose: () => {
        if (subscribed) {
          subscribed = false;
          this.listeners.delete(listener);
        }
      },
    };
  }

  setDiagnostics(diagnostics: DiagnosticsState): void {
    const next = immutableDiagnostics(diagnostics);
    if (diagnosticsEqual(this.state.diagnostics, next)) {
      return;
    }
    this.replace({ ...this.state, diagnostics: next });
  }

  setActivity(activity: ActivityState): void {
    if (
      this.state.activity.idle === activity.idle &&
      this.state.activity.lastActivityAt === activity.lastActivityAt
    ) {
      return;
    }
    this.replace({
      ...this.state,
      activity: Object.freeze({ ...activity }),
    });
  }

  setCiStatus(status: CiStatus): void {
    if (this.state.ci.status === status) {
      return;
    }
    this.replace({
      ...this.state,
      ci: Object.freeze({ status }),
    });
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.listeners.clear();
  }

  private replace(state: ExtensionState): void {
    this.state = Object.freeze(state);
    for (const listener of [...this.listeners]) {
      try {
        listener(this.state);
      } catch (error) {
        try {
          this.onListenerError(error);
        } catch {
          // Error reporting must not break authoritative state propagation.
        }
      }
    }
  }
}
