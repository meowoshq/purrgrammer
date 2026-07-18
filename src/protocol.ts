// shared message protocol between the extension host and the webview.
// the host detects events; the webview renders and behaves. nothing else crosses.

export type Severity = 'error' | 'warning';

export type CiStatus = 'disabled' | 'unknown' | 'green' | 'red';

export const INDIVIDUAL_BUG_LIMIT = 25;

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
  readonly name: string;
  readonly coat: Coat;
  readonly personality: Personality;
}

export type Mood =
  | 'Purring'
  | 'Hissing'
  | 'Hairball'
  | 'Nap Mode'
  | 'Zoomies'
  | 'Claws Out';

export interface WebviewStateSnapshot {
  readonly cat: CatConfig;
  readonly diagnostics:
    | {
        readonly mode: 'individual';
        readonly bugs: readonly {
          readonly id: string;
          readonly severity: Severity;
        }[];
        readonly errors: number;
        readonly warnings: number;
      }
    | {
        readonly mode: 'aggregate';
        readonly errors: number;
        readonly warnings: number;
      };
  readonly activity: {
    readonly idle: boolean;
  };
  readonly ci: {
    readonly status: CiStatus;
  };
}

export type TransientHostEvent =
  | {
      readonly type: 'bugFixed';
      readonly eventId: number;
      readonly id: string;
      readonly severity: Severity;
    }
  | { readonly type: 'treat' }
  | { readonly type: 'cleanSave' };

export type HostToWebview =
  | { readonly type: 'stateSnapshot'; readonly snapshot: WebviewStateSnapshot }
  | TransientHostEvent
  | { readonly type: 'visibility'; readonly visible: boolean };

export type WebviewToHost = { readonly type: 'ready' };
