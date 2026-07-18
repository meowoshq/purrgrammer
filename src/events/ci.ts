import * as vscode from 'vscode';
import { HostToWebview } from '../protocol';
import { getGitApi } from './git';

type Send = (msg: HostToWebview) => void;

export const CI_TOKEN_KEY = 'purrmetheus.githubToken';

const RED_CONCLUSIONS = new Set(['failure', 'timed_out', 'startup_failure']);

// opt-in github actions polling. entirely off until a token is stored.
// degrades silently: no token, no github remote, or api errors -> nothing.
export class CiWatcher implements vscode.Disposable {
  private timer: ReturnType<typeof setInterval> | undefined;
  private red = false;
  private disabled = false;
  private generation = 0;

  constructor(
    private readonly secrets: vscode.SecretStorage,
    private readonly send: Send
  ) {}

  async restart(): Promise<void> {
    this.stop();
    const gen = ++this.generation;
    this.disabled = false;

    const token = await this.secrets.get(CI_TOKEN_KEY);
    if (!token || gen !== this.generation) {
      return;
    }

    const repo = await this.findGithubRepo();
    if (!repo || gen !== this.generation) {
      return;
    }

    const info = await this.fetchJson(
      `https://api.github.com/repos/${repo.owner}/${repo.name}`,
      token
    );
    const defaultBranch: string | undefined = info?.default_branch;
    if (!defaultBranch || this.disabled || gen !== this.generation) {
      return;
    }

    const pollSeconds = Math.max(
      30,
      vscode.workspace.getConfiguration('purrmetheus').get<number>('ci.pollSeconds', 60)
    );
    const poll = () => void this.poll(token, repo.owner, repo.name, defaultBranch);
    poll();
    this.timer = setInterval(poll, pollSeconds * 1000);
  }

  private async findGithubRepo(): Promise<{ owner: string; name: string } | undefined> {
    const api = await getGitApi();
    const repo = api?.repositories[0];
    if (!repo) {
      return undefined;
    }
    for (const remote of repo.state.remotes) {
      const url = remote.fetchUrl ?? remote.pushUrl;
      const match = url?.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/);
      if (match) {
        return { owner: match[1], name: match[2] };
      }
    }
    return undefined;
  }

  private async poll(
    token: string,
    owner: string,
    name: string,
    branch: string
  ): Promise<void> {
    if (this.disabled) {
      return;
    }
    const json = await this.fetchJson(
      `https://api.github.com/repos/${owner}/${name}/actions/runs?branch=${encodeURIComponent(branch)}&status=completed&per_page=1`,
      token
    );
    const run = json?.workflow_runs?.[0];
    if (!run || typeof run.conclusion !== 'string') {
      return;
    }
    const bad = RED_CONCLUSIONS.has(run.conclusion);
    if (bad && !this.red) {
      this.red = true;
      this.send({ type: 'ciRed' });
    } else if (!bad && this.red) {
      this.red = false;
      this.send({ type: 'ciGreen' });
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async fetchJson(url: string, token: string): Promise<any | undefined> {
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });
      if (res.status === 401 || res.status === 403) {
        // bad token or rate-limited hard: go quiet instead of nagging
        this.disabled = true;
        this.stop();
        return undefined;
      }
      if (!res.ok) {
        return undefined;
      }
      return await res.json();
    } catch {
      // offline etc. — skip this tick, try again next interval
      return undefined;
    }
  }

  private stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    if (this.red) {
      this.red = false;
      this.send({ type: 'ciGreen' });
    }
  }

  dispose(): void {
    this.generation++;
    this.stop();
  }
}
