// Cuts the vehicle sounds in public/sounds from recordings on Wikimedia Commons, and records what was changed.
// Usage: node scripts/cut-sounds.mjs <folder with the downloaded originals>
// Needs ffmpeg on the PATH. Each vehicle gets a start (starter, the engine catching, a rev), a ride and a horn.
// Changes made: trimmed, faded, mixed down to mono, joined with a short crossfade, loudness matched, and for the
// small horns and starters raised in pitch. The originals and their licenses are listed in SOURCES below.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const SOURCES = {
  pulsar: { file: 'Pulsar2.ogg', author: 'Ashish j29', license: 'CC BY 3.0', page: 'https://commons.wikimedia.org/wiki/File:Pulsar2.ogg' },
  tuktuk: { file: 'TukTuk.ogv', author: 'Ian and Wendy Sewell', license: 'CC BY-SA 4.0', page: 'https://commons.wikimedia.org/wiki/File:TukTuk.ogv' },
  vanStart: { file: 'WWS_FSRTarpan239Dvanstarting.ogg', author: 'Work With Sounds / Museum of Municipal Engineering', license: 'CC BY 4.0', page: 'https://commons.wikimedia.org/wiki/File:WWS_FSRTarpan239Dvanstarting.ogg' },
  vanDrive: { file: 'WWS_FSRTarpan239Dvandriving.ogg', author: 'Work With Sounds / Museum of Municipal Engineering', license: 'CC BY 4.0', page: 'https://commons.wikimedia.org/wiki/File:WWS_FSRTarpan239Dvandriving.ogg' },
  busEngine: { file: 'WWS_CityBusMANSG220engine.ogg', author: 'Work With Sounds / Technical Museum of Slovenia', license: 'CC BY 4.0', page: 'https://commons.wikimedia.org/wiki/File:WWS_CityBusMANSG220engine.ogg' },
  busHorn: { file: 'WWS_CityBusMANSG220horn.ogg', author: 'Work With Sounds / Technical Museum of Slovenia', license: 'CC BY 4.0', page: 'https://commons.wikimedia.org/wiki/File:WWS_CityBusMANSG220horn.ogg' },
  carHorn: { file: 'Car_Horn.wav', author: '15HPanska_Ruttner_Jan', license: 'CC0', page: 'https://commons.wikimedia.org/wiki/File:Car_Horn.wav' },
};

// A piece: [source, from s, to s, pitch factor]. A clip joins its pieces with a crossfade, or with a gap of silence.
const STARTER = ['vanStart', 0.45, 1.3];
const BEEP = ['carHorn', 0.47, 0.66];
const CLIPS = {
  'bike-start': { pieces: [[...STARTER, 1.35], ['pulsar', 2, 6.5]], join: { fade: 0.15 } },
  'bike-ride': { pieces: [['pulsar', 8, 12.5]] },
  'bike-horn': { pieces: [[...BEEP, 1.6], [...BEEP, 1.6]], join: { gap: 0.07 }, loud: -14 },
  'trike-start': { pieces: [[...STARTER, 1.15], ['tuktuk', 6.5, 11]], join: { fade: 0.15 } },
  'trike-ride': { pieces: [['tuktuk', 12, 16.5]] },
  'trike-horn': { pieces: [[...BEEP, 1.3], [...BEEP, 1.3]], join: { gap: 0.06 }, loud: -14 },
  'mini-start': { pieces: [['vanStart', 0.35, 3.2], ['vanStart', 6.9, 10.4]], join: { fade: 0.4 } },
  'mini-ride': { pieces: [['vanDrive', 4, 10]] },
  'mini-horn': { pieces: [['carHorn', 0.42, 0.95], ['carHorn', 1.7, 2.32]], join: { gap: 0.08 }, loud: -14 },
  'truck-start': { pieces: [['busEngine', 0.9, 9.5]] },
  'truck-ride': { pieces: [['busEngine', 76.5, 82]] },
  'truck-horn': { pieces: [['busHorn', 1.95, 3.75]], loud: -15 },
};

const RATE = 44100;
const fail = (msg) => { console.error(msg); process.exit(1); };
const ffmpeg = (args) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-y', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) fail(r.stderr);
  return r.stderr;
};

function cut(from, outDir, name, clip) {
  const work = mkdtempSync(join(tmpdir(), 'cut-'));
  const parts = clip.pieces.map(([src, a, b, pitch = 1], k) => {
    const out = join(work, `${k}.wav`);
    const filters = [`atrim=${a}:${b}`, 'asetpts=PTS-STARTPTS'];
    if (pitch !== 1) filters.push(`asetrate=${Math.round(RATE * pitch)}`, `aresample=${RATE}`);
    ffmpeg(['-i', join(from, SOURCES[src].file), '-vn', '-ac', '1', '-ar', String(RATE), '-af', filters.join(','), out]);
    return out;
  });
  // Join the pieces, then fade the ends so nothing clicks.
  const joined = join(work, 'joined.wav');
  if (parts.length === 1) ffmpeg(['-i', parts[0], joined]);
  else if (clip.join?.fade) {
    ffmpeg([...parts.flatMap((p) => ['-i', p]), '-filter_complex', `[0][1]acrossfade=d=${clip.join.fade}:c1=tri:c2=tri`, joined]);
  } else {
    const gap = clip.join?.gap ?? 0;
    const inputs = parts.flatMap((p) => ['-i', p]);
    const pad = parts.map((_, k) => `[${k}]afade=t=in:d=0.01,apad=pad_dur=${k < parts.length - 1 ? gap : 0}[p${k}]`).join(';');
    ffmpeg([...inputs, '-filter_complex', `${pad};${parts.map((_, k) => `[p${k}]`).join('')}concat=n=${parts.length}:v=0:a=1`, joined]);
  }
  const length = Number(/Duration: (\d+):(\d+):([\d.]+)/.exec(ffmpeg(['-i', joined, '-f', 'null', '-']))?.slice(1).reduce((t, v) => t * 60 + Number(v), 0));
  const tail = clip.loud ? 0.04 : Math.min(1, length * 0.25);
  const faded = join(work, 'faded.wav');
  ffmpeg(['-i', joined, '-af', `afade=t=in:d=${clip.loud ? 0.005 : 0.08},afade=t=out:st=${(length - tail).toFixed(3)}:d=${tail}`, faded]);
  // Match the loudness, keeping the peaks under -1 dB.
  const stats = ffmpeg(['-i', faded, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(stats.slice(stats.lastIndexOf('Summary')))[1]);
  const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(stats.slice(stats.lastIndexOf('Summary')))[1]);
  const gain = Math.min((clip.loud ?? -16) - lufs, -1 - peak);
  ffmpeg(['-i', faded, '-af', `volume=${gain.toFixed(2)}dB`, '-c:a', 'libmp3lame', '-q:a', '5', join(outDir, `${name}.mp3`)]);
  rmSync(work, { recursive: true, force: true });
  return { name, length: length.toFixed(2), lufs, gain: gain.toFixed(1) };
}

const from = process.argv[2] ? resolve(process.argv[2]) : fail('Give the folder with the downloaded originals.');
const outDir = resolve('public/sounds');
spawnSync('node', ['-e', `require('fs').mkdirSync(${JSON.stringify(outDir)}, { recursive: true })`]);
for (const [name, clip] of Object.entries(CLIPS)) console.log(cut(from, outDir, name, clip));

const credits = Object.values(SOURCES).map((s) => `${s.file} by ${s.author}, ${s.license}, ${s.page}`);
writeFileSync(join(outDir, 'CREDITS.txt'), [
  'Vehicle sounds cut from recordings on Wikimedia Commons by scripts/cut-sounds.mjs:',
  'trimmed, faded, mixed to mono, joined, loudness matched, and some raised in pitch.',
  'The clips made from TukTuk.ogv (trike-*) are shared under CC BY-SA 4.0, like the original.',
  '',
  ...credits,
  '',
].join('\n'));
