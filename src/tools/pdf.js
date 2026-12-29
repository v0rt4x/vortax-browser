// PDF work, all inside the page: nothing is uploaded. Files go in as { name, data } and come out the same way.
import * as pdfjs from 'pdfjs-dist';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFStream, PDFNumber, PDFString, PDFHexString, StandardFonts, rgb, degrees, pushGraphicsState, popGraphicsState, concatTransformationMatrix, decodePDFRawStream } from '@cantoo/pdf-lib';
import Tesseract from 'tesseract.js';
import { zipSync, unzipSync, zlibSync, strToU8 } from 'fflate';
export { paragraphs, words, diff, summary } from './text.js';
import { layout } from './text.js';
export * from './office.js';

const LIB = `${location.origin}/lib/`;
// Workers cannot load from vortax:// themselves, so they are given their code, and the page fetches everything else for them.
const file = (p) => fetch(LIB + p), started = file('pdf.worker.min.mjs').then((r) => r.blob()).then((b) => { pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(b); });
export const zip = (files) => zipSync(Object.fromEntries(files.map((f) => [f.name, f.data])), { level: 6 });
export const stem = (n) => n.replace(/\.[^.]+$/, '');
export class NeedPassword extends Error {}

// ---- reading and drawing pages
export async function open(data, password) {
  await started; try { return await pdfjs.getDocument({ data: data.slice(), password, useWorkerFetch: false, cMapUrl: `${LIB}cmaps/`, cMapPacked: true, standardFontDataUrl: `${LIB}standard_fonts/`, wasmUrl: `${LIB}wasm/`, iccUrl: `${LIB}iccs/`, isEvalSupported: false, enableXfa: false }).promise; } catch (e) {
    if (e.name === 'PasswordException') throw new NeedPassword(password ? 'That password does not open this file.' : 'This PDF is locked. Unlock it first, or type its password.');
    throw new Error('This file is damaged or is not a PDF. The Repair tool may help.');
  }
}
export async function draw(page, scale, canvas = document.createElement('canvas')) {
  const v = page.getViewport({ scale }), most = Math.min(1, 9000 / Math.max(v.width, v.height)), w = most < 1 ? page.getViewport({ scale: scale * most }) : v;
  canvas.width = Math.ceil(w.width); canvas.height = Math.ceil(w.height); const c = canvas.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: c, viewport: w, background: '#fff' }).promise; return canvas;
}
export const bytes = async (canvas, type = 'image/jpeg', q = 0.9) => new Uint8Array(await (await new Promise((r) => canvas.toBlob(r, type, q))).arrayBuffer());
export async function eachPage(data, fn, tell) { const d = await open(data); try { const out = []; for (let i = 1; i <= d.numPages; i++) { tell?.(i, d.numPages); const p = await d.getPage(i); out.push(await fn(p, i, d)); p.cleanup(); } return out; } finally { d.loadingTask.destroy(); } }
export const read = (data, tell, pictures = true) => eachPage(data, (p, i) => layout(p, pictures ? (s) => draw(p, s) : null, pdfjs.OPS), tell);

// ---- changing pages
export async function load(data, password = '') {
  try { return await PDFDocument.load(data, { password, throwOnInvalidObject: false, updateMetadata: false }); } catch (e) { if (/encrypt|password/i.test(e.message + e.name)) throw new NeedPassword(password ? 'That password does not open this file.' : 'This PDF is locked. Unlock it first, or type its password.'); throw new Error('This file is damaged or is not a PDF. The Repair tool may help.'); }
}
export const save = (doc) => doc.save({ useObjectStreams: true, updateFieldAppearances: false });
// A new file with only the chosen pages, so nothing of the others stays behind in it.
// Links and forms can point at the other pages, so those are emptied while copying and put back after.
export async function take(doc, list) {
  const out = await PDFDocument.create(), held = doc.getPages().filter((_, i) => !list.includes(i)).map((p) => [p.node, [...p.node.entries()].filter(([k]) => !['/Type', '/Parent'].includes(String(k)))]); for (const [n, es] of held) for (const [k] of es) n.delete(k);
  try { for (const p of await out.copyPages(doc, list)) out.addPage(p); } finally { for (const [n, es] of held) for (const [k, v] of es) n.set(k, v); } return out;
}
// "1-3, 7, 9-" as page indexes
export function ranges(text, count) {
  const out = []; for (const part of String(text).split(/[,;\s]+/).filter(Boolean)) { const m = /^(\d+)?(-)?(\d+)?$/.exec(part); if (!m || (!m[1] && !m[3])) throw new Error(`"${part}" is not a page or a range. Write it like 1-3, 5.`);
    const a = Number(m[1] || 1), b = m[2] ? Math.min(count, Number(m[3] || count)) : a; if (a < 1 || a > count || b < a) throw new Error(`This file has ${count} pages, so "${part}" does not fit.`); out.push(Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i)); } return out;
}
export const some = (text, count) => (String(text || '').trim() ? [...new Set(ranges(text, count).flat())] : Array.from({ length: count }, (_, i) => i));
// Draw on a page the way a person sees it: from its lower left corner, whatever its rotation and crop.
export function onto(page, fn) {
  const { x, y, width: w, height: h } = page.getCropBox(), r = ((page.getRotation().angle % 360) + 360) % 360;
  const m = { 0: [1, 0, 0, 1, x, y], 90: [0, 1, -1, 0, x + w, y], 180: [-1, 0, 0, -1, x + w, y + h], 270: [0, -1, 1, 0, x, y + h] }[r] || [1, 0, 0, 1, x, y];
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...m)); fn(...(r % 180 ? [h, w] : [w, h])); page.pushOperators(popGraphicsState());
}
const plain = /^[\x20-\x7e\xa0-\xff\u20ac\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]*$/; // what the built-in PDF letters can write
const colour = (h) => rgb(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
// Words as real text where the built-in letters have them, else (Arabic, emoji) as a sharp picture.
export async function writer(doc, { font = 'sans-serif', bold = false } = {}) {
  const f = await doc.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica), c = document.createElement('canvas').getContext('2d');
  return async (text, size, color = '#000000') => {
    if (font === 'sans-serif' && plain.test(text)) return { width: f.widthOfTextAtSize(text, size), draw: (p, x, y, o = {}) => p.drawText(text, { x, y, size, font: f, color: colour(color), ...o }) };
    const k = 4, css = `${bold ? 'bold ' : ''}${size * k}px ${font}, "Segoe UI", sans-serif`; c.font = css; const width = c.measureText(text).width / k + size * 0.3;
    c.canvas.width = Math.max(1, Math.ceil(width * k)); c.canvas.height = Math.ceil(size * k * 1.5); c.font = css; c.fillStyle = color; c.textBaseline = 'alphabetic'; c.fillText(text, size * k * 0.15, size * k * 1.1);
    const img = await doc.embedPng(await bytes(c.canvas, 'image/png')); return { width, draw: (p, x, y, o = {}) => p.drawImage(img, { x, y: y - size * 0.4, width, height: size * 1.5, ...o }) };
  };
}
export async function picture(doc, data) {
  if (data[0] === 0xff && data[1] === 0xd8 && !turned(data)) return doc.embedJpg(data).catch(() => redraw(doc, data)); if (data[0] === 0x89 && data[1] === 0x50) return doc.embedPng(data).catch(() => redraw(doc, data)); return redraw(doc, data);
}
const turned = (d) => { for (let i = 2; i + 9 < d.length && d[i] === 0xff && d[i + 1] !== 0xda; i += 2 + (d[i + 2] << 8 | d[i + 3])) if (d[i + 1] === 0xe1 && d[i + 4] === 0x45 && d[i + 5] === 0x78) return true; return false; }; // photos from phones carry their rotation there
export async function bitmap(data) { try { return await createImageBitmap(new Blob([data])); } catch { throw new Error('That picture cannot be opened.'); } }
async function redraw(doc, data) { const b = await bitmap(data), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); return data[0] === 0xff ? doc.embedJpg(await bytes(c)) : doc.embedPng(await bytes(c, 'image/png')); }

export async function merge(files) { const out = await PDFDocument.create(); for (const f of files) { const d = await load(f.data); for (const p of await out.copyPages(d, d.getPageIndices())) out.addPage(p); } return save(out); }
export async function rotate(data, angle, pages) { const d = await load(data); for (const i of some(pages, d.getPageCount())) { const p = d.getPage(i); p.setRotation(degrees((((p.getRotation().angle + angle) % 360) + 360) % 360)); } return save(d); }
export async function crop(data, boxes) { // boxes: page index -> [left, bottom, right, top] as shares of the page seen
  const d = await load(data); for (const [i, [l, b, r, t]] of boxes) { const p = d.getPage(i), c = p.getCropBox(), a = ((p.getRotation().angle % 360) + 360) % 360;
    const [x0, y0, x1, y1] = { 0: [l, b, r, t], 90: [1 - t, l, 1 - b, r], 180: [1 - r, 1 - t, 1 - l, 1 - b], 270: [b, 1 - r, t, 1 - l] }[a] || [l, b, r, t]; p.setCropBox(c.x + x0 * c.width, c.y + y0 * c.height, (x1 - x0) * c.width, (y1 - y0) * c.height); }
  return save(d);
}
const SPOT = { tl: [0, 1], tc: [0.5, 1], tr: [1, 1], c: [0.5, 0.5], bl: [0, 0], bc: [0.5, 0], br: [1, 0] };
export async function watermark(data, { text, image, size = 48, opacity = 0.25, angle = 45, color = '#808080', where = 'c', pages }) {
  const d = await load(data), img = image && await picture(d, image), t = !img && await (await writer(d, { bold: true }))(text, size, color);
  for (const i of some(pages, d.getPageCount())) { const p = d.getPage(i); onto(p, (w, h) => {
    const iw = img ? Math.min(w * 0.9, size * 4) : t.width, ih = img ? iw * img.height / img.width : size * 0.72, a = angle * Math.PI / 180, put = (cx, cy) => { const x = cx - (iw * Math.cos(a) - ih * Math.sin(a)) / 2, y = cy - (iw * Math.sin(a) + ih * Math.cos(a)) / 2, o = { opacity, rotate: degrees(angle) }; if (img) p.drawImage(img, { x, y, width: iw, height: ih, ...o }); else t.draw(p, x, y, o); };
    if (where === 'tile') { const s = Math.max(iw, ih) * 1.25 + 40; for (let y = s / 2; y < h + s / 2; y += s * 0.7) for (let x = s / 2; x < w + s / 2; x += s) put(x, y); } else { const bw = Math.abs(iw * Math.cos(a)) + Math.abs(ih * Math.sin(a)), bh = Math.abs(iw * Math.sin(a)) + Math.abs(ih * Math.cos(a)), [sx, sy] = SPOT[where]; put(24 + bw / 2 + sx * (w - 48 - bw), 24 + bh / 2 + sy * (h - 48 - bh)); }
  }); } return save(d);
}
export async function numbers(data, { where = 'bc', format = '{n}', start = 1, size = 11, color = '#000000', pages }) {
  const d = await load(data), w = await writer(d), list = some(pages, d.getPageCount()); let n = Number(start);
  for (const i of list) { const p = d.getPage(i), t = await w(format.replaceAll('{n}', n).replaceAll('{total}', Number(start) + list.length - 1), size, color), [sx, sy] = SPOT[where]; onto(p, (pw, ph) => t.draw(p, 30 + sx * (pw - 60 - t.width), sy ? ph - 24 - size : 24)); n++; } return save(d);
}
export async function protect(data, password) { if (!password) throw new Error('Type a password for the file.'); const d = await load(data); d.encrypt({ userPassword: password, ownerPassword: password, permissions: { printing: 'highResolution', modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true } }); return d.save({ useObjectStreams: false }); }
export async function unlock(data, password) { const d = await load(data, password); return save(await take(d, d.getPageIndices())); }
const PAPER = { a4: [595.28, 841.89], letter: [612, 792] };
export async function fromPictures(files, { paper = 'a4', margin = 0, turn = 'auto' }) {
  const d = await PDFDocument.create(); for (const f of files) { const im = await picture(d, f.data), m = Number(margin); let s = PAPER[paper] || [im.width * 0.75 + 2 * m, im.height * 0.75 + 2 * m]; if (PAPER[paper] && (turn === 'wide' || (turn === 'auto' && im.width > im.height))) s = [s[1], s[0]];
    const k = Math.min((s[0] - 2 * m) / im.width, (s[1] - 2 * m) / im.height), w = im.width * k, h = im.height * k; d.addPage(s).drawImage(im, { x: (s[0] - w) / 2, y: (s[1] - h) / 2, width: w, height: h }); } return save(d);
}
export async function toPictures(data, { type = 'jpg', dpi = 150, pages }, tell) {
  const want = new Set(some(pages, (await load(data).catch(() => null))?.getPageCount() ?? 1e4)), out = []; await eachPage(data, async (p, i) => { if (want.has(i - 1)) out.push({ name: `${i}.${type}`, data: await bytes(await draw(p, dpi / 72), type === 'png' ? 'image/png' : 'image/jpeg', 0.92) }); }, tell); return out;
}
const stamp = (page, img) => { const s = page.getSize(); page.drawImage(img, { x: 0, y: 0, ...s }); };
// Pages as pictures. `mark` may paint on the picture first; pages it returns false for stay as they are.
async function asPictures(data, only, mark, tell, dpi = 200) {
  const src = await load(data), out = await PDFDocument.create(), pics = new Map(); await eachPage(data, async (p, i) => { if (!only(i - 1)) return; const c = await draw(p, dpi / 72), v = p.getViewport({ scale: 1 }); mark?.(c, i - 1); pics.set(i - 1, [await bytes(c, 'image/jpeg', 0.88), v.width, v.height]); }, tell);
  for (const i of pics.keys()) for (const k of ['Contents', 'Resources', 'Annots', 'Thumb', 'PieceInfo', 'Metadata']) src.getPage(i).node.delete(PDFName.of(k)); // links between pages must not carry the old page along
  const kept = src.getPageIndices().filter((i) => !pics.has(i)), copies = await out.copyPages(src, kept);
  for (const i of src.getPageIndices()) { const x = pics.get(i); if (x) stamp(out.addPage([x[1], x[2]]), await out.embedJpg(x[0])); else out.addPage(copies[kept.indexOf(i)]); } return out;
}
export async function redact(data, marks, tell) { // marks: page index -> [[x, y, w, h] as shares, from the top left]
  if (!marks.size) throw new Error('Draw a box over what has to go.');
  return save(await asPictures(data, (i) => marks.has(i), (c, i) => { const g = c.getContext('2d'); g.fillStyle = '#000'; for (const [x, y, w, h] of marks.get(i)) g.fillRect(Math.floor(x * c.width), Math.floor(y * c.height), Math.ceil(w * c.width) + 1, Math.ceil(h * c.height) + 1); }, tell));
}
export async function repair(data, tell) {
  let end = -1; for (let i = data.length - 6; i > 0 && end < 0; i--) if (data[i] === 0x65 && String.fromCharCode(...data.subarray(i, i + 6)) === 'endobj') end = i + 6;
  for (const part of [data, data.subarray(0, end)]) if (part.length) try { const d = await PDFDocument.load(part, { throwOnInvalidObject: false, updateMetadata: false }), n = d.getPageCount(); // whole, then without its broken tail
    if (n) { const r = await save(await take(d, d.getPageIndices())); const t = await open(r); const same = t.numPages === n; t.loadingTask.destroy(); if (same) return { data: r, note: `${n} ${n > 1 ? 'pages' : 'page'} saved.` }; } } catch (e) { if (/encrypt/i.test(e.message)) throw new NeedPassword('This PDF is locked. Unlock it first.'); }
  const d = await PDFDocument.create(); let lost = 0; const pdf = await open(data); for (let i = 1; i <= pdf.numPages; i++) { tell?.(i, pdf.numPages); try { const p = await pdf.getPage(i), v = p.getViewport({ scale: 1 }); stamp(d.addPage([v.width, v.height]), await d.embedJpg(await bytes(await draw(p, 200 / 72)))); } catch { lost++; } } pdf.loadingTask.destroy();
  if (!d.getPageCount()) throw new Error('Nothing in this file could be saved.'); return { data: await save(d), note: `${d.getPageCount()} pages saved as pictures${lost ? `, ${lost} could not be read` : ''}.` };
}

// ---- smaller files: pictures inside are what makes a PDF big
const LEVEL = { light: [2000, 0.8], normal: [1400, 0.65], strong: [900, 0.45] };
export async function compress(data, level = 'normal', tell) {
  const [side, q] = LEVEL[level], d = await load(data), all = d.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')); let n = 0;
  for (const [ref, o] of all) { tell?.(++n, all.length); try {
    const g = (k) => o.dict.lookup(PDFName.of(k)), filter = [g('Filter')].flatMap((f) => (f instanceof PDFArray ? f.asArray() : [f])).map((f) => (f ? String(f) : '')).join(), w = g('Width').asNumber(), h = g('Height').asNumber(); if (g('ImageMask') || g('Mask') || g('Decode') || o.contents.length < 8000 || (g('BitsPerComponent')?.asNumber() ?? 8) !== 8) continue;
    const c = document.createElement('canvas'), k = Math.min(1, side / Math.max(w, h)); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    if (filter === '/DCTDecode') { if (jpegParts(o.contents) === 4) continue; const b = await createImageBitmap(new Blob([o.contents])); x.drawImage(b, 0, 0, c.width, c.height); }
    else if (filter === '/FlateDecode' || !filter) { const px = pixels(o, w, h, g('ColorSpace'), g('DecodeParms')); if (!px) continue; x.drawImage(await createImageBitmap(px), 0, 0, c.width, c.height); } else continue;
    const small = await bytes(c, 'image/jpeg', q); if (small.length > o.contents.length * 0.92) continue;
    const dict = o.dict.clone(); dict.delete(PDFName.of('DecodeParms')); for (const [a, b] of [['Filter', PDFName.of('DCTDecode')], ['ColorSpace', PDFName.of('DeviceRGB')], ['Width', PDFNumber.of(c.width)], ['Height', PDFNumber.of(c.height)], ['BitsPerComponent', PDFNumber.of(8)], ['Length', PDFNumber.of(small.length)]]) dict.set(PDFName.of(a), b); d.context.assign(ref, PDFRawStream.of(dict, small));
  } catch { /* a picture in a rare format stays as it is */ } }
  const out = await save(await take(d, d.getPageIndices())); return out.length < data.length ? out : data;
}
const jpegParts = (d) => { for (let i = 2; i + 9 < d.length; i += 2 + (d[i + 2] << 8 | d[i + 3])) if (d[i] === 0xff && d[i + 1] >= 0xc0 && d[i + 1] <= 0xc2) return d[i + 9]; return 0; };
function pixels(o, w, h, cs, parms) {
  const name = cs instanceof PDFArray ? String(cs.get(0)) : String(cs), n = name === '/DeviceRGB' || name === '/CalRGB' ? 3 : name === '/DeviceGray' || name === '/CalGray' ? 1 : name === '/ICCBased' ? cs.lookup(1).dict.lookup(PDFName.of('N')).asNumber() : 0; if (n !== 3 && n !== 1) return null;
  const guess = parms instanceof PDFDict ? parms.lookup(PDFName.of('Predictor'))?.asNumber() ?? 1 : 1, dict = o.dict.clone(); dict.delete(PDFName.of('DecodeParms')); const raw = decodePDFRawStream(PDFRawStream.of(dict, o.contents)).decode(), row = w * n; let px = raw;
  if (guess >= 10) { if (raw.length < (row + 1) * h) return null; px = new Uint8Array(row * h); for (let y = 0; y < h; y++) { const t = raw[y * (row + 1)]; for (let i = 0; i < row; i++) { const a = i >= n ? px[y * row + i - n] : 0, b = y ? px[(y - 1) * row + i] : 0, c = y && i >= n ? px[(y - 1) * row + i - n] : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); px[y * row + i] = raw[y * (row + 1) + 1 + i] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][t]; } } } else if (guess !== 1 || raw.length < row * h) return null;
  const im = new ImageData(w, h); for (let i = 0; i < w * h; i++) { im.data[i * 4] = px[i * n]; im.data[i * 4 + 1] = px[i * n + (n > 1)]; im.data[i * 4 + 2] = px[i * n + 2 * (n > 1)]; im.data[i * 4 + 3] = 255; } return im;
}

// ---- words in scans
let reader = null, readerLang = '';
export async function ocr(data, lang, tell) {
  if (!reader || readerLang !== lang) { await reader?.terminate(); const langs = Object.fromEntries(await Promise.all(lang.split('+').map(async (l) => [`${l}.traineddata.gz`, URL.createObjectURL(await (await file(`lang/${l}.traineddata.gz`)).blob())]))); // languages handed over as data make the library hang, so its own download is pointed at them
    const own = URL.createObjectURL(new Blob([`{const get=fetch,own=${JSON.stringify(langs)};self.fetch=(u)=>get(own[String(u).split('/').pop()])}\n`, await (await file('tesseract/core.js')).blob(), '\n', await (await file('tesseract/worker.min.js')).blob()], { type: 'text/javascript' }));
    reader = await Tesseract.createWorker(lang, 1, { workerPath: own, langPath: 'vortax://tools/lib/lang', workerBlobURL: false, cacheMethod: 'none' }); readerLang = lang; }
  const d = await load(data); let found = 0;
  await eachPage(data, async (p, i) => {
    if ((await p.getTextContent()).items.some((t) => t.str.trim())) return; // has real words already
    const c = await draw(p, 200 / 72), r = await reader.recognize(c, { pdfTextOnly: true }, { pdf: true, text: true }); if (!r.data.text.trim()) return; found++;
    const [layer] = await d.embedPdf(new Uint8Array(r.data.pdf)), page = d.getPage(i - 1); onto(page, (width, height) => page.drawPage(layer, { x: 0, y: 0, width, height }));
  }, tell); return { data: found ? await save(d) : data, found };
}

// ---- PDF/A-2b: fonts inside, a colour profile, a label, nothing that runs or hides
export async function archive(data, icc, tell) {
  const bare = new Set(), first = await load(data), n = PDFName.of, dictOf = (x) => (x instanceof PDFDict ? x : null);
  const holds = (font) => { const kind = String(font.lookup(n('Subtype'))); if (kind === '/Type3') return true; const f = kind === '/Type0' ? font.lookup(n('DescendantFonts'))?.lookup(0) : font, fd = dictOf(f?.lookup(n('FontDescriptor'))); return !!fd && ['FontFile', 'FontFile2', 'FontFile3'].some((k) => fd.has(n(k))); };
  const look = (res, seen) => { if (!(res instanceof PDFDict) || seen.has(res)) return true; seen.add(res); for (const [, v] of dictOf(res.lookup(n('Font')))?.entries() || []) if (!holds(first.context.lookup(v))) return false; for (const [, v] of dictOf(res.lookup(n('XObject')))?.entries() || []) { const x = first.context.lookup(v); if (x instanceof PDFStream && !look(x.dict.lookup(n('Resources')), seen)) return false; } return true; };
  first.getPages().forEach((p, i) => { if (!look(p.node.Resources(), new Set())) bare.add(i); }); first.getPages().forEach((p) => { p.node.delete(n('AA')); p.node.delete(n('Annots')); });
  const d = await asPictures(data, (i) => bare.has(i), null, tell); for (const p of d.getPages()) for (const k of ['AA', 'Annots', 'PieceInfo', 'Metadata']) p.node.delete(n(k));
  const now = new Date(), t = now.toISOString().slice(0, 19) + 'Z', id = PDFHexString.of([...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')); d.setCreationDate(now); d.setModificationDate(now); d.setProducer('VORTAX'); d.setCreator('VORTAX');
  const xmp = `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" pdfaid:part="2" pdfaid:conformance="B" xmp:CreateDate="${t}" xmp:ModifyDate="${t}" xmp:CreatorTool="VORTAX" pdf:Producer="VORTAX"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  const ref = d.context.register(d.context.stream(strToU8(xmp), { Type: 'Metadata', Subtype: 'XML' })), prof = d.context.register(d.context.stream(zlibSync(icc), { N: 3, Filter: 'FlateDecode' })); d.catalog.set(n('Metadata'), ref);
  d.catalog.set(n('OutputIntents'), d.context.obj([d.context.obj({ Type: 'OutputIntent', S: 'GTS_PDFA1', OutputConditionIdentifier: PDFString.of('sRGB IEC61966-2.1'), Info: PDFString.of('sRGB IEC61966-2.1'), DestOutputProfile: prof })])); d.context.trailerInfo.ID = d.context.obj([id, id]);
  return { data: await save(d), pictures: bare.size };
}

// ---- what a person put on the pages in the editor. Places are shares of the page seen, from its top left.
export async function apply(data, items) {
  const d = await load(data), fonts = {}, form = items.some((x) => x.kind.startsWith('f-')) ? d.getForm() : null; let n = Date.now() % 1e6;
  for (const it of items) {
    const p = d.getPage(it.page); let W, H; onto(p, (w, h) => { W = w; H = h; }); const x = it.x * W, w = it.w * W, h = it.h * H, y = H - it.y * H - h, color = colour(it.color || '#000000');
    if (it.kind.startsWith('f-')) { const c = p.getCropBox(), a = ((p.getRotation().angle % 360) + 360) % 360; if (a) throw new Error('Fields cannot go on a rotated page. Use the Rotate tool first.'); const box = { x: c.x + x, y: c.y + y, width: w, height: h, borderWidth: 1 }, name = `${it.name || it.kind.slice(2)}.${n++}`;
      if (it.kind === 'f-text') { const f = form.createTextField(name); f.addToPage(p, box); f.setFontSize(Math.min(12, h * 0.6)); } if (it.kind === 'f-check') form.createCheckBox(name).addToPage(p, box); if (it.kind === 'f-list') { const f = form.createDropdown(name); f.setOptions((it.text || '').split('\n').map((s) => s.trim()).filter(Boolean)); f.addToPage(p, box); f.setFontSize(Math.min(12, h * 0.6)); } continue; }
    const lines = it.kind === 'text' ? await Promise.all((it.text || '').split('\n').map(async (s) => (await (fonts[`${it.font}${it.bold}`] ||= writer(d, { font: it.font || 'sans-serif', bold: it.bold })))(s, it.size, it.color))) : null, img = it.kind === 'image' ? await picture(d, it.data) : null;
    onto(p, () => {
      if (lines) lines.forEach((l, i) => l.draw(p, x, y + h - it.size * (1 + i * 1.3)));
      if (img) p.drawImage(img, { x, y, width: w, height: h });
      if (it.kind === 'box') p.drawRectangle({ x, y, width: w, height: h, borderColor: color, borderWidth: it.line }); if (it.kind === 'round') p.drawEllipse({ x: x + w / 2, y: y + h / 2, xScale: w / 2, yScale: h / 2, borderColor: color, borderWidth: it.line });
      if (it.kind === 'cover') p.drawRectangle({ x, y, width: w, height: h, color: rgb(1, 1, 1) }); if (it.kind === 'mark') p.drawRectangle({ x, y, width: w, height: h, color, opacity: 0.35, blendMode: 'Multiply' });
      if (it.kind === 'pen' || it.kind === 'arrow') { const at = it.points.map(([px, py]) => ({ x: x + px * w, y: y + (1 - py) * h })), seg = (a, b) => p.drawLine({ start: a, end: b, thickness: it.line, color, lineCap: 1 }); at.slice(1).forEach((q, i) => seg(at[i], q)); if (it.kind === 'arrow') { const [a, b] = at, t = Math.atan2(b.y - a.y, b.x - a.x), s = 6 + it.line * 3; for (const k of [2.6, -2.6]) seg(b, { x: b.x + s * Math.cos(t + k), y: b.y + s * Math.sin(t + k) }); } }
    });
  } return save(d);
}
const kindOf = (f) => ({ PDFTextField: 'text', PDFCheckBox: 'check', PDFDropdown: 'list', PDFOptionList: 'list', PDFRadioGroup: 'list' }[f.constructor.name] || (f.setText ? 'text' : f.check ? 'check' : f.getOptions ? 'list' : ''));
export async function fields(data) { const d = await load(data); return d.getForm().getFields().filter((f) => kindOf(f) && !f.isReadOnly()).map((f) => ({ name: f.getName(), kind: kindOf(f), value: kindOf(f) === 'text' ? f.getText() || '' : kindOf(f) === 'check' ? f.isChecked() : [f.getSelected()].flat()[0] || '', options: f.getOptions?.(), long: f.isMultiline?.() })); }
export async function fill(data, values, flat) {
  const d = await load(data), form = d.getForm(); for (const f of form.getFields()) { if (!(f.getName() in values)) continue; const v = values[f.getName()], k = kindOf(f); if (k === 'text') { if (!plain.test(v.replace(/\n/g, ''))) throw new Error(`"${v.slice(0, 20)}" has letters this form cannot hold. Use Edit PDF to write it on top.`); f.setText(v); } else if (k === 'check') { if (v) f.check(); else f.uncheck(); } else if (v) f.select(v); else f.clear?.(); }
  if (flat) form.flatten(); return d.save({ useObjectStreams: true });
}
// A new file from pages of several, each turned as asked.
export async function arrange(sources, cards) { const out = await PDFDocument.create(), docs = []; for (const s of sources) docs.push(await load(s)); for (const c of cards) { const [p] = await out.copyPages(docs[c.src], [c.i]); p.setRotation(degrees((p.getRotation().angle + c.turn) % 360)); out.addPage(p); } return save(out); }
