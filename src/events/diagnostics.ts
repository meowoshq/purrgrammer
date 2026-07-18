import * as vscode from 'vscode';
import { HostToWebview, Severity } from '../protocol';

type Send = (msg: HostToWebview) => void;

// above this many live bugs the webview gets aggregate counts, not sprites
const BUG_CAP = 25;

// a diagnostic must exist continuously this long before it becomes a bug.
// keystroke-by-keystroke churn never reaches the panel.
const SPAWN_DELAY_MS = 1500;

function hashDiag(uri: string, d: vscode.Diagnostic, sev: Severity): string {
  const s = `${uri}|${d.range.start.line}:${d.range.start.character}-${d.range.end.line}:${d.range.end.character}|${d.message}|${sev}`;
  // djb2
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  }
  return (h >>> 0).toString(36);
}

// tracks diagnostics as stable ids so the webview can spawn/kill individual
// bugs. work is O(changed uris): only uris in the change event are re-read.
// spawning is debounced per id; fixing an already-spawned bug is immediate.
export class DiagnosticsWatcher implements vscode.Disposable {
  // ground truth: diagnostics currently present, per uri
  private readonly byUri = new Map<string, Map<string, Severity>>();
  // present but not yet announced; cancelled if the diagnostic disappears first
  private readonly pending = new Map<string, ReturnType<typeof setTimeout>>();
  // announced to the webview as bugs
  private readonly live = new Map<string, Severity>();
  private errors = 0;
  private warnings = 0;
  private aggregateMode = false;
  private readonly disposable: vscode.Disposable;

  constructor(private readonly send: Send) {
    this.disposable = vscode.languages.onDidChangeDiagnostics((e) => this.onChange(e));
  }

  private onChange(e: vscode.DiagnosticChangeEvent): void {
    for (const uri of e.uris) {
      const key = uri.toString();
      const prev = this.byUri.get(key);
      const next = new Map<string, Severity>();
      for (const d of vscode.languages.getDiagnostics(uri)) {
        if (d.severity > vscode.DiagnosticSeverity.Warning) {
          continue;
        }
        const sev: Severity =
          d.severity === vscode.DiagnosticSeverity.Error ? 'error' : 'warning';
        next.set(hashDiag(key, d, sev), sev);
      }

      for (const [id, sev] of next) {
        if (!prev?.has(id)) {
          this.schedule(id, sev);
        }
      }
      if (prev) {
        for (const id of prev.keys()) {
          if (!next.has(id)) {
            this.retire(id);
          }
        }
      }

      if (next.size > 0) {
        this.byUri.set(key, next);
      } else {
        this.byUri.delete(key);
      }
    }
  }

  private schedule(id: string, sev: Severity): void {
    if (this.pending.has(id) || this.live.has(id)) {
      return;
    }
    this.pending.set(
      id,
      setTimeout(() => {
        this.pending.delete(id);
        this.live.set(id, sev);
        this.count(sev, +1);
        this.emit({ type: 'bugSpawned', id, severity: sev });
      }, SPAWN_DELAY_MS)
    );
  }

  private retire(id: string): void {
    const timer = this.pending.get(id);
    if (timer) {
      // died in incubation: the webview never heard about it
      clearTimeout(timer);
      this.pending.delete(id);
      return;
    }
    const sev = this.live.get(id);
    if (sev === undefined) {
      return;
    }
    this.live.delete(id);
    this.count(sev, -1);
    this.emit({ type: 'bugFixed', id });
  }

  private emit(msg: HostToWebview): void {
    const total = this.errors + this.warnings;
    if (total > BUG_CAP) {
      this.aggregateMode = true;
      this.send({ type: 'bugsAggregate', errors: this.errors, warnings: this.warnings });
    } else if (this.aggregateMode) {
      this.aggregateMode = false;
      const bugs: { id: string; severity: Severity }[] = [];
      for (const [id, severity] of this.live) {
        bugs.push({ id, severity });
      }
      this.send({ type: 'bugsSync', bugs });
    } else {
      this.send(msg);
    }
  }

  private count(sev: Severity, delta: number): void {
    if (sev === 'error') {
      this.errors += delta;
    } else {
      this.warnings += delta;
    }
  }

  dispose(): void {
    this.disposable.dispose();
    for (const timer of this.pending.values()) {
      clearTimeout(timer);
    }
    this.pending.clear();
  }
}
