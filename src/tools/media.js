// Audio and video conversion with the engine's own decoders and encoders (on the graphics card where it can), so nothing extra ships with VORTAX.
import { Input, Output, Conversion, ALL_FORMATS, BlobSource, StreamTarget, CanvasSink, Mp4OutputFormat, MovOutputFormat, WebMOutputFormat, MkvOutputFormat, Mp3OutputFormat, WavOutputFormat, OggOutputFormat, QUALITY_VERY_LOW, QUALITY_LOW, QUALITY_MEDIUM, QUALITY_HIGH, QUALITY_VERY_HIGH, canEncodeAudio } from 'mediabunny';
import { registerMp3Encoder } from '@mediabunny/mp3-encoder';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
const Q = { tiny: QUALITY_VERY_LOW, small: QUALITY_LOW, normal: QUALITY_MEDIUM, high: QUALITY_HIGH, best: QUALITY_VERY_HIGH };
const KIND = { mp4: [Mp4OutputFormat, 'avc', 'aac'], mov: [MovOutputFormat, 'avc', 'aac'], webm: [WebMOutputFormat, 'vp9', 'opus'], mkv: [MkvOutputFormat, 'avc', 'aac'], mp3: [Mp3OutputFormat, null, 'mp3'], m4a: [Mp4OutputFormat, null, 'aac'], wav: [WavOutputFormat, null, 'pcm-s16'], ogg: [OggOutputFormat, null, 'opus'] };
export const seconds = (t) => { const s = String(t ?? '').trim(); if (!s) return null; if (!/^(\d+:){0,2}\d+([.,]\d+)?$/.test(s)) throw new Error(`"${s}" is not a time. Write it like 1:30.`); return s.replace(',', '.').split(':').reduce((a, b) => a * 60 + Number(b), 0); };
const RARE = 'This file has a format VORTAX cannot read. MP4, MOV, MKV, WebM, TS, MP3, M4A, WAV, OGG, FLAC and AAC work.';
async function open(file) { const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS }); try { const length = await input.computeDuration(), video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack(); return { input, length, video, audio }; } catch { input.dispose(); throw new Error(RARE); } }
const span = (o, length) => { const start = seconds(o.start) ?? 0, end = Math.min(length, seconds(o.end) ?? length); if (start >= length || end <= start) throw new Error(`The file is ${Math.round(length)} seconds long, so that start and end do not fit.`); return { start, end }; };
// Results are written to the page's own disk space, not held in memory, so long films work.
let dir = null, n = 0;
async function place() { if (!dir) { const root = await navigator.storage.getDirectory(); await root.removeEntry('work', { recursive: true }).catch(() => {}); dir = await root.getDirectoryHandle('work', { create: true }); } return dir.getFileHandle(`${Date.now()}-${n++}`, { create: true }); }

export async function convert(file, o, tell, signal) {
  if (o.to === 'mp3' && !await canEncodeAudio('mp3')) registerMp3Encoder();
  const { input, length, video, audio } = await open(file), [Format, vc, ac] = KIND[o.to];
  try {
    if (vc && !video) throw new Error('There is no picture in this file. Use the audio converter.'); if (!vc && !audio) throw new Error('There is no sound in this file.');
    const trim = span(o, length), spot = await place(), output = new Output({ format: new Format(), target: new StreamTarget(await spot.createWritable(), { chunked: true }) }), secs = trim.end - trim.start, high = Number(o.height) || 0, wide = video && high && Math.min(await video.getDisplayWidth(), await video.getDisplayHeight()) > high ? (await video.getDisplayWidth() < await video.getDisplayHeight() ? { width: high } : { height: high }) : {};
    const copy = o.quality === 'same' && !high; let rate = copy ? {} : { quality: Q[o.quality] || QUALITY_HIGH };
    if (o.size) { const bits = o.size * 8e6 * 0.94 / secs - 112000; if (!(bits > 60000)) throw new Error(`${Math.round(secs)} seconds do not fit into ${o.size} MB. Choose a bigger size or a shorter part.`); rate = { bitrate: Math.round(bits) }; }
    const c = await Conversion.init({ input, output, trim, video: vc ? { codec: copy ? undefined : vc, ...wide, ...rate, forceTranscode: !copy } : { discard: true }, audio: { codec: copy ? undefined : ac, ...(ac === 'pcm-s16' || (copy && vc) ? {} : { bitrate: o.size ? 96000 : Number(o.kbps || 192) * 1000 }) } });
    const lost = c.discardedTracks.filter((d) => d.reason !== 'discarded_by_user' && d.track === (d.track.type === 'video' ? video : audio)); if (!c.isValid || (vc ? lost.some((d) => d.track.type === 'video') : lost.length)) throw new Error('This PC cannot convert that kind of file.');
    c.onProgress = (p) => tell(p); signal.addEventListener('abort', () => c.cancel(), { once: true }); await c.execute(); if (signal.aborted) throw new Error('Stopped.');
    return { data: await spot.getFile(), note: vc && lost.length ? 'The sound could not be converted, so it is missing.' : '' };
  } finally { input.dispose(); }
}
export async function gif(file, o, tell, signal) {
  const { input, length, video } = await open(file); try {
    if (!video) throw new Error('There is no picture in this file.'); const { start, end } = span({ ...o, end: o.end || String((seconds(o.start) || 0) + 10) }, length), fps = Number(o.fps); if (end - start > 60) throw new Error('A GIF of more than 60 seconds would be huge. Choose a shorter part.');
    const w = Math.min(Number(o.width), await video.getDisplayWidth()), h = Math.round(w * await video.getDisplayHeight() / await video.getDisplayWidth()), sink = new CanvasSink(video, { width: w, height: h, fit: 'fill', poolSize: 1 }), g = GIFEncoder(), c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }), all = Math.max(1, Math.round((end - start) * fps));
    for (let i = 0; i < all; i++) { if (signal.aborted) throw new Error('Stopped.'); const f = await sink.getCanvas(start + i / fps); if (!f) continue; c.drawImage(f.canvas, 0, 0); const px = c.getImageData(0, 0, w, h).data, pal = quantize(px, 256); g.writeFrame(applyPalette(px, pal), w, h, { palette: pal, delay: 1000 / fps }); tell(i / all); await new Promise((r) => setTimeout(r)); }
    g.finish(); return { data: g.bytes(), note: '' };
  } finally { input.dispose(); }
}
