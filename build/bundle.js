// Sandboxed preloads cannot load modules, so each is bundled into one file. The tools page gets its engines the same way, loaded only when a tool is used.
const { buildSync } = require('esbuild'), fs = require('node:fs');
const all = { bundle: true, target: 'chrome140', minify: true, legalComments: 'inline' };
buildSync({ ...all, entryPoints: ['src/preload/tab.js', 'src/preload/ui.js'], outdir: 'src/dist', platform: 'node', format: 'cjs', external: ['electron'] });
const lib = 'src/dist/lib', from = (p) => `node_modules/${p}`;
buildSync({ ...all, entryPoints: ['src/tools/pdf.js', 'src/tools/media.js', 'node_modules/qrcode-generator/dist/qrcode.mjs'], entryNames: '[name]', outdir: lib, platform: 'browser', format: 'esm', define: { 'process.env.NODE_ENV': '"production"' } });
// Fonts, languages and other finished files are copied again only when a library changed: many small files are slow on some disks.
const stamp = ['pdfjs-dist', 'tesseract.js', 'tesseract.js-core', '@tesseract.js-data/eng'].map((p) => require(`../${from(p)}/package.json`).version).join(), mark = `${lib}/copied.txt`;
if (!fs.existsSync(mark) || fs.readFileSync(mark, 'utf8') !== stamp) {
  const copy = (a, b) => fs.cpSync(from(a), `${lib}/${b}`, { recursive: true });
  copy('pdfjs-dist/build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'); for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) copy(`pdfjs-dist/${d}`, d);
  copy('tesseract.js/dist/worker.min.js', 'tesseract/worker.min.js'); copy('tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract/core.js');
  for (const l of ['eng', 'fra', 'ara']) copy(`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `lang/${l}.traineddata.gz`);
  fs.writeFileSync(mark, stamp);
}
