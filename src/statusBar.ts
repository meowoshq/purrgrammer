import * as vscode from 'vscode';
import { CatConfig, Mood, Personality } from './protocol';
import { selectOperationalMood } from './state/selectors';
import { ExtensionStateStore } from './state/store';

const TOOLTIP: Record<Mood, string> = {
  Purring: 'acceptable conditions. carry on.',
  Hissing: 'there are bugs. i can see them. why can’t you.',
  Hairball: 'too many bugs. i am declaring an incident.',
  'Nap Mode': 'do not perceive me.',
  Zoomies: 'no thoughts. only velocity.',
  'Claws Out': 'the pipeline is red. i am not okay.',
};

function phrase(mood: Mood, personality: Personality): string {
  switch (personality) {
    case 'dramatic':
      return mood.toUpperCase();
    case 'aloof':
      return mood.toLowerCase();
    case 'anxious':
      return `${mood.toLowerCase()}?`;
    case 'feral':
      return mood.toLowerCase().replace(/\s/g, '');
  }
}

export class CatStatusBar implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;
  private readonly stateSubscription: vscode.Disposable;
  private mood: Mood;

  constructor(
    private readonly getCat: () => CatConfig,
    store: ExtensionStateStore
  ) {
    this.mood = selectOperationalMood(store.getState());
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.name = 'Purrgrammer';
    this.item.command = 'purrgrammer.showPanel';
    this.render();
    this.item.show();
    this.stateSubscription = store.subscribe((state) => {
      const mood = selectOperationalMood(state);
      if (mood !== this.mood) {
        this.mood = mood;
        this.render();
      }
    });
  }

  refresh(): void {
    this.render();
  }

  private render(): void {
    const cat = this.getCat();
    this.item.text = `$(pinned) ${cat.name}: ${phrase(this.mood, cat.personality)}`;
    this.item.tooltip = TOOLTIP[this.mood];
  }

  dispose(): void {
    this.stateSubscription.dispose();
    this.item.dispose();
  }
}
