import * as vscode from 'vscode';
import { CatConfig, TransientHostEvent, WebviewToHost } from './protocol';
import { selectWebviewSnapshot } from './state/selectors';
import { PanelDeliveryCoordinator, PanelStateProjection } from './state/panelSync';
import { ExtensionStateStore } from './state/store';

// The panel is a projection of host state. Only one-time visual events wait in
// its bounded queue; every ready webview receives authoritative state first.
export class PurrPanelProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  static readonly viewId = 'purrgrammer.panel';

  private view: vscode.WebviewView | undefined;
  private readonly coordinator: PanelDeliveryCoordinator;
  private readonly stateProjection: PanelStateProjection;
  private viewDisposables: vscode.Disposable[] = [];
  private disposed = false;

  constructor(
    private readonly extensionUri: vscode.Uri,
    getCat: () => CatConfig,
    store: ExtensionStateStore
  ) {
    this.coordinator = new PanelDeliveryCoordinator(
      selectWebviewSnapshot(store.getState(), getCat()),
      (message) => {
        const view = this.view;
        if (view) {
          this.post(view, message);
        }
      }
    );
    this.stateProjection = new PanelStateProjection(store, getCat, this.coordinator);
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    if (this.disposed) {
      return;
    }
    this.clearViewListeners();
    this.coordinator.markNotReady();
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'dist')],
    };
    view.webview.html = this.html(view.webview);

    const messageSubscription = view.webview.onDidReceiveMessage((msg: WebviewToHost) => {
      if (msg.type === 'ready' && this.view === view && !this.disposed) {
        this.coordinator.markReady();
        this.post(view, { type: 'visibility', visible: view.visible });
      }
    });

    const visibilitySubscription = view.onDidChangeVisibility(() => {
      if (this.view === view && !this.disposed) {
        this.post(view, { type: 'visibility', visible: view.visible });
      }
    });

    const disposalSubscription = view.onDidDispose(() => {
      if (this.view === view) {
        this.clearViewListeners();
        this.view = undefined;
        this.coordinator.markNotReady();
      }
    });
    this.viewDisposables = [
      messageSubscription,
      visibilitySubscription,
      disposalSubscription,
    ];
  }

  postTransient(event: TransientHostEvent): void {
    if (!this.disposed) {
      this.coordinator.sendTransient(event);
    }
  }

  refreshCat(): void {
    this.stateProjection.refreshCat();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stateProjection.dispose();
    this.coordinator.markNotReady();
    this.clearViewListeners();
    this.view = undefined;
  }

  private clearViewListeners(): void {
    const disposables = this.viewDisposables;
    this.viewDisposables = [];
    for (const disposable of disposables) {
      disposable.dispose();
    }
  }

  private post(
    view: vscode.WebviewView,
    message: Parameters<vscode.Webview['postMessage']>[0]
  ): void {
    void view.webview.postMessage(message).then(undefined, () => undefined);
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
