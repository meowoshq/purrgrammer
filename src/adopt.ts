import * as vscode from 'vscode';
import { CatConfig, Coat, Personality } from './protocol';

const STORAGE_KEY = 'purrgrammer.cat';

// no adoption -> poppy. grey british shorthair, purple collar, unimpressed.
export const POPPY: CatConfig = {
  name: 'Poppy',
  coat: 'grey',
  personality: 'aloof',
};

export function getCatConfig(ctx: vscode.ExtensionContext): CatConfig {
  return ctx.globalState.get<CatConfig>(STORAGE_KEY) ?? POPPY;
}

interface CoatItem extends vscode.QuickPickItem {
  coat: Coat;
}

interface PersonalityItem extends vscode.QuickPickItem {
  personality: Personality;
}

const COATS: CoatItem[] = [
  { coat: 'grey', label: 'grey', description: 'distinguished. judgmental.' },
  { coat: 'orange', label: 'orange', description: 'one brain cell, held with confidence' },
  { coat: 'tabby', label: 'tabby', description: 'stripes. built-in camouflage for ignoring you' },
  { coat: 'tuxedo', label: 'tuxedo', description: 'formalwear at all times. still skips your standup' },
  { coat: 'calico', label: 'calico', description: 'three colors. zero apologies' },
  { coat: 'void', label: 'void', description: 'a cat-shaped absence of light' },
  { coat: 'white', label: 'white', description: 'sheds on everything you love' },
];

const PERSONALITIES: PersonalityItem[] = [
  { personality: 'dramatic', label: 'dramatic', description: 'everything is an event' },
  { personality: 'aloof', label: 'aloof', description: 'she will react when she gets around to it' },
  { personality: 'anxious', label: 'anxious', description: 'already worried about your unsaved changes' },
  { personality: 'feral', label: 'feral', description: 'do not make direct eye contact' },
];

export async function runAdoptFlow(
  ctx: vscode.ExtensionContext
): Promise<CatConfig | undefined> {
  const name = await vscode.window.showInputBox({
    title: 'adopt a cat (1/3)',
    prompt: 'her name. choose carefully, she will outlive your side projects.',
    placeHolder: 'poppy',
    validateInput: (v) => (v.trim().length === 0 ? 'she needs a name. she has standards.' : undefined),
  });
  if (name === undefined) {
    return undefined;
  }

  const coat = await vscode.window.showQuickPick(COATS, {
    title: 'adopt a cat (2/3)',
    placeHolder: 'coat. this is cosmetic. she is not.',
  });
  if (!coat) {
    return undefined;
  }

  const personality = await vscode.window.showQuickPick(PERSONALITIES, {
    title: 'adopt a cat (3/3)',
    placeHolder: 'personality. you do not get to change this later. neither does she.',
  });
  if (!personality) {
    return undefined;
  }

  const cat: CatConfig = {
    name: name.trim(),
    coat: coat.coat,
    personality: personality.personality,
  };
  await ctx.globalState.update(STORAGE_KEY, cat);
  void vscode.window.showInformationMessage(
    `${cat.name} lives in your panel now. she has already formed opinions about your indentation.`
  );
  return cat;
}
