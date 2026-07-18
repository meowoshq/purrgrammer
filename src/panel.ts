import * as vscode from 'vscode';
import { CatConfig, HostToWebview, Mood, WebviewToHost } from './protocol';

const MAX_QUEUE = 200;

// hosts the webview in the bottom panel. queues messages until the webview
// reports ready so no event is lost while the panel is closed at startup.
export class PurrPanelProvider implements vscode.WebviewViewProvider {
  static readonly viewId = 'purrmetheus.panel';

  private view: vscode.WebviewView | undefined;
  private ready = false;
  private queue: HostToWebview[] = [];
  private readonly moodEmitter = new vscode.EventEmitter<Mood>();
  readonly onMood = this.moodEmitter.event;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly getCat: () => CatConfig
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'dist')],
    };
    view.webview.html = this.html(view.webview);

    view.webview.onDidReceiveMessage((msg: WebviewToHost) => {
      if (msg.type === 'ready') {
        this.ready = true;
        void view.webview.postMessage({ type: 'init', cat: this.getCat() } satisfies HostToWebview);
        const backlog = this.queue;
        this.queue = [];
        for (const m of backlog) {
          void view.webview.postMessage(m);
        }
      } else if (msg.type === 'mood') {
        this.moodEmitter.fire(msg.mood);
      }
    });

    view.onDidChangeVisibility(() => {
      this.post({ type: 'visibility', visible: view.visible });
    });

    view.onDidDispose(() => {
      this.view = undefined;
      this.ready = false;
    });
  }

  post(msg: HostToWebview): void {
    if (this.view && this.ready) {
      void this.view.webview.postMessage(msg);
    } else {
      this.queue.push(msg);
      if (this.queue.length > MAX_QUEUE) {
        this.queue.splice(0, this.queue.length - MAX_QUEUE);
      }
    }
  }

  refreshCat(): void {
    this.post({ type: 'init', cat: this.getCat() });
  }

  private html(webview: vscode.Webview): string {
    const script = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview.js')
    );
    const nonce = getNonce();
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy"
  content="default-src 'none'; img-src ${webview.cspSource}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>
<canvas id="stage"></canvas>
<script nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
  }
}

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 32; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}
