import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

interface Manifest {
  name: string;
  displayName: string;
  publisher: string;
  repository: { type: string; url: string };
  contributes: {
    viewsContainers: { panel: { id: string; title: string }[] };
    views: Record<string, { id: string }[]>;
    commands: { command: string; title: string }[];
    configuration: { title: string; properties: Record<string, unknown> };
  };
}

const root = process.cwd();
const manifest = JSON.parse(
  readFileSync(path.join(root, 'package.json'), 'utf8')
) as Manifest;
const extensionSource = readFileSync(path.join(root, 'src', 'extension.ts'), 'utf8');
const panelSource = readFileSync(path.join(root, 'src', 'panel.ts'), 'utf8');
const statusSource = readFileSync(path.join(root, 'src', 'statusBar.ts'), 'utf8');

test('manifest exposes the canonical purrgrammer extension identity', () => {
  assert.equal(manifest.name, 'purrgrammer');
  assert.equal(manifest.displayName, 'Purrgrammer');
  assert.equal(manifest.publisher, 'meowos');
  assert.equal(`${manifest.publisher}.${manifest.name}`, 'meowos.purrgrammer');
  assert.deepEqual(manifest.repository, {
    type: 'git',
    url: 'https://github.com/meowoshq/purrgrammer.git',
  });
});

test('command registration and manifest contribution IDs remain consistent after rename', () => {
  const commands = manifest.contributes.commands.map(({ command }) => command);
  assert.deepEqual(commands, [
    'purrgrammer.adopt',
    'purrgrammer.showPanel',
    'purrgrammer.setCiToken',
    'purrgrammer.clearCiToken',
  ]);
  for (const command of commands) {
    assert.match(extensionSource, new RegExp(`registerCommand\\('${command.replace('.', '\\.')}'`));
  }
  assert.match(extensionSource, /executeCommand\('purrgrammer\.panel\.focus'\)/);
  assert.match(statusSource, /'purrgrammer\.showPanel'/);
});

test('view container, view, and configuration namespaces use only purrgrammer', () => {
  const container = manifest.contributes.viewsContainers.panel[0];
  assert.equal(container.id, 'purrgrammer');
  assert.equal(container.title, 'Purrgrammer');
  assert.equal(manifest.contributes.views.purrgrammer[0].id, 'purrgrammer.panel');
  assert.match(panelSource, /viewId = 'purrgrammer\.panel'/);
  assert.equal(manifest.contributes.configuration.title, 'Purrgrammer');
  assert.deepEqual(Object.keys(manifest.contributes.configuration.properties).sort(), [
    'purrgrammer.ci.pollSeconds',
    'purrgrammer.idleMinutes',
  ]);
});
