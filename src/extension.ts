import * as vscode from 'vscode';
import { getCatConfig, runAdoptFlow } from './adopt';
import { ActivityWatcher } from './events/activity';
import { CiWatcher, CI_TOKEN_KEY } from './events/ci';
import { CommitWatcher } from './events/git';
import { DiagnosticsWatcher } from './events/diagnostics';
import { SaveWatcher } from './events/saves';
import { PurrPanelProvider } from './panel';
import { HostToWebview } from './protocol';
import { CatStatusBar } from './statusBar';

export function activate(context: vscode.ExtensionContext): void {
  const getCat = () => getCatConfig(context);

  const panel = new PurrPanelProvider(context.extensionUri, getCat);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(PurrPanelProvider.viewId, panel, {
      webviewOptions: { retainContextWhenHidden: true },
    })
  );

  const status = new CatStatusBar(getCat);
  context.subscriptions.push(status);
  context.subscriptions.push(panel.onMood((mood) => status.update(mood)));

  const send = (msg: HostToWebview) => panel.post(msg);

  const ci = new CiWatcher(context.secrets, send);
  context.subscriptions.push(
    new ActivityWatcher(send, context.extensionUri),
    new DiagnosticsWatcher(send),
    new SaveWatcher(send),
    ci
  );

  const commits = new CommitWatcher(send);
  context.subscriptions.push(commits);
  void commits.start();
  void ci.restart();

  context.subscriptions.push(
    vscode.commands.registerCommand('purrmetheus.adopt', async () => {
      const cat = await runAdoptFlow(context);
      if (cat) {
        panel.refreshCat();
        status.refresh();
      }
    }),

    vscode.commands.registerCommand('purrmetheus.showPanel', () => {
      void vscode.commands.executeCommand('purrmetheus.panel.focus');
    }),

    vscode.commands.registerCommand('purrmetheus.setCiToken', async () => {
      const token = await vscode.window.showInputBox({
        title: 'github token for ci watching',
        prompt:
          'a fine-grained token with actions:read is enough. stored in vs code secret storage, used only to read workflow runs.',
        password: true,
        ignoreFocusOut: true,
      });
      if (token === undefined) {
        return;
      }
      if (token.trim().length === 0) {
        await context.secrets.delete(CI_TOKEN_KEY);
      } else {
        await context.secrets.store(CI_TOKEN_KEY, token.trim());
        void vscode.window.showInformationMessage('fine. i will watch the pipeline now.');
      }
      void ci.restart();
    }),

    vscode.commands.registerCommand('purrmetheus.clearCiToken', async () => {
      await context.secrets.delete(CI_TOKEN_KEY);
      void ci.restart();
      void vscode.window.showInformationMessage('token forgotten. the pipeline is on its own.');
    })
  );
}

export function deactivate(): void {
  // all cleanup happens via context.subscriptions
}
