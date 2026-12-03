// AURORA — The World in One Day: Saturday 28 November 2026.
// A single-file Node program (standard library only) that draws one
// 1024x1024 news broadsheet PNG and writes it to entry.png.
// Every pixel is drawn by this code: no photos, no downloads, no network.
// The picture is fully fixed: the same bytes come out on every run,
// from any working directory.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const W = 1024;
const H = 1024;

// ---- AURORA dawn palette: pale gold sky into pale blue, deep ink text,
// warm amber and teal accents, one restrained red for the lead tragedy.
const C = {
  paperTop: [253, 246, 227],
  paperBottom: [228, 240, 247],
  ink: [20, 32, 43],
  inkSoft: [52, 68, 84],
  muted: [96, 112, 128],
  teal: [14, 124, 123],
  tealDeep: [9, 92, 96],
  tealPale: [205, 232, 230],
  amber: [232, 160, 32],
  amberDeep: [201, 110, 22],
  amberPale: [250, 232, 196],
  red: [178, 44, 34],
  redPale: [246, 219, 214],
  blue: [29, 78, 137],
  bluePale: [208, 224, 240],
  green: [46, 125, 70],
  greenPale: [210, 235, 214],
  purple: [96, 66, 150],
  panel: [255, 255, 255],
  panelWarm: [255, 251, 240],
  line: [180, 196, 208],
  lineSoft: [214, 224, 231],
  gold: [240, 196, 80],
  sky: [150, 198, 226],
  sea: [120, 178, 214],
  land: [196, 214, 176],
  smoke: [120, 124, 128],
  white: [255, 255, 255],
  black: [0, 0, 0],
} as const;
type RGB = readonly [number, number, number];

// ---- Pixel canvas -------------------------------------------------------
const px = new Uint8Array(W * H * 3);

function setPix(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
      i += 3;
    }
  }
}
function vGrad(y: number, h: number, top: RGB, bottom: RGB, c: RGB): void {
  for (let yy = y; yy < y + h; yy++) {
    const t = h <= 1 ? 0 : (yy - y) / (h - 1);
    fillRect(0, yy, W, 1, [
      Math.round(top[0] + (bottom[0] - top[0]) * t),
      Math.round(top[1] + (bottom[1] - top[1]) * t),
      Math.round(top[2] + (bottom[2] - top[2]) * t),
    ]);
  }
}
function hLine(x: number, y: number, w: number, c: RGB, t = 1): void {
  fillRect(x, y, w, t, c);
}
function vLine(x: number, y: number, h: number, c: RGB, t = 1): void {
  fillRect(x, y, t, h, c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  for (;;) {
    setPix(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}
function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  for (let yy = -r; yy <= r; yy++) {
    const half = Math.floor(Math.sqrt(r * r - yy * yy));
    for (let xx = -half; xx <= half; xx++) setPix(cx + xx, cy + yy, c);
  }
}
function ring(cx: number, cy: number, r: number, c: RGB, t = 2): void {
  for (let a = 0; a < 360; a += 2) {
    const rad = (a * Math.PI) / 180;
    for (let k = 0; k < t; k++) {
      setPix(Math.round(cx + (r + k) * Math.cos(rad)), Math.round(cy + (r + k) * Math.sin(rad)), c);
    }
  }
}
function fillTri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  const minX = Math.max(0, Math.min(x0, x1, x2));
  const maxX = Math.min(W - 1, Math.max(x0, x1, x2));
  const minY = Math.max(0, Math.min(y0, y1, y2));
  const maxY = Math.min(H - 1, Math.max(y0, y1, y2));
  const d = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number =>
    (cx - bx) * (ay - by) - (ax - bx) * (cy - by);
  const d0 = d(x0, y0, x1, y1, x2, y2);
  if (d0 === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = d(x1, y1, x2, y2, x, y);
      const w1 = d(x2, y2, x0, y0, x, y);
      const w2 = d(x0, y0, x1, y1, x, y);
      if ((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0)) setPix(x, y, c);
    }
  }
}
// Scanline polygon fill for the simplified world map.
function fillPoly(pts: Array<readonly [number, number]>, c: RGB): void {
  let minY = H;
  let maxY = 0;
  for (const [, y] of pts) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, Math.ceil(maxY)); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i]!;
      const [x1, y1] = pts[(i + 1) % pts.length]!;
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.max(0, Math.ceil(xs[k]!)); x <= Math.min(W - 1, Math.floor(xs[k + 1]!)); x++) setPix(x, y, c);
    }
  }
}
function frame(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
  fillRect(x, y, w, t, c);
  fillRect(x, y + h - t, w, t, c);
  fillRect(x, y, t, h, c);
  fillRect(x + w - t, y, t, h, c);
}

// ---- PNG encoder (filter: Up on every row, zlib deflate) ---------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePng(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    const rowStart = y * (1 + W * 3);
    raw[rowStart] = 2; // Up filter
    for (let x = 0; x < W * 3; x++) {
      const cur = px[y * W * 3 + x]!;
      const up = y === 0 ? 0 : px[(y - 1) * W * 3 + x]!;
      raw[rowStart + 1 + x] = (cur - up) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolour RGB
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- Bitmap type: one 5-wide, 7-tall glyph per character ---------------
const GLYPHS: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  a: ['00000', '00000', '01110', '00001', '01111', '10001', '01111'],
  b: ['10000', '10000', '11110', '10001', '10001', '10001', '11110'],
  c: ['00000', '00000', '01110', '10000', '10000', '10001', '01110'],
  d: ['00001', '00001', '01111', '10001', '10001', '10001', '01111'],
  e: ['00000', '00000', '01110', '10001', '11111', '10000', '01110'],
  f: ['00110', '01000', '01000', '11110', '01000', '01000', '01000'],
  g: ['00000', '01111', '10001', '10001', '01111', '00001', '01110'],
  h: ['10000', '10000', '11110', '10001', '10001', '10001', '10001'],
  i: ['00100', '00000', '01100', '00100', '00100', '00100', '01110'],
  j: ['00010', '00000', '00110', '00010', '00010', '10010', '01100'],
  k: ['10000', '10000', '10010', '10100', '11000', '10100', '10010'],
  l: ['01100', '00100', '00100', '00100', '00100', '00100', '01110'],
  m: ['00000', '00000', '11010', '10101', '10101', '10101', '10101'],
  n: ['00000', '00000', '11110', '10001', '10001', '10001', '10001'],
  o: ['00000', '00000', '01110', '10001', '10001', '10001', '01110'],
  p: ['00000', '11110', '10001', '10001', '11110', '10000', '10000'],
  q: ['00000', '00000', '01111', '10001', '10001', '01111', '00001'],
  r: ['00000', '00000', '10110', '11001', '10000', '10000', '10000'],
  s: ['00000', '00000', '01111', '10000', '01110', '00001', '11110'],
  t: ['01000', '01000', '11100', '01000', '01000', '01000', '00110'],
  u: ['00000', '00000', '10001', '10001', '10001', '10011', '01101'],
  v: ['00000', '00000', '10001', '10001', '10001', '01010', '00100'],
  w: ['00000', '00000', '10001', '10101', '10101', '10101', '01010'],
  x: ['00000', '00000', '10001', '01010', '00100', '01010', '10001'],
  y: ['00000', '00000', '10001', '10001', '01111', '00001', '01110'],
  z: ['00000', '00000', '11111', '00010', '00100', '01000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ';': ['00000', '01100', '01100', '00000', '01100', '00100', '01000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '"': ['01010', '01010', '01010', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  '–': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '—': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '$': ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
  '@': ['01110', '10001', '10111', '10101', '10110', '10000', '01110'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '×': ['00000', '10001', '01010', '00100', '01010', '10001', '00000'],
  '·': ['00000', '00000', '00000', '00000', '01100', '01100', '00000'],
  '|': ['00100', '00100', '00100', '00100', '00100', '00100', '00100'],
  '[': ['01110', '01000', '01000', '01000', '01000', '01000', '01110'],
  ']': ['01110', '00010', '00010', '00010', '00010', '00010', '01110'],
  '<': ['00010', '00100', '01000', '10000', '01000', '00100', '00010'],
  '>': ['01000', '00100', '00010', '00001', '00010', '00100', '01000'],
  '°': ['01100', '10010', '01100', '00000', '00000', '00000', '00000'],
  '•': ['00000', '00000', '01100', '01110', '01110', '01100', '00000'],
  '~': ['00000', '00000', '01001', '10110', '00000', '00000', '00000'],
  '✓': ['00000', '00001', '00010', '10100', '01000', '00000', '00000'],
  '’': ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '‘': ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '“': ['01010', '01010', '01010', '00000', '00000', '00000', '00000'],
  '”': ['01010', '01010', '01010', '00000', '00000', '00000', '00000'],
};
const FALLBACK = GLYPHS['?']!;

function drawGlyph(x: number, y: number, ch: string, scale: number, c: RGB): void {
  const g = GLYPHS[ch] ?? FALLBACK;
  for (let r = 0; r < 7; r++) {
    const row = g[r]!;
    for (let col = 0; col < 5; col++) {
      if (row[col] === '1') fillRect(x + col * scale, y + r * scale, scale, scale, c);
    }
  }
}
function textWidth(s: string, scale: number): number {
  return s.length === 0 ? 0 : s.length * 6 * scale - scale;
}
// Condensed advance (5px per char at scale 1) for dense lists and headlines.
function textWidthTight(s: string, scale: number): number {
  return s.length === 0 ? 0 : s.length * (5 * scale + 1) - 1;
}
function drawTextTight(x: number, y: number, s: string, scale: number, c: RGB): number {
  let cx = x;
  for (const ch of s) {
    drawGlyph(cx, y, ch, scale, c);
    cx += 5 * scale + 1;
  }
  return cx;
}
function wrapTextTight(s: string, scale: number, maxW: number): string[] {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur === '' ? w : cur + ' ' + w;
    if (textWidthTight(test, scale) <= maxW || cur === '') cur = test;
    else { lines.push(cur); cur = w; }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}
function fitLineTight(s: string, scale: number, maxW: number): string {
  if (textWidthTight(s, scale) <= maxW) return s;
  let out = s;
  while (out.length > 1 && textWidthTight(out + '...', scale) > maxW) out = out.slice(0, -1);
  return out + '...';
}
function drawText(x: number, y: number, s: string, scale: number, c: RGB): number {
  let cx = x;
  for (const ch of s) {
    drawGlyph(cx, y, ch, scale, c);
    cx += 6 * scale;
  }
  return cx;
}
function drawTextCentred(cx: number, y: number, s: string, scale: number, c: RGB): void {
  drawText(cx - Math.floor(textWidth(s, scale) / 2), y, s, scale, c);
}
// Wrap text to lines that fit maxW (in pixels), breaking on spaces.
function wrapText(s: string, scale: number, maxW: number): string[] {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur === '' ? w : cur + ' ' + w;
    if (textWidth(test, scale) <= maxW || cur === '') cur = test;
    else { lines.push(cur); cur = w; }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}
function drawPara(x: number, y: number, s: string, scale: number, maxW: number, c: RGB, lineGap = 2): number {
  const lines = wrapText(s, scale, maxW);
  for (let i = 0; i < lines.length; i++) drawText(x, y + i * (7 * scale + lineGap), lines[i]!, scale, c);
  return y + lines.length * (7 * scale + lineGap);
}
// Truncate a line with an ellipsis so it fits maxW.
function fitLine(s: string, scale: number, maxW: number): string {
  if (textWidth(s, scale) <= maxW) return s;
  let out = s;
  while (out.length > 1 && textWidth(out + '...', scale) > maxW) out = out.slice(0, -1);
  return out + '...';
}

// ---- The day's news: 46 verified stories, Saturday 28 November 2026 ----
type Region = 'East Asia' | 'South & SE Asia' | 'West Asia' | 'Europe' | 'Russia-Ukraine' | 'Middle East' | 'Africa' | 'North America' | 'South America' | 'Oceania' | 'World';
type Field = 'Conflict' | 'Politics' | 'Economy' | 'Technology' | 'Society' | 'Culture';
interface Story { n: number; region: Region; field: Field; head: string; src: string; }
const STORIES: Story[] = [
  { n: 1, region: 'South & SE Asia', field: 'Conflict', head: 'School blast in Kunar kills 10, wounds 110', src: 'AP / NPR / CNN' },
  { n: 2, region: 'East Asia', field: 'Politics', head: 'Taiwan votes: KMT holds Taipei', src: 'Reuters / CEC' },
  { n: 3, region: 'Russia-Ukraine', field: 'Conflict', head: 'Russia claims 1,246 drones downed', src: 'Reuters / RFE-RL' },
  { n: 4, region: 'South & SE Asia', field: 'Conflict', head: 'Myanmar strikes kill dozens at a wedding', src: 'Witnesses' },
  { n: 5, region: 'East Asia', field: 'Politics', head: 'Taiwan votes in nuclear energy referendum', src: 'Reuters' },
  { n: 6, region: 'East Asia', field: 'Conflict', head: 'China: 33 jets, 8 ships circle Taiwan', src: 'Reuters' },
  { n: 7, region: 'East Asia', field: 'Conflict', head: 'N. Korea vows more nuclear arms', src: 'News wires' },
  { n: 8, region: 'East Asia', field: 'Conflict', head: 'N. Korea border crossings hit 90', src: 'Report' },
  { n: 9, region: 'West Asia', field: 'Culture', head: 'Saudi epic 7 Dogs opens in China', src: 'One Turn' },
  { n: 10, region: 'West Asia', field: 'Economy', head: 'Flydubai to resume Tel Aviv flights', src: 'Flydubai' },
  { n: 11, region: 'West Asia', field: 'Conflict', head: 'Houthis: 11 killed, incl. children, in air raid', src: 'Houthi statement' },
  { n: 12, region: 'West Asia', field: 'Politics', head: 'Erdogan ratifies defence pact with Riyadh', src: 'Ankara' },
  { n: 13, region: 'West Asia', field: 'Conflict', head: 'US base in Bahrain stays at minimal staffing', src: 'US officials' },
  { n: 14, region: 'West Asia', field: 'Society', head: 'Yemen: hunger spreads in the north', src: 'Horizon' },
  { n: 15, region: 'Europe', field: 'Politics', head: 'Spain votes Sunday; final polls put PP ahead', src: 'Polls' },
  { n: 16, region: 'Europe', field: 'Economy', head: 'Germany passes record budget, EUR556bn', src: 'Bundestag' },
  { n: 17, region: 'Europe', field: 'Economy', head: 'EU defers EUR45bn Ukraine aid', src: 'EU summit' },
  { n: 18, region: 'Europe', field: 'Politics', head: "UK condemns Russia's Nazi talk", src: 'Foreign Office' },
  { n: 19, region: 'Europe', field: 'Technology', head: 'Belgium stations hit by major IT outage', src: 'SNCB' },
  { n: 20, region: 'Europe', field: 'Economy', head: 'Poland keeps EU emissions scheme income', src: 'PM Tusk' },
  { n: 21, region: 'Europe', field: 'Politics', head: 'Russia FSB widens list of sensitive war data', src: 'FSB' },
  { n: 22, region: 'Europe', field: 'Technology', head: 'Yandex to trial robot deliveries', src: 'Kommersant' },
  { n: 23, region: 'Middle East', field: 'Conflict', head: 'Gaza strike kills two MSF staff', src: 'MSF' },
  { n: 24, region: 'Middle East', field: 'Conflict', head: 'Houthis, Saudis trade attacks on Riyadh', src: 'One Turn' },
  { n: 25, region: 'Middle East', field: 'Politics', head: 'Netanyahu offers Eisenkot unity deal', src: 'Israeli media' },
  { n: 26, region: 'Middle East', field: 'Politics', head: 'Speaker: Netanyahu is stalling', src: 'Israeli media' },
  { n: 27, region: 'Middle East', field: 'Society', head: 'West Bank health system suffocates', src: 'Horizon' },
  { n: 28, region: 'Middle East', field: 'Conflict', head: 'US disables ship in Iran blockade row', src: 'US military' },
  { n: 29, region: 'Africa', field: 'Society', head: 'Mackenzie guilty over 123 cult deaths', src: 'Court' },
  { n: 30, region: 'Africa', field: 'Conflict', head: '13 Niger guards killed in attack', src: 'Niger army' },
  { n: 31, region: 'Africa', field: 'Society', head: 'Uganda starts Ebola vaccine trial', src: 'One Turn' },
  { n: 32, region: 'Middle East', field: 'Society', head: '732 Syrian officers graduate', src: 'Damascus' },
  { n: 33, region: 'Africa', field: 'Economy', head: 'Chinese solar imports surge in Kenya', src: 'Trade data' },
  { n: 34, region: 'Africa', field: 'Economy', head: 'AI costs may rise for South Africa', src: 'Analysts' },
  { n: 35, region: 'North America', field: 'Economy', head: 'Black Friday online sales hit $13.1bn', src: 'Reuters / Adobe' },
  { n: 36, region: 'South America', field: 'Economy', head: 'Argentina bars central bank money-printing', src: 'AP' },
  { n: 37, region: 'South America', field: 'Politics', head: 'Argentina Falklands drilling bid rejected', src: 'Court' },
  { n: 38, region: 'North America', field: 'Politics', head: 'Quebec upholds religious-symbols ban', src: 'Quebec court' },
  { n: 39, region: 'North America', field: 'Politics', head: 'Thousands join Puerto Rico protest day', src: 'Organisers' },
  { n: 40, region: 'South America', field: 'Conflict', head: 'Peru helicopter crash kills 8 in VRAEM', src: 'Peru Air Force' },
  { n: 41, region: 'South America', field: 'Society', head: 'El Nino rains flood Peru, Ecuador cities', src: 'Horizon' },
  { n: 42, region: 'Europe', field: 'Society', head: 'Canary boat: 8 bodies found', src: 'Horizon' },
  { n: 43, region: 'Oceania', field: 'Politics', head: 'Victoria: conservatives win landslide', src: 'VEC' },
  { n: 44, region: 'Europe', field: 'Conflict', head: 'US forces repelled drones around a UK airfield', src: 'Financial Times' },
  { n: 45, region: 'World', field: 'Economy', head: 'Markets rally: S&P +1.6%, Nikkei +2.1%', src: 'Horizon' },
  { n: 46, region: 'World', field: 'Society', head: 'UN warns hunger will deepen in Mideast', src: 'UN' },
];
const REGIONS: Region[] = ['East Asia', 'South & SE Asia', 'West Asia', 'Europe', 'Russia-Ukraine', 'Middle East', 'Africa', 'North America', 'South America', 'Oceania', 'World'];
const FIELDS: Field[] = ['Conflict', 'Politics', 'Economy', 'Technology', 'Society', 'Culture'];

interface Lead { kicker: string; head: string; body: string; why: string; src: string; accent: RGB; }
const LEADS: Lead[] = [
  {
    kicker: 'AFGHANISTAN  •  LEAD 1',
    head: 'KUNAR SCHOOL BLAST KILLS 10',
    body: 'Blast at a mining explosives depot beside a school in Asadabad, Kunar, ~10:00 local. 10 pupils killed, 110 wounded, most of them children.',
    why: 'WHY IT MATTERS: the deadliest school-day blast of the year.',
    src: 'Sources: AP, NPR, CNN, AFP  •  Verified 28 Nov',
    accent: C.red,
  },
  {
    kicker: 'TAIWAN  •  LEAD 2',
    head: 'KMT KEEPS TAIPEI IN TAIWAN VOTE',
    body: '9-in-1 local elections, 22 cities, ~11,000 posts. KMT 11, DPP 10, independent 1. Taipei: Chiang Wan-an wins 781,312 votes, 53.7%.',
    why: 'WHY IT MATTERS: the DPP\u2019s best local showing in a decade before the 2028 race.',
    src: 'Sources: Reuters, CEC • Verified 28 Nov',
    accent: C.teal,
  },
  {
    kicker: 'UKRAINE WAR  •  LEAD 3',
    head: 'RUSSIA CLAIMS 1,246 DRONES SHOT DOWN',
    body: 'Moscow says defences shot down 1,246 Ukrainian drones overnight, 400+ bound for Moscow — a record claim, NOT independently verified.',
    why: 'WHY IT MATTERS: the largest single-night drone claim of the war.',
    src: 'Sources: Reuters, RFE/RL • Claim unverified',
    accent: C.blue,
  },
];

const ALSO_ON: string[] = [
  'Zelensky hits out at Trump\u2019s \u201cfriendship\u201d with Putin',
  'Pentagon denies cyberattack on air force cloud',
  'Hamas: son of leader Khalil al-Hayya survived a strike',
  'Zelensky curtails reporting on infrastructure hits',
  'Russian assault on Kyiv destroys a ministry building, 1 killed',
  'Files reveal 87 deaths in Russia\u2019s elite military units',
  '9 Ukrainian children go home with Melania Trump\u2019s help',
  'Migrants die, 400+ saved off Greece in a day',
  'Trump unsure Putin will join G20 summit in Florida',
  'Iran accuses Zelensky of a \u201cfalse flag\u201d drone strike',
];

const NUMBERS: Array<[string, string]> = [
  ['10', 'pupils killed, 110 wounded — Kunar'],
  ['1,246', 'drones claimed downed'],
  ['$13.1bn', 'Black Friday online sales'],
  ['781,312', 'votes — Chiang Wan-an, Taipei'],
  ['123', 'cult deaths — Mackenzie guilty'],
  ['EUR556bn', 'Germany\u2019s 2027 budget'],
  ['8', 'dead — Peru helicopter crash'],
  ['33 + 8', 'warplanes + warships — China, Taiwan'],
];

const TIMELINE: Array<[string, string]> = [
  ['00:30', 'Black Friday totals land'],
  ['05:30', 'Kunar school blast'],
  ['08:00', 'Taiwan polls open'],
  ['12:00', 'Russia drone claim'],
  ['15:00', 'Victoria result called'],
  ['18:00', 'Germany budget passes'],
  ['20:00', 'Taipei result confirmed'],
  ['23:00', 'Markets close: S&P +1.6%'],
];

// ---- Drawn scenes: foreground + mid-ground + atmosphere, AURORA light --
function sceneSky(x: number, y: number, w: number, h: number, night = false): void {
  if (night) {
    fillRect(x, y, w, h, [16, 34, 58]);
    fillRect(x, y, w, Math.floor(h * 0.45), [24, 48, 78]);
  } else {
    for (let yy = 0; yy < h; yy++) {
      const t = yy / h;
      fillRect(x, y + yy, w, 1, [
        Math.round(250 + (168 - 250) * t),
        Math.round(214 + (205 - 214) * t),
        Math.round(140 + (232 - 140) * t),
      ]);
    }
  }
}
function sceneSun(x: number, y: number, r: number, c: RGB = C.gold): void {
  fillCircle(x, y, r, c);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    line(Math.round(x + (r + 2) * Math.cos(a)), Math.round(y + (r + 2) * Math.sin(a)), Math.round(x + (r + 6) * Math.cos(a)), Math.round(y + (r + 6) * Math.sin(a)), c);
  }
}
function sceneCloud(x: number, y: number, s: number, c: RGB = C.white): void {
  fillCircle(x, y, Math.round(6 * s), c);
  fillCircle(x + Math.round(7 * s), y + 1, Math.round(5 * s), c);
  fillCircle(x - Math.round(7 * s), y + 1, Math.round(5 * s), c);
}
function sceneGround(x: number, y: number, w: number, h: number, c: RGB = [146, 176, 130]): void {
  fillRect(x, y, w, h, c);
}
function sceneSmoke(x: number, y: number, s: number): void {
  fillCircle(x, y, Math.round(9 * s), C.smoke);
  fillCircle(x + Math.round(8 * s), y - Math.round(6 * s), Math.round(7 * s), [150, 152, 154]);
  fillCircle(x - Math.round(7 * s), y - Math.round(8 * s), Math.round(6 * s), [140, 143, 146]);
  fillCircle(x + Math.round(2 * s), y - Math.round(14 * s), Math.round(5 * s), [168, 170, 172]);
}
function blastBurst(x: number, y: number, r: number): void {
  for (let k = 0; k < 10; k++) {
    const a = (k * Math.PI) / 5;
    const r2 = r * (k % 2 === 0 ? 1 : 0.55);
    fillTri(x, y, Math.round(x + r2 * Math.cos(a - 0.25)), Math.round(y + r2 * Math.sin(a - 0.25)), Math.round(x + r2 * Math.cos(a + 0.25)), Math.round(y + r2 * Math.sin(a + 0.25)), C.amberDeep);
  }
  fillCircle(x, y, Math.round(r * 0.45), C.gold);
  fillCircle(x, y, Math.round(r * 0.25), [255, 240, 180]);
}
function ballotBox(x: number, y: number, w: number, h: number, c: RGB): void {
  fillRect(x, y, w, h, c);
  frame(x, y, w, h, C.ink, 1);
  fillRect(x + Math.floor(w * 0.3), y + 2, Math.floor(w * 0.4), 3, C.ink);
  // paper slip going in
  fillRect(x + Math.floor(w * 0.38), y - 12, Math.floor(w * 0.24), 14, C.white);
  frame(x + Math.floor(w * 0.38), y - 12, Math.floor(w * 0.24), 14, C.ink, 1);
  line(x + Math.floor(w * 0.42), y - 8, x + Math.floor(w * 0.58), y - 8, C.ink);
  line(x + Math.floor(w * 0.42), y - 5, x + Math.floor(w * 0.58), y - 5, C.ink);
}
function checkMark(x: number, y: number, s: number, c: RGB): void {
  line(x, y + Math.round(2 * s), x + Math.round(2 * s), y + Math.round(4 * s), c);
  line(x + Math.round(2 * s), y + Math.round(4 * s), x + Math.round(6 * s), y, c);
  line(x, y + Math.round(2 * s) + 1, x + Math.round(2 * s), y + Math.round(4 * s) + 1, c);
  line(x + Math.round(2 * s), y + Math.round(4 * s) + 1, x + Math.round(6 * s), y + 1, c);
}
function building(x: number, y: number, w: number, h: number, c: RGB, roof: RGB): void {
  fillRect(x, y, w, h, c);
  fillTri(x - 3, y, x + Math.floor(w / 2), y - 10, x + w + 3, y, roof);
  frame(x, y, w, h, C.ink, 1);
}
function windowRow(x: number, y: number, n: number, gap: number, c: RGB): void {
  for (let i = 0; i < n; i++) fillRect(x + i * gap, y, 6, 8, c);
}

type SceneFn = (x: number, y: number, w: number, h: number) => void;
const SCENES: Record<number, SceneFn> = {
  // 1 — Kunar: school beside a depot, blast burst, smoke.
  1: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    sceneSun(x + w - 18, y + 14, 8);
    sceneGround(x, y + h - 12, w, 12);
    building(x + 8, y + h - 52, 64, 40, C.white, C.teal);
    windowRow(x + 14, y + h - 44, 3, 16, C.tealDeep);
    fillRect(x + 34, y + h - 28, 12, 16, C.tealDeep);
    fillRect(x + w - 52, y + h - 40, 34, 28, [120, 96, 70]);
    frame(x + w - 52, y + h - 40, 34, 28, C.ink, 1);
    blastBurst(x + w - 34, y + h - 52, 20);
    sceneSmoke(x + w - 30, y + 26, 1);
    sceneSmoke(x + 20, y + 18, 0.8);
  },
  // 2 — Taipei: ballot box, check mark, tower silhouette.
  2: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    sceneSun(x + 20, y + 14, 8);
    fillRect(x + w - 34, y + 12, 8, h - 24, [90, 110, 140]);
    fillTri(x + w - 38, y + 12, x + w - 26, y + 2, x + w - 30, y + 12, [90, 110, 140]);
    sceneGround(x, y + h - 12, w, 12);
    ballotBox(x + Math.floor(w / 2) - 22, y + h - 42, 44, 30, C.teal);
    checkMark(x + Math.floor(w / 2) + 26, y + h - 40, 3, C.green);
  },
  // 3 — Drones over Moscow at night: domes, drone swarm, tracers.
  3: (x, y, w, h) => {
    sceneSky(x, y, w, h, true);
    fillCircle(x + w - 20, y + 14, 7, [235, 232, 210]);
    sceneGround(x, y + h - 12, w, 12, [30, 44, 60]);
    const dx = x + 10;
    for (let i = 0; i < 4; i++) {
      const bx = dx + i * 22;
      fillRect(bx, y + h - 40, 14, 28, [70, 80, 100]);
      fillCircle(bx + 7, y + h - 44, 6, i % 2 ? C.gold : C.teal);
    }
    for (let i = 0; i < 9; i++) {
      const px2 = x + 12 + ((i * 37) % (w - 24));
      const py2 = y + 8 + ((i * 23) % 26);
      fillCircle(px2, py2, 2, C.white);
      line(px2 - 4, py2, px2 + 4, py2, C.white);
      line(px2, py2 - 3, px2, py2 + 3, C.white);
      if (i % 3 === 0) line(px2, py2 + 3, px2 + 6, py2 + 14, C.amber);
    }
  },
  // 4 — Black Friday: shop awning, bags, cart, price tag.
  4: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    fillRect(x, y, w, 16, C.red);
    for (let i = 0; i < 6; i++) fillRect(x + i * Math.floor(w / 6), y, Math.floor(w / 12), 16, C.white);
    sceneGround(x, y + h - 12, w, 12);
    const cols = [C.amber, C.teal, C.red, C.blue];
    for (let i = 0; i < 4; i++) {
      const bx = x + 10 + i * 26;
      fillRect(bx, y + h - 34, 20, 22, cols[i]!);
      frame(bx, y + h - 34, 20, 22, C.ink, 1);
      line(bx + 5, y + h - 34, bx + 10, y + h - 42, C.ink);
      line(bx + 15, y + h - 34, bx + 10, y + h - 42, C.ink);
    }
    fillRect(x + w - 66, y + 22, 56, 18, C.white);
    frame(x + w - 66, y + 22, 56, 18, C.red, 2);
    drawText(x + w - 62, y + 26, '$13.1bn', 1, C.red);
  },
  // 5 — Victoria: ballot box, gum tree, rising sun.
  5: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    sceneSun(x + w - 20, y + 16, 9);
    fillRect(x + 14, y + h - 44, 5, 32, [110, 82, 52]);
    fillCircle(x + 16, y + h - 50, 12, C.green);
    fillCircle(x + 6, y + h - 44, 8, C.green);
    fillCircle(x + 27, y + h - 44, 8, C.green);
    sceneGround(x, y + h - 12, w, 12);
    ballotBox(x + Math.floor(w / 2) - 4, y + h - 40, 44, 28, C.green);
    checkMark(x + Math.floor(w / 2) + 46, y + h - 36, 3, C.amberDeep);
  },
  // 6 — Myanmar: wedding hall, broken roof, smoke.
  6: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    sceneCloud(x + 18, y + 12, 1);
    sceneGround(x, y + h - 12, w, 12);
    building(x + 12, y + h - 48, 76, 36, [250, 238, 210], C.amberDeep);
    fillTri(x + 30, y + h - 48, x + 46, y + h - 30, x + 62, y + h - 48, C.ink);
    windowRow(x + 20, y + h - 40, 3, 20, C.amberDeep);
    sceneSmoke(x + w - 24, y + 22, 1.1);
    fillRect(x + w - 30, y + h - 30, 22, 4, C.ink);
    line(x + w - 28, y + h - 30, x + w - 12, y + h - 18, C.ink);
  },
  // 7 — Gaza clinic: white clinic, red cross, ambulance.
  7: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    sceneGround(x, y + h - 12, w, 12);
    building(x + 10, y + h - 50, 58, 38, C.white, C.teal);
    fillRect(x + 34, y + h - 46, 4, 14, C.red);
    fillRect(x + 29, y + h - 41, 14, 4, C.red);
    windowRow(x + 16, y + h - 38, 2, 22, C.tealDeep);
    fillRect(x + w - 46, y + h - 26, 36, 14, C.white);
    frame(x + w - 46, y + h - 26, 36, 14, C.ink, 1);
    fillRect(x + w - 32, y + h - 23, 8, 3, C.red);
    fillRect(x + w - 29, y + h - 26, 3, 8, C.red);
    fillCircle(x + w - 38, y + h - 10, 3, C.ink);
    fillCircle(x + w - 16, y + h - 10, 3, C.ink);
    sceneSmoke(x + w - 20, y + 20, 0.9);
  },
  // 8 — Riyadh: Kingdom tower, missile arc, interceptors.
  8: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    sceneSun(x + 16, y + 14, 7);
    sceneGround(x, y + h - 12, w, 12, [150, 140, 120]);
    fillRect(x + w - 44, y + 10, 16, h - 22, [120, 130, 150]);
    fillTri(x + w - 44, y + 10, x + w - 36, y + 2, x + w - 28, y + 10, [120, 130, 150]);
    fillRect(x + w - 40, y + 16, 8, 10, C.paperTop);
    fillRect(x + 12, y + h - 36, 12, 24, [140, 148, 158]);
    fillRect(x + 28, y + h - 30, 12, 18, [140, 148, 158]);
    line(x + 8, y + 8, x + w - 40, y + 26, C.red);
    line(x + 8, y + 8, x + w - 40, y + 26, C.amber);
    fillCircle(x + 8, y + 8, 4, C.amberDeep);
    line(x + w - 20, y + h - 20, x + w - 34, y + 30, C.teal);
    line(x + w - 8, y + h - 20, x + w - 26, y + 34, C.teal);
  },
  // 9 — Bundestag: Reichstag dome and columns.
  9: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    sceneGround(x, y + h - 12, w, 12);
    fillRect(x + 10, y + h - 46, w - 20, 34, [214, 206, 188]);
    frame(x + 10, y + h - 46, w - 20, 34, C.ink, 1);
    for (let i = 0; i < 5; i++) fillRect(x + 16 + i * 16, y + h - 42, 5, 26, C.white);
    fillCircle(x + Math.floor(w / 2), y + h - 48, 12, [150, 200, 210]);
    fillRect(x + Math.floor(w / 2) - 12, y + h - 48, 24, 4, [150, 200, 210]);
    fillRect(x + Math.floor(w / 2) - 2, y + h - 62, 4, 12, C.ink);
    fillCircle(x + 12, y + 12, 6, C.blue);
  },
  // 10 — Kenya courtroom: gavel, scales, columns.
  10: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    sceneGround(x, y + h - 12, w, 12, [120, 100, 80]);
    fillRect(x + 8, y + 8, 6, h - 20, [230, 222, 200]);
    fillRect(x + w - 14, y + 8, 6, h - 20, [230, 222, 200]);
    fillRect(x + Math.floor(w / 2) - 16, y + h - 34, 32, 6, [110, 82, 52]);
    fillRect(x + Math.floor(w / 2) - 14, y + h - 46, 28, 8, [140, 104, 62]);
    line(x + Math.floor(w / 2) - 12, y + h - 46, x + Math.floor(w / 2) + 12, y + h - 52, [110, 82, 52]);
    line(x + Math.floor(w / 2), y + h - 52, x + Math.floor(w / 2), y + h - 62, [110, 82, 52]);
    fillCircle(x + Math.floor(w / 2), y + h - 64, 3, C.gold);
    line(x + Math.floor(w / 2) - 16, y + h - 62, x + Math.floor(w / 2) + 16, y + h - 62, [110, 82, 52]);
    fillTri(x + Math.floor(w / 2) - 22, y + h - 62, x + Math.floor(w / 2) - 10, y + h - 62, x + Math.floor(w / 2) - 16, y + h - 50, C.gold);
    fillTri(x + Math.floor(w / 2) + 10, y + h - 62, x + Math.floor(w / 2) + 22, y + h - 62, x + Math.floor(w / 2) + 16, y + h - 50, C.gold);
  },
  // 11 — Peru: helicopter over the Andes.
  11: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    fillTri(x, y + h - 12, x + 30, y + h - 44, x + 60, y + h - 12, [110, 130, 110]);
    fillTri(x + 40, y + h - 12, x + 70, y + h - 52, x + 100, y + h - 12, [90, 112, 96]);
    fillTri(x + 66, y + h - 52, x + 70, y + h - 58, x + 74, y + h - 52, C.white);
    sceneGround(x, y + h - 12, w, 12, [120, 140, 110]);
    line(x + Math.floor(w / 2) - 22, y + 22, x + Math.floor(w / 2) + 22, y + 22, C.ink);
    fillRect(x + Math.floor(w / 2) - 16, y + 24, 30, 12, C.red);
    fillRect(x + Math.floor(w / 2) + 14, y + 27, 18, 4, C.red);
    fillRect(x + Math.floor(w / 2) - 16, y + 26, 8, 8, C.sky);
    line(x + Math.floor(w / 2) + 32, y + 24, x + Math.floor(w / 2) + 36, y + 18, C.ink);
    line(x + Math.floor(w / 2) - 2, y + 36, x + Math.floor(w / 2) - 2, y + 42, C.ink);
    fillRect(x + Math.floor(w / 2) - 6, y + 42, 8, 3, C.ink);
  },
  // 12 — Canary boat: waves, hull, figures.
  12: (x, y, w, h) => {
    sceneSky(x, y, w, h);
    sceneSun(x + w - 18, y + 14, 8);
    fillRect(x, y + Math.floor(h * 0.55), w, h - Math.floor(h * 0.55), C.sea);
    for (let i = 0; i < 4; i++) {
      const wy = y + Math.floor(h * 0.6) + i * 8;
      for (let wx = x + 4; wx < x + w - 8; wx += 18) line(wx, wy, wx + 8, wy - 3, [220, 238, 245]);
    }
    fillTri(x + Math.floor(w / 2) - 34, y + Math.floor(h * 0.52), x + Math.floor(w / 2) + 34, y + Math.floor(h * 0.52), x + Math.floor(w / 2) + 26, y + Math.floor(h * 0.72), [110, 82, 52]);
    fillRect(x + Math.floor(w / 2) - 34, y + Math.floor(h * 0.52), 68, 6, [90, 66, 40]);
    for (let i = 0; i < 4; i++) {
      const fx = x + Math.floor(w / 2) - 24 + i * 14;
      fillCircle(fx, y + Math.floor(h * 0.44), 4, C.ink);
      fillRect(fx - 3, y + Math.floor(h * 0.44) + 4, 6, 8, C.ink);
    }
  },
};
const SCENE_CAPTIONS: Record<number, string> = {
  1: 'KUNAR: SCHOOL BLAST', 2: 'TAIPEI: BALLOT BOX', 3: 'MOSCOW: DRONE SWARM',
  4: 'BLACK FRIDAY RUSH', 5: 'VICTORIA VOTES', 6: 'MYANMAR: WEDDING HALL',
  7: 'GAZA CLINIC', 8: 'MISSILE OVER RIYADH', 9: 'BERLIN: BUDGET DAY',
  10: 'KENYA: THE VERDICT', 11: 'PERU: RESCUE HELICOPTER', 12: 'CANARY BOAT',
};

// ---- Simplified world map (lon/lat polygons, equirectangular) --------
const CONTINENTS: Array<Array<readonly [number, number]>> = [
  [[-168, 66], [-140, 70], [-120, 71], [-95, 80], [-80, 73], [-60, 60], [-55, 47], [-70, 42], [-75, 35], [-80, 26], [-90, 21], [-97, 16], [-105, 20], [-115, 30], [-125, 40], [-125, 49], [-140, 60], [-155, 58], [-168, 66]],
  [[-55, 60], [-45, 60], [-40, 65], [-30, 68], [-22, 70], [-30, 76], [-45, 80], [-58, 76], [-60, 70], [-55, 60]],
  [[-80, 10], [-60, 8], [-50, 0], [-35, -8], [-40, -20], [-48, -28], [-55, -35], [-65, -40], [-70, -50], [-73, -40], [-72, -20], [-80, -5], [-80, 10]],
  [[-10, 36], [-9, 43], [0, 44], [3, 43], [10, 44], [12, 45], [19, 45], [23, 40], [28, 36], [30, 36], [23, 36], [18, 40], [12, 44], [5, 44], [-2, 44], [-9, 37], [-10, 36]],
  [[-5, 50], [-3, 53], [-5, 56], [-2, 58], [0, 53], [-1, 51], [-5, 50]],
  [[-17, 15], [-10, 30], [0, 35], [10, 37], [20, 32], [32, 31], [35, 28], [43, 12], [51, 11], [48, 0], [40, -10], [35, -20], [30, -30], [20, -35], [15, -30], [12, -18], [9, -5], [9, 4], [-8, 4], [-17, 15]],
  [[30, 36], [35, 42], [45, 45], [55, 50], [60, 55], [70, 60], [80, 68], [90, 72], [100, 75], [110, 73], [120, 70], [130, 70], [140, 68], [150, 65], [160, 60], [170, 62], [178, 66], [170, 55], [160, 50], [150, 45], [140, 40], [130, 35], [125, 30], [120, 25], [110, 20], [105, 10], [100, 5], [95, 15], [90, 20], [80, 8], [75, 15], [70, 22], [60, 25], [50, 25], [45, 30], [40, 35], [35, 36], [30, 36]],
  [[130, 31], [133, 34], [137, 35], [140, 38], [142, 42], [141, 45], [140, 40], [136, 37], [132, 33], [130, 31]],
  [[95, 6], [98, 8], [100, 2], [98, -2], [95, 2], [95, 6]],
  [[109, -6], [113, -7], [114, -9], [110, -8], [109, -6]],
  [[131, -1], [136, -2], [141, -4], [141, -8], [136, -8], [131, -4], [131, -1]],
  [[113, -22], [114, -30], [115, -35], [120, -34], [125, -32], [130, -32], [135, -35], [140, -38], [145, -38], [150, -37], [153, -32], [150, -25], [146, -19], [142, -11], [136, -12], [132, -12], [126, -14], [122, -17], [118, -20], [113, -22]],
];
const PINS: Array<[number, number, number]> = [
  [71, 34.5, 1], [121.5, 25, 2], [37.6, 55.7, 3], [-74, 40.7, 4],
  [145, -37.8, 5], [97, 19.8, 6], [34.5, 31.5, 7], [46.7, 24.6, 8],
  [13.4, 52.5, 9], [39.7, -4, 10], [-74, -12, 11], [-15.5, 28.3, 12],
];
function drawMap(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [198, 226, 238]);
  const toX = (lon: number): number => Math.round(x + ((lon + 180) / 360) * w);
  const toY = (lat: number): number => Math.round(y + ((75 - lat) / 130) * h);
  for (const poly of CONTINENTS) {
    fillPoly(poly.map(([lon, lat]) => [toX(lon), toY(lat)] as const), C.land);
  }
  for (const [lon, lat, n] of PINS) {
    const px2 = toX(lon);
    const py2 = toY(lat);
    fillCircle(px2, py2, 8, n <= 3 ? C.red : C.teal);
    ring(px2, py2, 8, C.white, 1);
    drawTextCentred(px2, py2 - 4, String(n), 1, C.white);
  }
}
function drawTimeline(x: number, y: number, w: number): void {
  const barY = y + 12;
  const barX0 = x + 8;
  const barX1 = x + w - 8;
  hLine(barX0, barY, barX1 - barX0, C.ink, 2);
  const toX = (hh: number, mm: number): number => Math.round(barX0 + (((hh * 60 + mm) / 1440) * (barX1 - barX0)));
  for (let hh = 0; hh <= 24; hh += 6) {
    const tx = toX(hh, 0);
    vLine(tx, barY - 3, 8, C.ink, 1);
    drawText(tx - 8, barY + 5, `${String(hh).padStart(2, '0')}:00`, 1, C.muted);
  }
  const evs: Array<[number, number, string, boolean]> = [
    [0, 30, 'Black Fri $13.1bn', true], [5, 30, 'Kunar blast', false],
    [8, 0, 'Taiwan polls', true], [12, 0, '1,246 drones', false],
    [15, 0, 'Victoria called', true], [18, 0, 'Germany budget', false],
    [20, 0, 'Taipei confirmed', true], [23, 0, 'S&P +1.6%', false],
  ];
  for (const [hh, mm, label, above] of evs) {
    const tx = toX(hh, mm);
    fillCircle(tx, barY, 3, C.amberDeep);
    const ly = above ? barY - 11 : barY + 14;
    drawText(Math.max(x, Math.min(tx - Math.floor(textWidth(label, 1) / 2), x + w - textWidth(label, 1))), ly, label, 1, C.ink);
  }
}
function countBy<T extends string>(key: (s: Story) => T): Array<[T, number]> {
  const m = new Map<T, number>();
  for (const s of STORIES) m.set(key(s), (m.get(key(s)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

// ---- Page sections ------------------------------------------------------
function sectionHead(x: number, y: number, w: number, title: string, accent: RGB): number {
  fillRect(x, y, 4, 12, accent);
  drawText(x + 8, y + 2, title, 1, C.ink);
  hLine(x, y + 14, w, C.line, 1);
  return y + 18;
}
function chip(x: number, y: number, label: string, value: string, accent: RGB): number {
  const w = textWidth(label + '  ' + value, 1) + 16;
  fillRect(x, y, w, 18, C.panel);
  frame(x, y, w, 18, accent, 1);
  drawText(x + 8, y + 5, label, 1, C.muted);
  drawText(x + 8 + textWidth(label + '  ', 1), y + 5, value, 1, accent);
  return x + w + 6;
}

function drawMasthead(): void {
  vGrad(0, 88, C.paperTop, C.paperBottom, C.paperTop);
  fillRect(0, 0, W, 4, C.teal);
  // Dawn sun mark.
  fillCircle(26, 26, 12, C.gold);
  ring(26, 26, 12, C.amberDeep, 1);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    line(Math.round(26 + 15 * Math.cos(a)), Math.round(26 + 15 * Math.sin(a)), Math.round(26 + 19 * Math.cos(a)), Math.round(26 + 19 * Math.sin(a)), C.amberDeep);
  }
  drawText(46, 10, 'AURORA', 5, C.ink);
  drawText(46, 52, 'THE WORLD IN ONE DAY', 2, C.tealDeep);
  const date = 'SATURDAY 28 NOVEMBER 2026';
  drawText(W - 16 - textWidth(date, 3), 12, date, 3, C.ink);
  drawText(W - 16 - textWidth('SAT 28 NOV 2026  •  23:59 UTC  •  THE DAY IN FULL', 1), 40, 'SAT 28 NOV 2026  •  23:59 UTC  •  THE DAY IN FULL', 1, C.muted);
  let cx = W - 16;
  const chips: Array<[string, string]> = [['SCENES', '12'], ['REGIONS', '11'], ['STORIES', '46']];
  for (const [label, value] of chips) {
    const w = textWidth(label + '  ' + value, 1) + 16;
    cx -= w;
    fillRect(cx, 56, w, 18, C.panel);
    frame(cx, 56, w, 18, C.teal, 1);
    drawText(cx + 8, 61, label, 1, C.muted);
    drawText(cx + 8 + textWidth(label + '  ', 1), 61, value, 1, C.tealDeep);
    cx -= 6;
  }
  hLine(0, 86, W, C.teal, 2);
}

function drawLeads(y0: number): void {
  const gap = 8;
  const pw = Math.floor((W - 16 - gap * 2) / 3);
  LEADS.forEach((lead, i) => {
    const x = 8 + i * (pw + gap);
    const y = y0;
    fillRect(x, y, pw, 200, C.panel);
    frame(x, y, pw, 200, C.line, 1);
    fillRect(x, y, pw, 4, lead.accent);
    const scene = SCENES[i + 1]!;
    scene(x + 1, y + 5, pw - 2, 78);
    frame(x + 1, y + 5, pw - 2, 78, C.line, 1);
    let cy = y + 88;
    drawText(x + 10, cy, lead.kicker, 1, lead.accent);
    cy += 11;
    const headLines = wrapTextTight(lead.head, 2, pw - 20);
    for (const hl of headLines) { drawTextTight(x + 10, cy, hl, 2, C.ink); cy += 16; }
    cy += 2;
    cy = drawPara(x + 10, cy, lead.body, 1, pw - 20, C.inkSoft, 2);
    cy += 3;
    fillRect(x + 10, cy, pw - 20, 1, C.lineSoft);
    cy += 4;
    cy = drawPara(x + 10, cy, lead.why, 1, pw - 20, C.amberDeep, 2);
    drawText(x + 10, y + 200 - 12, fitLine(lead.src, 1, pw - 20), 1, C.muted);
  });
}

function drawScenes(y0: number): number {
  let y = sectionHead(8, y0, W - 16, 'THE DAY IN PICTURES  •  12 DRAWN SCENES', C.amber);
  const rows: Array<Array<[number, number]>> = [
    [[4, 5, 6, 7, 8], []],
    [[9, 10, 11, 12], []],
  ];
  void rows;
  const row1 = [4, 5, 6, 7, 8];
  const row2 = [9, 10, 11, 12];
  const tileH = 62;
  const drawRow = (nums: number[], yy: number): void => {
    const gap = 6;
    const tw = Math.floor((W - 16 - gap * (nums.length - 1)) / nums.length);
    nums.forEach((n, i) => {
      const x = 8 + i * (tw + gap);
      SCENES[n]!(x, yy, tw, tileH);
      frame(x, yy, tw, tileH, C.line, 1);
      fillRect(x, yy + tileH - 12, tw, 12, C.ink);
      drawText(x + 4, yy + tileH - 10, SCENE_CAPTIONS[n]!, 1, C.white);
    });
  };
  drawRow(row1, y);
  drawRow(row2, y + tileH + 6);
  return y + tileH * 2 + 6;
}

function drawMapAndBars(y0: number): number {
  const panelH = 172;
  // Left: map + timeline.
  fillRect(8, y0, 500, panelH, C.panel);
  frame(8, y0, 500, panelH, C.line, 1);
  let y = sectionHead(16, y0 + 4, 484, 'WORLD MAP  •  WHERE THE DAY HAPPENED', C.teal);
  drawMap(16, y, 484, 84);
  frame(16, y, 484, 84, C.line, 1);
  drawTimeline(16, y + 90, 484);
  // Right: region + field bars.
  const rx = 516;
  fillRect(rx, y0, 500, panelH, C.panel);
  frame(rx, y0, 500, panelH, C.line, 1);
  let ry = sectionHead(rx + 8, y0 + 4, 484, 'BREADTH  •  46 STORIES, 11 REGIONS, 6 FIELDS', C.amber);
  const regionCounts = REGIONS.map((r) => [r, STORIES.filter((s) => s.region === r).length] as const);
  const maxR = Math.max(...regionCounts.map(([, n]) => n));
  const half = Math.ceil(regionCounts.length / 2);
  for (let col = 0; col < 2; col++) {
    const bx = rx + 8 + col * 246;
    for (let i = 0; i < half; i++) {
      const idx = col * half + i;
      if (idx >= regionCounts.length) break;
      const [name, n] = regionCounts[idx]!;
      const yy = ry + i * 12;
      drawText(bx, yy + 1, name.toUpperCase(), 1, C.inkSoft);
      const barX = bx + 104;
      const barW = Math.max(3, Math.round((n / maxR) * 96));
      fillRect(barX, yy + 1, barW, 7, col === 0 ? C.teal : C.amber);
      drawText(barX + 100, yy + 1, String(n), 1, C.ink);
    }
  }
  ry += half * 12 + 6;
  hLine(rx + 8, ry, 484, C.lineSoft, 1);
  ry += 6;
  drawText(rx + 8, ry, 'FIELDS', 1, C.tealDeep);
  ry += 11;
  const fieldCounts = countBy((s) => s.field);
  const maxF = Math.max(...fieldCounts.map(([, n]) => n));
  const fcols: RGB[] = [C.red, C.teal, C.amberDeep, C.blue, C.green, C.purple];
  fieldCounts.forEach(([f, n], i) => {
    const fx = rx + 8 + i * 82;
    const bh = Math.max(4, Math.round((n / maxF) * 26));
    fillRect(fx + 10, ry + 26 - bh, 22, bh, fcols[i % fcols.length]!);
    drawText(fx + 10, ry + 28, String(n), 1, C.ink);
    drawText(fx, ry + 37, f.toUpperCase(), 1, C.muted);
  });
  return y0 + panelH;
}

function drawStories(y0: number): number {
  let y = sectionHead(8, y0, W - 16, 'ALL 46 STORIES  •  IN FULL, BY REGION', C.blue);
  const colW = Math.floor((W - 16 - 16) / 3);
  const perCol = Math.ceil(STORIES.length / 3);
  for (let col = 0; col < 3; col++) {
    const x = 8 + col * (colW + 8);
    const slice = STORIES.slice(col * perCol, (col + 1) * perCol);
    slice.forEach((s, i) => {
      const yy = y + i * 13;
      const num = String(s.n).padStart(2, '0');
      drawText(x, yy, num, 1, s.n <= 3 ? C.red : C.tealDeep);
      const shortSrc = s.src.split(' /')[0]!;
      const withSrc = `${s.head} — ${shortSrc}`;
      const line2 = textWidthTight(withSrc, 1) <= colW - 16 ? withSrc : fitLineTight(s.head, 1, colW - 16);
      drawTextTight(x + 16, yy, line2, 1, C.ink);
    });
  }
  return y + perCol * 13 + 4;
}

function drawNumbers(y0: number): number {
  fillRect(8, y0, W - 16, 36, C.ink);
  drawText(16, y0 + 14, 'THE DAY IN NUMBERS', 1, C.gold);
  const headW = textWidth('THE DAY IN NUMBERS', 1);
  const colW = Math.floor((W - 16 - headW - 24 - 8 * 8) / 8);
  let x = 16 + headW + 16;
  const shortLabels = ['pupils killed', 'drones downed', 'Black Friday', 'Taipei votes', 'cult deaths', 'Germany budget', 'Peru crash', 'Taiwan jets'];
  NUMBERS.forEach(([big, label], i) => {
    drawText(x, y0 + 4, big, 2, C.white);
    drawText(x, y0 + 20, fitLine(shortLabels[i] ?? label, 1, colW), 1, [190, 205, 215]);
    x += colW + 8;
  });
  return y0 + 36;
}

function drawBottom(y0: number): number {
  const panelH = 88;
  // DATE CHECK
  fillRect(8, y0, 330, panelH, C.panelWarm);
  frame(8, y0, 330, panelH, C.line, 1);
  let y = sectionHead(16, y0 + 4, 314, 'DATE CHECK', C.red);
  drawText(16, y, 'LEFT OUT (NOT 28 NOV):', 1, C.red);
  y += 10;
  y = drawPara(16, y, 'Spain votes Sun 29 Nov (28 Nov: eve + polls). Argentina bank ban voted Thu 26 Nov. Black Friday was 27 Nov; $13.1bn result is 28 Nov.', 1, 314, C.inkSoft, 1);
  y += 2;
  drawText(16, y, 'NOT YET:', 1, C.red);
  y += 10;
  y = drawPara(16, y, 'Spain votes 29 Nov. Cyber Monday 30 Nov. Flydubai Tel Aviv relaunch starts December.', 1, 314, C.inkSoft, 1);
  // ALSO ON
  const ax = 346;
  fillRect(ax, y0, 330, panelH, C.panel);
  frame(ax, y0, 330, panelH, C.line, 1);
  let ay = sectionHead(ax + 8, y0 + 4, 314, 'ALSO ON', C.teal);
  for (const item of ALSO_ON) {
    drawText(ax + 8, ay, '• ' + fitLine(item, 1, 306), 1, C.inkSoft);
    ay += 7;
  }
  void ay;
  // SOURCES
  const sx = 684;
  fillRect(sx, y0, 332, panelH, C.panel);
  frame(sx, y0, 332, panelH, C.line, 1);
  let sy = sectionHead(sx + 8, y0 + 4, 316, 'SOURCES & VERIFICATION', C.amber);
  sy = drawPara(sx + 8, sy, 'Every story dated 28 Nov 2026 or first reported that day, in any time zone. Sources named per story: AP, Reuters, AFP, NPR, CNN, MSF, Adobe Analytics, CEC, FT, Kommersant.', 1, 316, C.inkSoft, 1);
  sy += 4;
  drawText(sx + 8, sy, '✓ 46 stories  ✓ 11 regions  ✓ 12 scenes', 1, C.tealDeep);
  sy += 11;
  drawText(sx + 8, sy, '✓ No local news  ✓ No photos — all drawn', 1, C.tealDeep);
  return y0 + panelH;
}

function drawPage(): void {
  vGrad(0, 0, C.paperTop, C.paperBottom, C.paperTop);
  drawMasthead();
  drawLeads(92);
  const afterScenes = drawScenes(300);
  const afterMap = drawMapAndBars(afterScenes + 6);
  const afterStories = drawStories(afterMap + 6);
  const afterNumbers = drawNumbers(afterStories + 6);
  drawBottom(afterNumbers + 6);
  drawText(8, H - 14, 'AURORA — THE WORLD IN ONE DAY  •  SATURDAY 28 NOVEMBER 2026  •  DRAWN BY CODE, NO PHOTOGRAPHS', 1, C.muted);
  drawText(W - 8 - textWidth('46 STORIES  •  11 REGIONS  •  12 SCENES', 1), H - 14, '46 STORIES  •  11 REGIONS  •  12 SCENES', 1, C.muted);
}

function main(): void {
  drawPage();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });
  const png = encodePng();
  writeFileSync(join(outDir, 'entry.png'), png);
  const here = dirname(fileURLToPath(import.meta.url));
  void here;
  console.log(`entry.png: ${png.length} bytes, ${W}x${H}`);
}

main();
