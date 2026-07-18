import * as vscode from 'vscode';
import { CatConfig, Mood, Personality } from './protocol';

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
  private mood: Mood = 'Purring';

  constructor(private readonly getCat: () => CatConfig) {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.name = 'purrmetheus';
    this.item.command = 'purrmetheus.showPanel';
    this.render();
    this.item.show();
  }

  update(mood: Mood): void {
    this.mood = mood;
    this.render();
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
    this.item.dispose();
  }
}
