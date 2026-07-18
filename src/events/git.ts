import * as vscode from 'vscode';
import { TransientHostEvent } from '../protocol';

type Send = (msg: TransientHostEvent) => void;

// minimal slice of the built-in vscode.git extension api (getAPI(1))
export interface GitRemote {
  readonly name: string;
  readonly fetchUrl?: string;
  readonly pushUrl?: string;
}

export interface GitRepository {
  readonly rootUri: vscode.Uri;
  readonly state: {
    readonly HEAD?: { readonly name?: string; readonly commit?: string };
    readonly remotes: GitRemote[];
    readonly onDidChange: vscode.Event<void>;
  };
}

export interface GitApi {
  readonly repositories: GitRepository[];
  readonly onDidOpenRepository: vscode.Event<GitRepository>;
}

interface GitExtensionExports {
  getAPI(version: 1): GitApi;
}

export async function getGitApi(): Promise<GitApi | undefined> {
  const ext = vscode.extensions.getExtension<GitExtensionExports>('vscode.git');
  if (!ext) {
    return undefined;
  }
  try {
    const exports = ext.isActive ? ext.exports : await ext.activate();
    return exports.getAPI(1);
  } catch {
    return undefined;
  }
}

// watches repository state; a HEAD commit hash never seen before means the
// user committed -> she gets a treat. read-only: we never touch git state.
export class CommitWatcher implements vscode.Disposable {
  private readonly seen = new Map<string, Set<string>>();
  private readonly disposables: vscode.Disposable[] = [];
  private disposed = false;

  constructor(private readonly send: Send) {}

  async start(): Promise<void> {
    const api = await getGitApi();
    if (!api || this.disposed) {
      return;
    }
    for (const repo of api.repositories) {
      this.track(repo);
    }
    this.disposables.push(api.onDidOpenRepository((repo) => this.track(repo)));
  }

  private track(repo: GitRepository): void {
    if (this.disposed) {
      return;
    }
    const key = repo.rootUri.toString();
    if (this.seen.has(key)) {
      return;
    }
    const hashes = new Set<string>();
    this.seen.set(key, hashes);
    const initial = repo.state.HEAD?.commit;
    if (initial) {
      hashes.add(initial);
    }
    this.disposables.push(
      repo.state.onDidChange(() => {
        const head = repo.state.HEAD?.commit;
        if (!head || hashes.has(head)) {
          return;
        }
        const isFirstObserved = hashes.size === 0;
        hashes.add(head);
        if (!isFirstObserved) {
          this.send({ type: 'treat' });
        }
      })
    );
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
