// shared message protocol between the extension host and the webview.
// the host detects events; the webview renders and behaves. nothing else crosses.

export type Severity = 'error' | 'warning';

export type Coat =
  | 'grey'
  | 'orange'
  | 'tabby'
  | 'tuxedo'
  | 'calico'
  | 'void'
  | 'white';

export type Personality = 'dramatic' | 'aloof' | 'anxious' | 'feral';

export interface CatConfig {
  name: string;
  coat: Coat;
  personality: Personality;
}

export type Mood =
  | 'Purring'
  | 'Hissing'
  | 'Hairball'
  | 'Nap Mode'
  | 'Zoomies'
  | 'Claws Out';

export type HostToWebview =
  | { type: 'init'; cat: CatConfig }
  | { type: 'active' }
  | { type: 'idle' }
  | { type: 'bugSpawned'; id: string; severity: Severity }
  | { type: 'bugFixed'; id: string }
  // sent instead of individual sprites when there are more than 25 live bugs
  | { type: 'bugsAggregate'; errors: number; warnings: number }
  // full resync when dropping back out of aggregate mode
  | { type: 'bugsSync'; bugs: { id: string; severity: Severity }[] }
  | { type: 'treat' }
  | { type: 'cleanSave' }
  | { type: 'ciRed' }
  | { type: 'ciGreen' }
  | { type: 'visibility'; visible: boolean };

export type WebviewToHost =
  | { type: 'ready' }
  | { type: 'mood'; mood: Mood };
