// news-image-20261206 — "Sum up 6 December's world news in one image".
//
// A code-drawn newspaper front page for Sunday 6 December 2026: six stories
// from around the world, each with its own flat pictogram, plus an "also today"
// ticker. Node 22, standard library only (node:fs, node:path, node:zlib).
// No network, no clock, no randomness: two runs write byte-identical PNGs.
//
// Usage: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// (honours MAKEFUN_OUTPUT_DIR, then OUTPUT_DIR, then /output).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

// ---------------------------------------------------------------------------
// Pixel canvas + PNG encoder (RGBA, filter 0, zlib level 9)
// ---------------------------------------------------------------------------

type RGB = [number, number, number];

class Canvas {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8Array;
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 4);
  }
  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.data[i] = c[0];
    this.data[i + 1] = c[1];
    this.data[i + 2] = c[2];
    this.data[i + 3] = 255;
  }
  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.ceil(x + w));
    const y1 = Math.min(this.h, Math.ceil(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.set(xx, yy, c);
    }
  }
  // Filled circle.
  disc(cx: number, cy: number, r: number, c: RGB): void {
    const x0 = Math.floor(cx - r);
    const x1 = Math.ceil(cx + r);
    const y0 = Math.floor(cy - r);
    const y1 = Math.ceil(cy + r);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) this.set(x, y, c);
      }
    }
  }
  // Filled polygon (scanline fill). pts: flat [x0,y0,x1,y1,...].
  poly(pts: number[], c: RGB): void {
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < pts.length; i += 2) {
      minY = Math.min(minY, pts[i]!);
      maxY = Math.max(maxY, pts[i]!);
    }
    const n = pts.length / 2;
    for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(this.h - 1, Math.ceil(maxY)); y++) {
      const xs: number[] = [];
      for (let i = 0; i < n; i++) {
        const x1 = pts[i * 2]!;
        const y1 = pts[i * 2 + 1]!;
        const j = (i + 1) % n;
        const x2 = pts[j * 2]!;
        const y2 = pts[j * 2 + 1]!;
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
          xs.push(x1 + ((y + 0.5 - y1) / (y2 - y1)) * (x2 - x1));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.max(0, Math.floor(xs[k]!));
        const xb = Math.min(this.w - 1, Math.ceil(xs[k + 1]!));
        for (let x = xa; x <= xb; x++) this.set(x, y, c);
      }
    }
  }
  // Thick line (Bresenham + discs at each step).
  line(x0: number, y0: number, x1: number, y1: number, t: number, c: RGB): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    for (let i = 0; i <= steps; i++) {
      const x = x0 + (dx * i) / steps;
      const y = y0 + (dy * i) / steps;
      this.disc(x, y, t / 2, c);
    }
  }
  // Filled triangle helper.
  tri(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, c: RGB): void {
    this.poly([x1, y1, x2, y2, x3, y3], c);
  }
}

const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function encodePNG(cv: Canvas): Buffer {
  const raw = new Uint8Array((cv.w * 4 + 1) * cv.h);
  for (let y = 0; y < cv.h; y++) {
    raw[y * (cv.w * 4 + 1)] = 0; // filter: none
    raw.set(cv.data.subarray(y * cv.w * 4, (y + 1) * cv.w * 4), y * (cv.w * 4 + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, cv.w);
  dv.setUint32(4, cv.h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  const parts: Uint8Array[] = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ];
  return Buffer.concat(parts);
}

// ---------------------------------------------------------------------------
// 5x7 bitmap font (uppercase, digits, common punctuation). Each glyph is 7
// rows of 5 cells; '#' is ink, '.' is blank.
// ---------------------------------------------------------------------------

const FONT: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#..##', '#.#.#', '##..#', '#...#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '...#.', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.....', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.#...'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '&': ['.###.', '#...#', '#...#', '.#.#.', '#.#..', '#.#.#', '.##.#'],
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '#.##.', '#..##'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  "'": ['..#..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '.....', '.....', '.....', '.....', '.....'],
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  '|': ['..#..', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
};

const GLYPH_W = 5;
const GLYPH_H = 7;

function textWidth(text: string, scale: number): number {
  if (text.length === 0) return 0;
  return text.length * (GLYPH_W + 1) * scale - scale;
}

function drawText(cv: Canvas, x: number, y: number, text: string, scale: number, color: RGB): void {
  const upper = text.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    const g = FONT[upper[i]!] ?? FONT[' ']!;
    const gx = x + i * (GLYPH_W + 1) * scale;
    for (let r = 0; r < GLYPH_H; r++) {
      const row = g[r]!;
      for (let c = 0; c < GLYPH_W; c++) {
        if (row[c] === '#') cv.rect(gx + c * scale, y + r * scale, scale, scale, color);
      }
    }
  }
}

/** Greedy word wrap; returns at most maxLines lines (last line gets an ellipsis-free trim). */
function wrapText(text: string, maxWidth: number, scale: number, maxLines: number): string[] {
  const words = text.toUpperCase().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const trial = cur ? cur + ' ' + w : w;
    if (textWidth(trial, scale) <= maxWidth || cur === '') {
      cur = trial;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) return lines;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

function drawTextBlock(
  cv: Canvas,
  x: number,
  y: number,
  text: string,
  scale: number,
  color: RGB,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): void {
  const lines = wrapText(text, maxWidth, scale, maxLines);
  lines.forEach((line, i) => drawText(cv, x, y + i * lineHeight, line, scale, color));
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

const PAPER: RGB = [246, 241, 227];
const INK: RGB = [25, 25, 25];
const RED: RGB = [179, 39, 30];
const NAVY: RGB = [20, 33, 61];
const CARD: RGB = [255, 255, 255];
const BODY: RGB = [61, 61, 61];
const RULE: RGB = [200, 192, 172];

// ---------------------------------------------------------------------------
// Pictograms — one flat icon per story, drawn inside a 150x150 square.
// ---------------------------------------------------------------------------

function iconMine(cv: Canvas, x: number, y: number): void {
  cv.rect(x, y, 150, 150, [52, 58, 64]); // slate rock face
  cv.tri(x + 8, y + 142, x + 75, y + 18, x + 142, y + 142, [94, 74, 52]); // mountain
  cv.tri(x + 8, y + 142, x + 55, y + 62, x + 102, y + 142, [74, 57, 40]); // shadow slope
  // Tunnel mouth, lit from inside.
  cv.rect(x + 58, y + 96, 34, 46, [12, 12, 12]);
  cv.disc(x + 75, y + 96, 17, [12, 12, 12]);
  cv.rect(x + 66, y + 108, 18, 34, [255, 196, 66]);
  cv.disc(x + 75, y + 108, 9, [255, 196, 66]);
  // Miner's helmet on the rock: dome, ridge, then a brim wider than the dome.
  cv.disc(x + 116, y + 40, 13, [255, 196, 66]);
  cv.rect(x + 110, y + 24, 12, 8, [255, 196, 66]);
  cv.rect(x + 94, y + 50, 44, 6, [230, 170, 40]);
}

function iconFire(cv: Canvas, x: number, y: number): void {
  cv.rect(x, y, 150, 150, [44, 44, 48]); // tunnel wall
  cv.rect(x + 14, y + 40, 122, 110, [26, 26, 30]); // tunnel mouth
  cv.disc(x + 75, y + 40, 61, [26, 26, 30]);
  // Flame.
  cv.poly(
    [x + 75, y + 22, x + 108, y + 78, x + 96, y + 118, x + 54, y + 118, x + 42, y + 78],
    [232, 84, 24],
  );
  cv.poly(
    [x + 75, y + 58, x + 94, y + 92, x + 88, y + 118, x + 62, y + 118, x + 56, y + 92],
    [255, 196, 66],
  );
  // Smoke.
  cv.disc(x + 52, y + 26, 12, [150, 150, 150]);
  cv.disc(x + 74, y + 14, 14, [170, 170, 170]);
  cv.disc(x + 98, y + 26, 11, [150, 150, 150]);
  // Road dashes.
  cv.rect(x + 70, y + 126, 10, 6, [240, 220, 120]);
  cv.rect(x + 70, y + 138, 10, 6, [240, 220, 120]);
}

function iconFlag(cv: Canvas, x: number, y: number): void {
  // US flag, 13 stripes + canton.
  const stripeH = Math.round(150 / 13);
  for (let i = 0; i < 13; i++) {
    cv.rect(x, y + i * stripeH, 150, stripeH + 1, i % 2 === 0 ? [178, 34, 52] : [255, 255, 255]);
  }
  cv.rect(x, y, 60, stripeH * 7, [28, 48, 96]);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      cv.disc(x + 7 + c * 12, y + 8 + r * 13, 2, [255, 255, 255]);
    }
  }
}

function iconWhiteHouse(cv: Canvas, x: number, y: number): void {
  cv.rect(x, y, 150, 150, [28, 48, 96]); // blue sky
  cv.disc(x + 118, y + 28, 12, [255, 220, 120]); // sun
  // Dome + drum.
  cv.rect(x + 62, y + 52, 26, 16, [245, 245, 240]);
  cv.disc(x + 75, y + 52, 13, [245, 245, 240]);
  cv.rect(x + 73, y + 34, 4, 8, [245, 245, 240]);
  // Pediment + columns.
  cv.tri(x + 34, y + 68, x + 116, y + 68, x + 75, y + 46, [245, 245, 240]);
  cv.rect(x + 34, y + 68, 82, 52, [245, 245, 240]);
  for (const cx of [40, 58, 76, 94]) cv.rect(x + cx, y + 74, 8, 40, [210, 210, 200]);
  cv.rect(x + 28, y + 120, 94, 8, [230, 230, 225]);
  cv.rect(x + 22, y + 128, 106, 6, [200, 200, 190]);
  // Lawn.
  cv.rect(x, y + 134, 150, 16, [46, 125, 60]);
}

function iconJet(cv: Canvas, x: number, y: number): void {
  cv.rect(x, y, 150, 110, [135, 190, 225]); // sky
  cv.disc(x + 30, y + 26, 12, [255, 255, 255]);
  cv.disc(x + 44, y + 20, 14, [255, 255, 255]);
  cv.disc(x + 58, y + 28, 10, [255, 255, 255]);
  // F-16 silhouette, nose to the right, banking down.
  cv.poly(
    [x + 118, y + 62, x + 52, y + 52, x + 28, y + 44, x + 44, y + 62, x + 30, y + 84, x + 58, y + 72],
    [60, 64, 70],
  );
  cv.poly([x + 84, y + 56, x + 66, y + 34, x + 78, y + 58], [60, 64, 70]); // tail fin
  cv.poly([x + 92, y + 64, x + 74, y + 88, x + 88, y + 66], [60, 64, 70]); // wing
  cv.disc(x + 112, y + 61, 3, [200, 220, 235]); // canopy
  // Sea + spray.
  cv.rect(x, y + 110, 150, 40, [24, 90, 140]);
  cv.line(x + 8, y + 122, x + 40, y + 122, 3, [180, 220, 240]);
  cv.line(x + 96, y + 130, x + 142, y + 130, 3, [180, 220, 240]);
  cv.line(x + 52, y + 140, x + 92, y + 140, 3, [180, 220, 240]);
}

function iconRain(cv: Canvas, x: number, y: number): void {
  cv.rect(x, y, 150, 150, [196, 214, 224]); // grey-blue sky
  // Tent.
  cv.tri(x + 30, y + 138, x + 75, y + 82, x + 120, y + 138, [176, 122, 62]);
  cv.tri(x + 62, y + 138, x + 75, y + 106, x + 88, y + 138, [90, 60, 30]);
  cv.line(x + 75, y + 82, x + 75, y + 138, 3, [90, 60, 30]);
  // Cloud.
  cv.disc(x + 48, y + 46, 18, [120, 128, 136]);
  cv.disc(x + 72, y + 34, 22, [140, 148, 156]);
  cv.disc(x + 98, y + 46, 18, [120, 128, 136]);
  cv.rect(x + 34, y + 44, 84, 14, [130, 138, 146]);
  // Rain.
  for (const [rx, ry] of [
    [44, 66],
    [64, 72],
    [84, 66],
    [104, 72],
    [54, 88],
    [94, 88],
  ] as const) {
    cv.line(x + rx, y + ry, x + rx - 4, y + ry + 12, 3, [30, 90, 160]);
  }
  // Puddle.
  cv.rect(x + 22, y + 142, 106, 4, [90, 140, 190]);
}

// ---------------------------------------------------------------------------
// The stories of Sunday 6 December 2026, as reported that morning.
// ---------------------------------------------------------------------------

interface Story {
  kicker: string;
  headline: string;
  body: string;
  icon: (cv: Canvas, x: number, y: number) => void;
  accent: RGB;
}

const STORIES: Story[] = [
  {
    kicker: 'PAKISTAN',
    headline: 'MINE SIEGE ENDS IN PAKISTAN',
    body: '8 hostages dead: 1 Australian, 2 South Africans. All 7 gunmen killed; siege over.',
    icon: iconMine,
    accent: [94, 74, 52],
  },
  {
    kicker: 'CHINA',
    headline: 'CHINA TUNNEL FIRE KILLS 26',
    body: 'Truck fire in a Fujian expressway tunnel kills 26, state media report.',
    icon: iconFire,
    accent: [232, 84, 24],
  },
  {
    kicker: 'UNITED STATES',
    headline: 'FORT HOOD SHOOTER EXECUTED',
    body: 'Nidal Hasan, who killed 13 at Fort Hood in 2009, put to death by firing squad.',
    icon: iconFlag,
    accent: [28, 48, 96],
  },
  {
    kicker: 'UNITED STATES',
    headline: 'WALTZ NAMED PRESS SECRETARY',
    body: "Trump picks UN ambassador Mike Waltz as White House press secretary from Jan 1.",
    icon: iconWhiteHouse,
    accent: [28, 48, 96],
  },
  {
    kicker: 'THE GULF',
    headline: 'F-16 DOWN NEAR HORMUZ',
    body: 'US jet crashes; pilot rescued. Iran says it seized a US drone boat in the rescue.',
    icon: iconJet,
    accent: [24, 90, 140],
  },
  {
    kicker: 'GAZA',
    headline: 'RAIN FLOODS GAZA TENT CAMPS',
    body: 'Storms flood camps sheltering 1.4m displaced people; aid groups warn of cold and disease.',
    icon: iconRain,
    accent: [30, 90, 160],
  },
];

const TICKER_1 = 'ALSO TODAY: BRENTFORD 1-1 MAN CITY | HADJAR ON POLE FOR ABU DHABI GP';
const TICKER_2 = 'AUSTRALIA HEATWAVE TOPS 40C | EURO 2028 DRAW IN BELFAST | BITCOIN BELOW $41K';

// ---------------------------------------------------------------------------
// Layout: newspaper front page, 1024 x 1024.
// ---------------------------------------------------------------------------

function drawPage(cv: Canvas): void {
  cv.rect(0, 0, 1024, 1024, PAPER);

  // Masthead.
  const title = 'THE WORLD IN ONE DAY';
  drawText(cv, Math.round((1024 - textWidth(title, 6)) / 2), 26, title, 6, INK);
  cv.rect(24, 82, 976, 4, RED);
  const date = 'SUNDAY 6 DECEMBER 2026';
  drawText(cv, Math.round((1024 - textWidth(date, 7)) / 2), 96, date, 7, RED);
  const sub = 'SIX STORIES FROM AROUND THE WORLD';
  drawText(cv, Math.round((1024 - textWidth(sub, 2)) / 2), 160, sub, 2, BODY);
  cv.rect(24, 182, 976, 2, RULE);

  // Story grid: 2 columns x 3 rows.
  const gridX = 24;
  const gridY = 198;
  const gapX = 16;
  const gapY = 12;
  const panelW = Math.floor((976 - gapX) / 2); // 480
  const panelH = Math.floor((920 - gridY - gapY * 2) / 3); // 232
  STORIES.forEach((s, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const px = gridX + col * (panelW + gapX);
    const py = gridY + row * (panelH + gapY);

    // Card.
    cv.rect(px, py, panelW, panelH, CARD);
    cv.rect(px, py, panelW, 3, s.accent); // accent bar
    // Border.
    cv.rect(px, py, panelW, 2, INK);
    cv.rect(px, py + panelH - 2, panelW, 2, INK);
    cv.rect(px, py, 2, panelH, INK);
    cv.rect(px + panelW - 2, py, 2, panelH, INK);

    // Icon.
    const ix = px + 14;
    const iy = py + 22;
    s.icon(cv, ix, iy);
    cv.rect(ix, iy, 150, 2, INK);
    cv.rect(ix, iy + 148, 150, 2, INK);
    cv.rect(ix, iy, 2, 150, INK);
    cv.rect(ix + 148, iy, 2, 150, INK);

    // Text column.
    const tx = px + 178;
    const tw = panelW - 178 - 14; // 288
    drawText(cv, tx, py + 24, s.kicker, 2, RED);
    drawTextBlock(cv, tx, py + 50, s.headline, 3, INK, tw, 28, 3);
    const headLines = wrapText(s.headline, tw, 3, 3).length;
    drawTextBlock(cv, tx, py + 50 + headLines * 28 + 10, s.body, 2, BODY, tw, 20, 5);
  });

  // Ticker band.
  cv.rect(24, 932, 976, 68, NAVY);
  drawText(cv, Math.round((1024 - textWidth(TICKER_1, 2)) / 2), 944, TICKER_1, 2, [255, 255, 255]);
  drawText(cv, Math.round((1024 - textWidth(TICKER_2, 2)) / 2), 970, TICKER_2, 2, [200, 210, 225]);
}

// ---------------------------------------------------------------------------
// Entry point.
// ---------------------------------------------------------------------------

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
const cv = new Canvas(1024, 1024);
drawPage(cv);
const png = encodePNG(cv);
writeFileSync(join(outDir, 'entry.png'), png);
console.log(`wrote ${join(outDir, 'entry.png')} (${png.length} bytes, 1024x1024)`);
