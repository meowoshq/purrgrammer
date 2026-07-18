import {
  CatConfig,
  HostToWebview,
  TransientHostEvent,
  WebviewStateSnapshot,
} from '../protocol';
import {
  selectWebviewSnapshot,
  webviewProjectionChanged,
  webviewSnapshotsEqual,
} from './selectors';
import { ExtensionState } from './model';
import { Disposable, ExtensionStateStore } from './store';

export const MAX_QUEUED_TREATS = 12;
export const MAX_QUEUED_TROPHIES = 64;

type Deliver = (message: HostToWebview) => void;

export class PanelDeliveryCoordinator {
  private ready = false;
  private queue: TransientHostEvent[] = [];

  constructor(
    private snapshot: WebviewStateSnapshot,
    private readonly deliver: Deliver
  ) {}

  setSnapshot(snapshot: WebviewStateSnapshot): void {
    if (webviewSnapshotsEqual(this.snapshot, snapshot)) {
      return;
    }
    this.snapshot = snapshot;
    if (this.ready) {
      this.deliver({ type: 'stateSnapshot', snapshot });
    }
  }

  markReady(): void {
    this.ready = true;
    this.deliver({ type: 'stateSnapshot', snapshot: this.snapshot });
    const pending = this.queue;
    this.queue = [];
    for (const event of pending) {
      this.deliver(event);
    }
  }

  markNotReady(): void {
    this.ready = false;
  }

  sendTransient(event: TransientHostEvent): void {
    if (this.ready) {
      this.deliver(event);
      return;
    }
    if (event.type === 'cleanSave') {
      if (this.queue.some((queued) => queued.type === 'cleanSave')) {
        return;
      }
    } else if (event.type === 'bugFixed') {
      if (
        this.queue.some(
          (queued) => queued.type === 'bugFixed' && queued.eventId === event.eventId
        )
      ) {
        return;
      }
      this.dropOldestOfType('bugFixed', MAX_QUEUED_TROPHIES);
    } else {
      this.dropOldestOfType('treat', MAX_QUEUED_TREATS);
    }
    this.queue.push(event);
  }

  private dropOldestOfType(
    type: Extract<TransientHostEvent['type'], 'bugFixed' | 'treat'>,
    maximum: number
  ): void {
    const count = this.queue.filter((event) => event.type === type).length;
    if (count < maximum) {
      return;
    }
    const oldest = this.queue.findIndex((event) => event.type === type);
    if (oldest >= 0) {
      this.queue.splice(oldest, 1);
    }
  }
}

export class PanelStateProjection implements Disposable {
  private projectedState: ExtensionState;
  private readonly subscription: Disposable;
  private disposed = false;

  constructor(
    private readonly store: ExtensionStateStore,
    private readonly getCat: () => CatConfig,
    private readonly coordinator: PanelDeliveryCoordinator
  ) {
    this.projectedState = store.getState();
    this.subscription = store.subscribe((state) => {
      const changed = webviewProjectionChanged(this.projectedState, state);
      this.projectedState = state;
      if (changed) {
        this.coordinator.setSnapshot(selectWebviewSnapshot(state, this.getCat()));
      }
    });
  }

  refreshCat(): void {
    if (!this.disposed) {
      this.coordinator.setSnapshot(
        selectWebviewSnapshot(this.store.getState(), this.getCat())
      );
    }
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.subscription.dispose();
  }
}
