// Tools for the 'media' category. Audio is decoded with Web Audio; video frames come from a <video> element.
import { h, btn, panel, row, field, fileDrop, download, kvTable, formatBytes, baseName, canvasToBlob, optionControls } from '../js/ui.js';
import { encodeWav, parseWav, sliceChannels, applyFades, normalize, peaks, formatTime } from './lib/audio-wav.js';
import { createZip } from './lib/zip.js';

const AUDIO = 'audio/*,.wav,.mp3,.ogg,.oga,.opus,.flac,.m4a,.aac,.webm';
const VIDEO = 'video/*,.mp4,.webm,.mov,.mkv,.ogv';
const status = () => ({ out: h('div', { class: 'out', 'aria-live': 'polite' }), err: h('div', { class: 'err' }) });
const wavBlob = bytes => new Blob([bytes], { type: 'audio/wav' });

/** Decode a file to an AudioBuffer. WAV files keep their own sample rate; others decode at 48 kHz. */
async function decodeAudio(file) {
  const buf = await file.arrayBuffer();
  let rate = 48000, native = false;
  try { const w = parseWav(new Uint8Array(buf, 0, Math.min(buf.byteLength, 1 << 16))); if (w.sampleRate >= 3000 && w.sampleRate <= 384000) { rate = w.sampleRate; native = true; } } catch { /* not WAV */ }
  try { return { audio: await new OfflineAudioContext(1, 1, rate).decodeAudioData(buf), native }; }
  catch { throw new Error(`${file.name}: this browser cannot decode the audio`); }
}
const channelsOf = a => Array.from({ length: a.numberOfChannels }, (_, c) => a.getChannelData(c));

function drawWave(canvas, audio, sel) {
  const g = canvas.getContext('2d'), { width: w, height: hh } = canvas;
  const css = getComputedStyle(canvas);
  g.clearRect(0, 0, w, hh);
  if (sel) { g.fillStyle = 'rgba(80,140,255,.22)'; g.fillRect(sel[0] / audio.duration * w, 0, (sel[1] - sel[0]) / audio.duration * w, hh); }
  g.fillStyle = css.color || '#888';
  peaks(audio.getChannelData(0), w).forEach(([lo, hi], x) => g.fillRect(x, (1 - hi) * hh / 2, 1, Math.max(1, (hi - lo) * hh / 2)));
}
const waveCanvas = () => h('canvas', { width: 800, height: 140, class: 'preview', 'aria-label': 'Waveform', style: 'width:100%;height:140px;cursor:crosshair' });

/** Load a video file into a <video> element and wait for its metadata. */
function loadVideo(file) {
  return new Promise((res, rej) => {
    const v = h('video', { controls: true, muted: true, preload: 'auto', playsInline: true, class: 'preview', style: 'max-height:360px' });
    v.onloadedmetadata = () => res(v);
    v.onerror = () => rej(new Error(`${file.name}: this browser cannot play the video`));
    v.src = URL.createObjectURL(file);
  });
}
const seek = (v, t) => new Promise(res => { if (Math.abs(v.currentTime - t) < 1e-3 && v.readyState >= 2) return res(); v.addEventListener('seeked', () => res(), { once: true }); v.currentTime = t; });
function frameCanvas(v, w = v.videoWidth) {
  const c = h('canvas', { width: w, height: Math.round(v.videoHeight * w / v.videoWidth) });
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  return c;
}

export default [
  {
    id: 'audio-inspect', name: 'Audio Inspector', desc: 'Duration, sample rate, channels and a waveform of an audio file.',
    keywords: ['waveform', 'sample rate', 'duration', 'mp3', 'wav'], accepts: ['audio/*'],
    render(el, ctx) {
      const { err } = status(); const work = h('div');
      el.append(fileDrop(async ([file]) => {
        err.textContent = ''; work.replaceChildren();
        try {
          const { audio, native } = await decodeAudio(file);
          const canvas = waveCanvas();
          work.append(panel(kvTable([['File', file.name], ['Size', formatBytes(file.size)], ['Duration', `${formatTime(audio.duration)} (${audio.duration.toFixed(3)} s)`],
            ['Sample rate', native ? `${audio.sampleRate} Hz` : `decoded at ${audio.sampleRate} Hz`], ['Channels', String(audio.numberOfChannels)]])),
          panel(canvas, h('audio', { controls: true, src: URL.createObjectURL(file), style: 'width:100%;margin-top:8px' })));
          drawWave(canvas, audio);
        } catch (e) { err.textContent = e.message; }
      }, { accept: AUDIO, ctx, label: 'Drop an audio file here or' }), work, err);
    },
  },
  {
    id: 'audio-trim', name: 'Audio Trimmer', desc: 'Cut a section of audio, with fades and normalization, and save it as WAV.',
    keywords: ['cut', 'clip', 'fade', 'normalize', 'wav'], accepts: ['audio/*'],
    render(el, ctx) {
      const { out, err } = status(); const work = h('div');
      el.append(fileDrop(async ([file]) => {
        err.textContent = ''; out.textContent = ''; work.replaceChildren();
        try {
          const { audio } = await decodeAudio(file);
          const canvas = waveCanvas();
          const opts = optionControls([
            { id: 'start', label: 'Start (s)', type: 'number', value: 0, min: 0, step: 0.01, width: '7em' },
            { id: 'end', label: 'End (s)', type: 'number', value: +audio.duration.toFixed(3), min: 0, step: 0.01, width: '7em' },
            { id: 'fadeIn', label: 'Fade in (s)', type: 'number', value: 0, min: 0, step: 0.1, width: '6em' },
            { id: 'fadeOut', label: 'Fade out (s)', type: 'number', value: 0, min: 0, step: 0.1, width: '6em' },
            { id: 'norm', label: 'Normalize', type: 'checkbox' },
          ], () => redraw());
          const sel = () => { const o = opts.values(); return [Math.max(0, o.start || 0), Math.min(audio.duration, Number.isFinite(o.end) ? o.end : audio.duration)]; };
          const redraw = () => drawWave(canvas, audio, sel());
          canvas.addEventListener('click', e => {
            const r = canvas.getBoundingClientRect(), t = +((e.clientX - r.left) / r.width * audio.duration).toFixed(3);
            const [s, en] = sel();
            opts.inputs[Math.abs(t - s) <= Math.abs(t - en) ? 'start' : 'end'].value = t; redraw();
          });
          const player = h('audio', { controls: true, style: 'width:100%' });
          const go = btn('Export WAV', () => {
            err.textContent = ''; out.textContent = '';
            const [s, en] = sel(), o = opts.values();
            if (!(en > s)) { err.textContent = 'End must be after start'; return; }
            const ch = sliceChannels(channelsOf(audio), audio.sampleRate, s, en);
            applyFades(ch, audio.sampleRate, o.fadeIn || 0, o.fadeOut || 0);
            if (o.norm) normalize(ch, 0.999);
            const blob = wavBlob(encodeWav(ch, audio.sampleRate));
            player.src = URL.createObjectURL(blob);
            download(blob, baseName(file.name) + '-trimmed.wav');
            out.textContent = `Saved ${baseName(file.name)}-trimmed.wav: ${formatTime(en - s)}, ${audio.sampleRate} Hz, ${ch.length} ch, ${formatBytes(blob.size)}`;
          }, true);
          work.append(panel(canvas, h('p', { class: 'muted' }, 'Click the waveform to move the nearest marker.'), opts.el, row(go)), panel(player));
          redraw();
        } catch (e) { err.textContent = e.message; }
      }, { accept: AUDIO, ctx, label: 'Drop an audio file here or' }), work, err, out);
    },
  },
  {
    id: 'audio-convert-wav', name: 'Convert to WAV', desc: 'Convert audio to 16-bit PCM WAV, mono or stereo, at 44.1 or 48 kHz.',
    keywords: ['mp3 to wav', 'resample', 'pcm', 'mono', 'stereo'], accepts: ['audio/*'],
    render(el, ctx) {
      const { out, err } = status(); let file = null;
      const opts = optionControls([
        { id: 'channels', label: 'Channels', type: 'select', options: [['2', 'Stereo'], ['1', 'Mono']] },
        { id: 'rate', label: 'Sample rate', type: 'select', options: [['44100', '44.1 kHz'], ['48000', '48 kHz']] },
      ]);
      const go = btn('Convert', async () => {
        err.textContent = ''; out.textContent = '';
        if (!file) { err.textContent = 'Choose an audio file first'; return; }
        go.disabled = true;
        try {
          const { audio } = await decodeAudio(file);
          const nc = Number(opts.values().channels), rate = Number(opts.values().rate);
          const off = new OfflineAudioContext(nc, Math.max(1, Math.ceil(audio.duration * rate)), rate);
          const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
          const res = await off.startRendering();
          const blob = wavBlob(encodeWav(channelsOf(res), rate));
          download(blob, baseName(file.name) + '.wav');
          out.textContent = `Saved ${baseName(file.name)}.wav: ${formatTime(res.duration)}, ${rate} Hz, ${nc === 1 ? 'mono' : 'stereo'}, ${formatBytes(blob.size)}`;
        } catch (e) { err.textContent = e.message; } finally { go.disabled = false; }
      }, true);
      const name = h('p', { class: 'muted' });
      el.append(fileDrop(([f]) => { file = f; name.textContent = `${f.name} (${formatBytes(f.size)})`; }, { accept: AUDIO, ctx, label: 'Drop an audio file here or' }),
        panel(name, opts.el, row(go)), err, out);
    },
  },
  {
    id: 'video-frame', name: 'Video Frame Extractor', desc: 'Save any frame of a video as an image, or a frame every few seconds as a ZIP.',
    keywords: ['screenshot', 'still', 'thumbnail', 'capture', 'frames'], accepts: ['video/*'],
    render(el, ctx) {
      const { out, err } = status(); const work = h('div');
      el.append(fileDrop(async ([file]) => {
        err.textContent = ''; out.textContent = ''; work.replaceChildren();
        try {
          const v = await loadVideo(file);
          const scrub = h('input', { type: 'range', min: 0, max: v.duration, step: 0.01, value: 0, 'aria-label': 'Position', style: 'width:100%' });
          const pos = h('span', { class: 'muted' }, formatTime(0));
          scrub.addEventListener('input', () => { v.currentTime = Number(scrub.value); });
          v.addEventListener('timeupdate', () => { pos.textContent = formatTime(v.currentTime); if (document.activeElement !== scrub) scrub.value = v.currentTime; });
          const opts = optionControls([
            { id: 'fmt', label: 'Format', type: 'select', options: [['image/png', 'PNG'], ['image/jpeg', 'JPEG']] },
            { id: 'every', label: 'Every N seconds', type: 'number', value: 1, min: 0.1, step: 0.1, width: '6em' },
          ]);
          const ext = () => opts.values().fmt === 'image/png' ? 'png' : 'jpg';
          const capture = btn('Capture frame', async () => {
            err.textContent = '';
            try {
              const blob = await canvasToBlob(frameCanvas(v), opts.values().fmt, 0.92);
              const name = `${baseName(file.name)}-${v.currentTime.toFixed(2)}s.${ext()}`;
              download(blob, name); out.textContent = `Saved ${name} (${v.videoWidth} × ${v.videoHeight})`;
            } catch (e) { err.textContent = e.message; }
          }, true);
          const every = btn('Capture every N seconds (ZIP)', async () => {
            err.textContent = ''; out.textContent = '';
            const n = opts.values().every;
            if (!(n >= 0.1)) { err.textContent = 'N must be at least 0.1 seconds'; return; }
            if (v.duration / n > 500) { err.textContent = 'That would be more than 500 frames; choose a larger N'; return; }
            every.disabled = true; v.pause();
            try {
              const files = [];
              for (let t = 0; t < v.duration - 1e-3; t += n) {
                await seek(v, t);
                const blob = await canvasToBlob(frameCanvas(v), opts.values().fmt, 0.92);
                files.push({ name: `frame-${String(files.length + 1).padStart(4, '0')}-${t.toFixed(2)}s.${ext()}`, data: new Uint8Array(await blob.arrayBuffer()) });
                out.textContent = `Captured ${files.length} frames…`;
              }
              const zip = await createZip(files, { method: 'store' });
              download(new Blob([zip], { type: 'application/zip' }), baseName(file.name) + '-frames.zip');
              out.textContent = `Saved ${files.length} frames in ${baseName(file.name)}-frames.zip (${formatBytes(zip.length)})`;
            } catch (e) { err.textContent = e.message; } finally { every.disabled = false; }
          });
          work.append(panel(v, scrub, pos, opts.el, row(capture, every)));
        } catch (e) { err.textContent = e.message; }
      }, { accept: VIDEO, ctx, label: 'Drop a video here or' }), work, err, out);
    },
  },
  {
    id: 'video-info', name: 'Video Info', desc: 'Duration, resolution and size of a video, with a strip of thumbnails.',
    keywords: ['resolution', 'duration', 'metadata', 'thumbnails'], accepts: ['video/*'],
    render(el, ctx) {
      const { err } = status(); const work = h('div');
      el.append(fileDrop(async ([file]) => {
        err.textContent = ''; work.replaceChildren();
        try {
          const v = await loadVideo(file);
          const strip = h('div', { class: 'row', 'aria-label': 'Thumbnails' });
          work.append(panel(kvTable([['File', file.name], ['Size', formatBytes(file.size)], ['Type', file.type || '—'],
            ['Duration', Number.isFinite(v.duration) ? `${formatTime(v.duration)} (${v.duration.toFixed(2)} s)` : 'unknown'],
            ['Resolution', `${v.videoWidth} × ${v.videoHeight}`]])), panel(strip));
          if (!v.videoWidth) { strip.append(h('p', { class: 'muted' }, 'No video track.')); return; }
          if (!Number.isFinite(v.duration)) return;
          for (let i = 0; i < 6; i++) {
            await seek(v, v.duration * (i + 0.5) / 6);
            const c = frameCanvas(v, 160); c.className = 'preview'; c.title = formatTime(v.currentTime);
            strip.append(c);
          }
        } catch (e) { err.textContent = e.message; }
      }, { accept: VIDEO, ctx, label: 'Drop a video here or' }), work, err);
    },
  },
  {
    id: 'audio-record', name: 'Voice Recorder', desc: 'Record from your microphone with a level meter, then play back and save.',
    keywords: ['microphone', 'record', 'dictaphone', 'voice memo'],
    render(el) {
      const { out, err } = status();
      const meter = h('meter', { min: 0, max: 1, value: 0, 'aria-label': 'Input level', style: 'width:100%;height:20px' });
      const player = h('audio', { controls: true, style: 'width:100%' });
      let rec = null, stream = null, raf = 0, actx = null, chunks = [], started = 0;
      const stopAll = () => { cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); actx?.close(); stream = actx = null; meter.value = 0; };
      const start = btn('Record', async () => {
        err.textContent = ''; out.textContent = '';
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { err.textContent = 'Recording is not available in this browser (it needs a secure HTTPS or localhost page).'; return; }
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
        catch (e) {
          err.textContent = e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'Microphone access was denied. Allow it in your browser’s site settings and try again.'
            : e.name === 'NotFoundError' ? 'No microphone was found.' : `Could not open the microphone: ${e.message || e.name}`;
          return;
        }
        actx = new AudioContext();
        const an = actx.createAnalyser(); an.fftSize = 1024; actx.createMediaStreamSource(stream).connect(an);
        const buf = new Float32Array(an.fftSize);
        const tick = () => { an.getFloatTimeDomainData(buf); let p = 0; for (const s of buf) p = Math.max(p, Math.abs(s)); meter.value = p; out.textContent = `Recording… ${formatTime((Date.now() - started) / 1000)}`; raf = requestAnimationFrame(tick); };
        chunks = []; rec = new MediaRecorder(stream);
        rec.ondataavailable = e => e.data.size && chunks.push(e.data);
        rec.onstop = () => {
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          player.src = URL.createObjectURL(blob); save.disabled = false; save.blob = blob;
          out.textContent = `Recorded ${formatTime((Date.now() - started) / 1000)} (${formatBytes(blob.size)})`;
          stopAll(); start.disabled = false; stop.disabled = true;
        };
        started = Date.now(); rec.start(); tick(); start.disabled = true; stop.disabled = false;
      }, true);
      const stop = btn('Stop', () => rec?.state === 'recording' && rec.stop());
      const save = btn('Download', () => save.blob && download(save.blob, `recording.${(save.blob.type.match(/audio\/(\w+)/)?.[1] || 'webm').replace('mpeg', 'mp3')}`));
      stop.disabled = save.disabled = true;
      el.append(panel(row(start, stop, save), field('Level', meter), player), err, out);
    },
  },
];
