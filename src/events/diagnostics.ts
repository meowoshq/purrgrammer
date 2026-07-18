import * as vscode from 'vscode';
import { Severity, TransientHostEvent } from '../protocol';
import {
  DiagnosticIndex,
  DiagnosticInput,
  reconcileDiagnostics,
  UriDiagnosticsInput,
} from '../state/diagnosticsReconciler';
import { ExtensionStateStore } from '../state/store';

type SendTransient = (event: TransientHostEvent) => void;
const SPAWN_DELAY_MS = 1500;

// Normalizes VS Code diagnostics at the adapter boundary. The host store owns
// current truth; fixes remain one-time visual events for trophy delivery.
export class DiagnosticsWatcher implements vscode.Disposable {
  private byUri: DiagnosticIndex = new Map();
  private readonly pendingFixEligibility = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private readonly fixEligible = new Set<string>();
  private readonly disposable: vscode.Disposable;
  private nextFixEventId = 1;
  private disposed = false;

  constructor(
    private readonly store: ExtensionStateStore,
    private readonly sendTransient: SendTransient
  ) {
    this.reconcile(
      vscode.languages.getDiagnostics().map(([uri, diagnostics]) =>
        this.toInput(uri, diagnostics)
      ),
      false
    );
    this.disposable = vscode.languages.onDidChangeDiagnostics((e) => this.onChange(e));
  }

  private onChange(e: vscode.DiagnosticChangeEvent): void {
    this.reconcile(
      e.uris.map((uri) => this.toInput(uri, vscode.languages.getDiagnostics(uri))),
      true
    );
  }

  private reconcile(updates: readonly UriDiagnosticsInput[], emitFixes: boolean): void {
    const result = reconcileDiagnostics(this.byUri, updates);
    this.byUri = result.byUri;
    this.store.setDiagnostics(result.diagnostics);
    if (!emitFixes) {
      for (const record of result.added) {
        this.fixEligible.add(record.id);
      }
      return;
    }

    for (const record of result.added) {
      const previous = this.pendingFixEligibility.get(record.id);
      if (previous) {
        clearTimeout(previous);
      }
      const timer = setTimeout(() => {
        this.pendingFixEligibility.delete(record.id);
        if (this.hasDiagnostic(record.id)) {
          this.fixEligible.add(record.id);
        }
      }, SPAWN_DELAY_MS);
      this.pendingFixEligibility.set(record.id, timer);
    }
    for (const record of result.removed) {
      const pending = this.pendingFixEligibility.get(record.id);
      if (pending) {
        clearTimeout(pending);
        this.pendingFixEligibility.delete(record.id);
      } else if (this.fixEligible.delete(record.id)) {
        this.sendTransient({
          type: 'bugFixed',
          eventId: this.nextFixEventId++,
          id: record.id,
          severity: record.severity,
        });
      }
    }
  }

  private hasDiagnostic(id: string): boolean {
    for (const diagnostics of this.byUri.values()) {
      if (diagnostics.has(id)) {
        return true;
      }
    }
    return false;
  }

  private toInput(
    uri: vscode.Uri,
    diagnostics: readonly vscode.Diagnostic[]
  ): UriDiagnosticsInput {
    return {
      uri: uri.toString(),
      diagnostics: diagnostics.map((diagnostic): DiagnosticInput => ({
        startLine: diagnostic.range.start.line,
        startCharacter: diagnostic.range.start.character,
        endLine: diagnostic.range.end.line,
        endCharacter: diagnostic.range.end.character,
        message: diagnostic.message,
        severity: toSeverity(diagnostic.severity),
      })),
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.disposable.dispose();
    for (const timer of this.pendingFixEligibility.values()) {
      clearTimeout(timer);
    }
    this.pendingFixEligibility.clear();
    this.fixEligible.clear();
  }
}

function toSeverity(severity: vscode.DiagnosticSeverity): Severity | undefined {
  if (severity === vscode.DiagnosticSeverity.Error) {
    return 'error';
  }
  if (severity === vscode.DiagnosticSeverity.Warning) {
    return 'warning';
  }
  return undefined;
}
