import * as vscode from 'vscode';
import { HostToWebview } from '../protocol';

type Send = (msg: HostToWebview) => void;

const IGNORED_SCHEMES = new Set(['output', 'log', 'git', 'vscode-scm']);
const HEARTBEAT_MS = 3000;
const CHECK_MS = 15000;

// typing activity + idle detection. when she falls asleep, a tiny sleeping-cat
// gutter icon appears on the cursor's line; any activity removes it.
export class ActivityWatcher implements vscode.Disposable {
  private lastActivity = Date.now();
  private idle = false;
  private lastHeartbeat = 0;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly decoration: vscode.TextEditorDecorationType;
  private decoratedEditor: vscode.TextEditor | undefined;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly send: Send, extensionUri: vscode.Uri) {
    this.decoration = vscode.window.createTextEditorDecorationType({
      gutterIconPath: vscode.Uri.joinPath(extensionUri, 'media', 'sleeping-cat.svg'),
      gutterIconSize: 'contain',
    });

    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (IGNORED_SCHEMES.has(e.document.uri.scheme)) {
          return;
        }
        this.bump();
      })
    );

    this.timer = setInterval(() => this.checkIdle(), CHECK_MS);
  }

  private idleLimitMs(): number {
    const minutes = vscode.workspace
      .getConfiguration('purrmetheus')
      .get<number>('idleMinutes', 10);
    return Math.max(1, minutes) * 60_000;
  }

  private bump(): void {
    this.lastActivity = Date.now();
    if (this.idle) {
      this.idle = false;
      this.clearNapDecoration();
      this.send({ type: 'active' });
      this.lastHeartbeat = this.lastActivity;
      return;
    }
    if (this.lastActivity - this.lastHeartbeat >= HEARTBEAT_MS) {
      this.lastHeartbeat = this.lastActivity;
      this.send({ type: 'active' });
    }
  }

  private checkIdle(): void {
    if (this.idle || Date.now() - this.lastActivity < this.idleLimitMs()) {
      return;
    }
    this.idle = true;
    this.send({ type: 'idle' });
    this.placeNapDecoration();
  }

  private placeNapDecoration(): void {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      return;
    }
    const line = editor.selection.active.line;
    editor.setDecorations(this.decoration, [new vscode.Range(line, 0, line, 0)]);
    this.decoratedEditor = editor;
  }

  private clearNapDecoration(): void {
    this.decoratedEditor?.setDecorations(this.decoration, []);
    this.decoratedEditor = undefined;
  }

  dispose(): void {
    clearInterval(this.timer);
    this.clearNapDecoration();
    this.decoration.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
