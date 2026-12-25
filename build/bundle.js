// Sandboxed preloads cannot load modules, so each is bundled into one file.
require('esbuild').buildSync({ entryPoints: ['src/preload/tab.js', 'src/preload/ui.js'], outdir: 'src/dist', bundle: true, platform: 'node', format: 'cjs', external: ['electron'], target: 'chrome140', minify: true, legalComments: 'inline' });
