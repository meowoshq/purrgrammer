import * as vscode from 'vscode';
import { HostToWebview } from '../protocol';

type Send = (msg: HostToWebview) => void;

// a save with zero errors and zero warnings on that file earns one slow blink.
export class SaveWatcher implements vscode.Disposable {
  private readonly disposable: vscode.Disposable;

  constructor(send: Send) {
    this.disposable = vscode.workspace.onDidSaveTextDocument((doc) => {
      if (doc.uri.scheme !== 'file' && doc.uri.scheme !== 'untitled') {
        return;
      }
      const dirty = vscode.languages
        .getDiagnostics(doc.uri)
        .some((d) => d.severity <= vscode.DiagnosticSeverity.Warning);
      if (!dirty) {
        send({ type: 'cleanSave' });
      }
    });
  }

  dispose(): void {
    this.disposable.dispose();
  }
}
