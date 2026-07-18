import * as vscode from 'vscode';
import { getCatConfig, runAdoptFlow } from './adopt';
import { ActivityWatcher } from './events/activity';
import { CiWatcher, CI_TOKEN_KEY } from './events/ci';
import { CommitWatcher } from './events/git';
import { DiagnosticsWatcher } from './events/diagnostics';
import { SaveWatcher } from './events/saves';
import { PurrPanelProvider } from './panel';
import { TransientHostEvent } from './protocol';
import { createInitialState } from './state/model';
import { SynchronousExtensionStateStore } from './state/store';
import { CatStatusBar } from './statusBar';

export function activate(context: vscode.ExtensionContext): void {
  const getCat = () => getCatConfig(context);
  const store = new SynchronousExtensionStateStore(createInitialState());
  context.subscriptions.push(store);

  const panel = new PurrPanelProvider(context.extensionUri, getCat, store);
  context.subscriptions.push(
    panel,
    vscode.window.registerWebviewViewProvider(PurrPanelProvider.viewId, panel, {
      webviewOptions: { retainContextWhenHidden: true },
    })
  );

  const status = new CatStatusBar(getCat, store);
  context.subscriptions.push(status);

  const sendTransient = (event: TransientHostEvent) => panel.postTransient(event);

  const ci = new CiWatcher(context.secrets, (ciStatus) => store.setCiStatus(ciStatus));
  context.subscriptions.push(
    new ActivityWatcher(store, context.extensionUri),
    new DiagnosticsWatcher(store, sendTransient),
    new SaveWatcher(sendTransient),
    ci
  );

  const commits = new CommitWatcher(sendTransient);
  context.subscriptions.push(commits);
  void commits.start();
  void ci.restart();

  context.subscriptions.push(
    vscode.commands.registerCommand('purrgrammer.adopt', async () => {
      const cat = await runAdoptFlow(context);
      if (cat) {
        panel.refreshCat();
        status.refresh();
      }
    }),

    vscode.commands.registerCommand('purrgrammer.showPanel', () => {
      void vscode.commands.executeCommand('purrgrammer.panel.focus');
    }),

    vscode.commands.registerCommand('purrgrammer.setCiToken', async () => {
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

    vscode.commands.registerCommand('purrgrammer.clearCiToken', async () => {
      await context.secrets.delete(CI_TOKEN_KEY);
      void ci.restart();
      void vscode.window.showInformationMessage('token forgotten. the pipeline is on its own.');
    })
  );
}

export function deactivate(): void {
  // all cleanup happens via context.subscriptions
}
