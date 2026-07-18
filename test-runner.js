const esbuild = require('esbuild');
const { mkdtempSync, readdirSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const filters = process.argv.slice(2);
const testRoot = path.join(__dirname, 'test');
const testFiles = readdirSync(testRoot)
  .filter((file) => file.endsWith('.test.ts'))
  .filter((file) => filters.length === 0 || filters.some((filter) => file.includes(filter)))
  .sort()
  .map((file) => path.join(testRoot, file));

if (testFiles.length === 0) {
  console.error(`no test files matched: ${filters.join(', ')}`);
  process.exitCode = 1;
} else {
  const outputDir = mkdtempSync(path.join(tmpdir(), 'purrgrammer-tests-'));
  void run(outputDir);
}

async function run(outputDir) {
  try {
    await esbuild.build({
      entryPoints: testFiles,
      outdir: outputDir,
      entryNames: '[name]-[hash]',
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node18',
      sourcemap: 'inline',
      logLevel: 'silent',
    });
    const compiled = readdirSync(outputDir)
      .filter((file) => file.endsWith('.js'))
      .sort()
      .map((file) => path.join(outputDir, file));
    const result = spawnSync(process.execPath, ['--test', ...compiled], {
      stdio: 'inherit',
    });
    if (result.error) {
      throw result.error;
    }
    process.exitCode = result.status ?? 1;
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    rmSync(outputDir, { recursive: true, force: true });
  }
}
