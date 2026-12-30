/**
 * OUTSIDE-1: one picture in, a small one out, in a process of its own that has
 * no login, no settings and no network code, and that its caller limits in
 * memory and time. What comes out is written anew from the points alone:
 * nothing of the file goes along, only its stored turn is applied to them.
 *
 * Out: one byte (0: made, else why not) and, when made, a JPEG.
 */
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { crc32, inflateSync } from 'node:zlib';
import jpeg from 'jpeg-js';

const LONGEST = 800;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_COPY_BYTES = 512 * 1024;
/** Asked of the numbers a file states, before a point of it is unpacked. */
const MAX_POINTS = 16 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;
const MAX_JPEG_MEGABYTES = 320;
const MAX_SCANS = 64;

const ANSWERS = { made: 0, kind: 1, broken: 2, large: 3 };
class Refused extends Error {
  constructor(why) {
    super(why);
    this.why = why;
  }
}
const refuse = (why) => {
  throw new Refused(why);
};
const limited = (width, height) => {
  if (!width || !height) refuse('broken');
  if (width * height > MAX_POINTS) refuse('large');
};

/** How a camera says the picture is to be turned: 1 to 8, and 1 whenever
 * anything about it is not as it should be. */
function turnOf(tiff) {
  const order = tiff.toString('latin1', 0, 2);
  if (tiff.length < 14 || (order !== 'II' && order !== 'MM')) return 1;
  const little = order === 'II';
  const two = (at) =>
    at + 2 > tiff.length
      ? 0
      : little
        ? tiff.readUInt16LE(at)
        : tiff.readUInt16BE(at);
  const first = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  if (two(2) !== 42 || first + 2 > tiff.length) return 1;
  const entries = Math.min(two(first), 512);
  for (let n = 0; n < entries; n++) {
    const at = first + 2 + n * 12;
    if (two(at) !== 0x0112) continue;
    const turn = two(at + 8);
    return two(at + 2) === 3 && turn >= 1 && turn <= 8 ? turn : 1;
  }
  return 1;
}

/** Adds up the points of each small one, row by row, on white. */
function shrinker(width, height) {
  const scale = Math.min(1, LONGEST / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const sums = new Uint32Array(w * h * 3);
  const counts = new Uint32Array(w * h);
  const column = Uint32Array.from({ length: width }, (_, x) =>
    Math.floor((x * w) / width),
  );
  return {
    /** `rgba`: the points of row `y`, from `from` on. */
    row(y, rgba, from) {
      const start = Math.floor((y * h) / height) * w;
      for (let x = 0; x < width; x++) {
        const at = from + x * 4;
        const to = start + column[x];
        const alpha = rgba[at + 3];
        counts[to]++;
        for (let c = 0; c < 3; c++)
          sums[to * 3 + c] +=
            alpha === 255
              ? rgba[at + c]
              : Math.round((rgba[at + c] * alpha) / 255) + 255 - alpha;
      }
    },
    /** The small picture, turned upright. */
    turned(turn) {
      const across = turn >= 5;
      const [W, H] = across ? [h, w] : [w, h];
      const data = Buffer.alloc(W * H * 4, 255);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          // Where this point stands in the picture as it was stored.
          const [u, v] = across ? [y, x] : [x, y];
          const sx = [2, 3, 7, 8].includes(turn) ? w - 1 - u : u;
          const sy = [3, 4, 6, 7].includes(turn) ? h - 1 - v : v;
          const from = sy * w + sx;
          for (let c = 0; c < 3; c++)
            data[(y * W + x) * 4 + c] = Math.round(
              sums[from * 3 + c] / counts[from],
            );
        }
      return { data, width: W, height: H };
    },
  };
}

function fromJpeg(bytes) {
  let turn;
  let scans = 0;
  let size;
  for (let at = 2; scans === 0;) {
    if (bytes[at++] !== 255) refuse('broken');
    while (bytes[at] === 255) at++;
    const marker = bytes[at++];
    if (marker === undefined || at + 2 > bytes.length) refuse('broken');
    const length = bytes.readUInt16BE(at);
    const part = bytes.subarray(at + 2, at + length);
    if (length < 2 || at + length > bytes.length) refuse('broken');
    if (marker === 0xda) scans = 1;
    else if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      if (size || part.length < 6) refuse('broken');
      // Eight bits, grey or three colours, in one pass or several.
      if (marker > 0xc2 || part[0] !== 8 || ![1, 3].includes(part[5]))
        refuse('kind');
      size = { width: part.readUInt16BE(3), height: part.readUInt16BE(1) };
      limited(size.width, size.height);
    } else if (
      marker === 0xe1 &&
      turn === undefined &&
      part.toString('latin1', 0, 6) === 'Exif\0\0'
    )
      turn = turnOf(part.subarray(6));
    at += length;
  }
  if (!size) refuse('broken');
  // Each pass costs the time of a whole picture.
  for (let at = 0; (at = bytes.indexOf('ffda', at, 'hex')) >= 0; at += 2)
    if (++scans > MAX_SCANS + 1) refuse('large');
  const { data, width, height } = jpeg.decode(bytes, {
    maxResolutionInMP: 17,
    maxMemoryUsageInMB: MAX_JPEG_MEGABYTES,
    tolerantDecoding: false,
    useTArray: true,
    formatAsRGBA: true,
  });
  // The header that was asked is the one that was unpacked.
  if (width !== size.width || height !== size.height) refuse('broken');
  const small = shrinker(width, height);
  for (let y = 0; y < height; y++) small.row(y, data, y * width * 4);
  return small.turned(turn ?? 1);
}

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** Ordinary PNG alone: one picture, its rows in order. */
function fromPng(bytes) {
  let head;
  let palette;
  let clear;
  let turn = 1;
  let ended = false;
  const data = [];
  for (let at = PNG.length; !ended;) {
    if (at + 12 > bytes.length) refuse('broken');
    const length = bytes.readUInt32BE(at);
    const end = at + 8 + length;
    if (end + 4 > bytes.length) refuse('broken');
    const type = bytes.toString('latin1', at + 4, at + 8);
    const part = bytes.subarray(at + 8, end);
    if (crc32(bytes.subarray(at + 4, end)) !== bytes.readUInt32BE(end))
      refuse('broken');
    if (!head !== (type === 'IHDR')) refuse('broken');
    if (type === 'IHDR') {
      if (length !== 13) refuse('broken');
      const [depth, color, packing, filter, order] = part.subarray(8);
      head = {
        width: part.readUInt32BE(0),
        height: part.readUInt32BE(4),
        depth,
        color,
      };
      limited(head.width, head.height);
      const channels = CHANNELS[color];
      const depths =
        color === 0 ? [1, 2, 4, 8, 16] : color === 3 ? [1, 2, 4, 8] : [8, 16];
      if (!channels || !depths.includes(depth) || packing || filter || order)
        refuse('kind');
      head.step = Math.max(1, (channels * depth) / 8);
      head.row = Math.ceil((head.width * channels * depth) / 8) + 1;
      if (head.row * head.height > MAX_UNPACKED_BYTES) refuse('large');
    } else if (type === 'PLTE') {
      if (palette || data.length || !length || length > 768 || length % 3)
        refuse('broken');
      palette = part;
    } else if (type === 'tRNS') clear = part;
    else if (type === 'eXIf') turn = turnOf(part);
    else if (type === 'IDAT') data.push(part);
    else if (type === 'IEND') ended = true;
    else if (/^(?:[A-Z]|acTL|fcTL|fdAT)/u.test(type)) refuse('kind');
    at = end + 4;
  }
  const { width, height, depth, color, step, row } = head;
  if (!data.length || (color === 3 && !palette)) refuse('broken');
  // What does not fit the size it stated is never unpacked further than that.
  const raw = inflateSync(Buffer.concat(data), {
    maxOutputLength: row * height,
  });
  if (raw.length !== row * height) refuse('broken');

  const small = shrinker(width, height);
  const rgba = new Uint8Array(width * 4);
  const most = 2 ** depth - 1;
  const wide = depth === 16;
  const clearAt = (c) =>
    clear && clear.length >= c * 2 + 2 ? clear.readUInt16BE(c * 2) : -1;
  const clears = color === 0 || color === 2 ? [0, 1, 2].map(clearAt) : [];
  for (let y = 0; y < height; y++) {
    const at = y * row + 1;
    const filter = raw[at - 1];
    if (filter > 4) refuse('broken');
    if (filter)
      for (let i = 0; i < row - 1; i++) {
        const left = i >= step ? raw[at + i - step] : 0;
        const up = y ? raw[at + i - row] : 0;
        let add = filter === 1 ? left : filter === 2 ? up : (left + up) >> 1;
        if (filter === 4) {
          const both = i >= step && y ? raw[at + i - row - step] : 0;
          const guess = left + up - both;
          const [a, b, c] = [left, up, both].map((one) =>
            Math.abs(guess - one),
          );
          add = a <= b && a <= c ? left : b <= c ? up : both;
        }
        raw[at + i] += add;
      }
    const sample = (n) => {
      if (wide) return raw.readUInt16BE(at + n * 2);
      if (depth === 8) return raw[at + n];
      const bit = n * depth;
      return (raw[at + (bit >> 3)] >> (8 - depth - (bit & 7))) & most;
    };
    for (let x = 0; x < width; x++) {
      const to = x * 4;
      if (color === 3) {
        const n = sample(x);
        if (n * 3 >= palette.length) refuse('broken');
        rgba.set(palette.subarray(n * 3, n * 3 + 3), to);
        rgba[to + 3] = clear?.[n] ?? 255;
        continue;
      }
      const grey = color === 0 || color === 4;
      const n = x * CHANNELS[color];
      let seen = color === 0 || color === 2;
      for (let c = 0; c < 3; c++) {
        const value = sample(grey ? n : n + c);
        seen &&= value === clears[grey ? 0 : c];
        rgba[to + c] = wide ? value >> 8 : (value * 255) / most;
      }
      const alpha = color >= 4 ? sample(n + CHANNELS[color] - 1) : most;
      rgba[to + 3] = seen ? 0 : wide ? alpha >> 8 : (alpha * 255) / most;
    }
    small.row(y, rgba, 0);
  }
  return small.turned(turn);
}

function smallOf(bytes) {
  if (bytes.length > MAX_FILE_BYTES) refuse('large');
  const points = bytes.subarray(0, 8).equals(PNG)
    ? fromPng(bytes)
    : bytes[0] === 255 && bytes[1] === 216
      ? fromJpeg(bytes)
      : refuse('broken');
  for (const quality of [80, 60, 35, 15]) {
    const made = jpeg.encode(points, quality).data;
    if (made.length <= MAX_COPY_BYTES) return made;
  }
  return refuse('large');
}

const parts = [];
let length = 0;
for await (const part of process.stdin) {
  length += part.length;
  if (length <= MAX_FILE_BYTES) parts.push(part);
}
let answer;
try {
  if (length > MAX_FILE_BYTES) refuse('large');
  answer = Buffer.concat([
    Buffer.from([ANSWERS.made]),
    smallOf(Buffer.concat(parts)),
  ]);
} catch (error) {
  const why =
    error instanceof Refused
      ? error.why
      : // The reader's own limits, or no room for the points.
        /limit exceeded|allocation failed/iu.test(String(error))
        ? 'large'
        : 'broken';
  answer = Buffer.from([ANSWERS[why]]);
}
process.stdout.end(answer);
