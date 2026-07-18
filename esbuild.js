const esbuild = require('esbuild');

const watch = process.argv.includes('--watch');

const common = {
  bundle: true,
  minify: !watch,
  sourcemap: watch,
  logLevel: 'info',
};

// extension host: node, commonjs, vscode stays external
const extension = {
  ...common,
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  external: ['vscode'],
};

// webview: browser, single iife, no frameworks
const webview = {
  ...common,
  entryPoints: ['media/webview.ts'],
  outfile: 'dist/webview.js',
  platform: 'browser',
  format: 'iife',
  target: 'es2020',
};

(async () => {
  if (watch) {
    const ctxExt = await esbuild.context(extension);
    const ctxWeb = await esbuild.context(webview);
    await Promise.all([ctxExt.watch(), ctxWeb.watch()]);
  } else {
    await Promise.all([esbuild.build(extension), esbuild.build(webview)]);
  }
})().catch(() => process.exit(1));
