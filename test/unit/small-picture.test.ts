/**
 * OUTSIDE-1, the small copy: what goes along of a picture, and what a file that
 * nobody has reason to trust can ask for. Every picture is made here.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  smallPictureOf,
  type SmallPicture,
} from '../../packages/postgres-provider/src/small-picture.js';
import {
  alike,
  BLUE,
  fields,
  GREEN,
  GREY,
  looked,
  photo,
  png,
  RED,
  SECRETS,
} from '../helpers/made-pictures.js';

const copyOf = (made: SmallPicture): Buffer => {
  assert.ok('copy' in made, JSON.stringify(made));
  return made.copy;
};
const CORNERS = [
  [0.25, 0.25],
  [0.75, 0.25],
  [0.25, 0.75],
  [0.75, 0.75],
] as const;
const shows = (
  copy: Buffer,
  size: readonly [number, number],
  colours: readonly Parameters<typeof alike>[0][],
  what?: string,
) => {
  const seen = looked(copy);
  assert.deepEqual([seen.width, seen.height], size, what);
  CORNERS.forEach(([across, down], n) =>
    assert.ok(
      alike(seen.at(across, down), colours[n]!),
      `${what ?? ''} corner ${String(n)}: ${String(seen.at(across, down))}`,
    ),
  );
};
/** The marks of a JPEG before its points. */
const marksOf = (copy: Buffer) => {
  const found: string[] = [];
  for (let at = 2; found.at(-1) !== 'da'; at += 2 + copy.readUInt16BE(at + 2))
    found.push(copy[at + 1]!.toString(16));
  return found;
};

test('the points alone go along: no place, device, time, comment, profile or preview', async () => {
  const original = photo(1200, 900);
  for (const secret of Object.values(SECRETS))
    assert.ok(original.includes(secret), secret);
  const copy = copyOf(await smallPictureOf(original));
  for (const secret of [...Object.values(SECRETS), 'Exif', 'ICC_PROFILE'])
    assert.ok(!copy.includes(secret), `${secret} went along`);
  // The frame of a JPEG, its tables and its points; no part that holds words.
  assert.deepEqual([...new Set(marksOf(copy))].sort(), [
    'c0',
    'c4',
    'da',
    'db',
    'e0',
  ]);
  assert.equal(copy.readUInt16BE(4), 16, 'the first part holds nothing more');
  assert.equal(copy.subarray(-2).toString('hex'), 'ffd9');
  shows(copy, [800, 600], [RED, GREEN, BLUE, GREY]);
  // A small one is not made larger.
  shows(
    copyOf(await smallPictureOf(photo(90, 40))),
    [90, 40],
    [RED, GREEN, BLUE, GREY],
  );
});

test('a turned photo stands upright, by each of the eight turns', async () => {
  const [a, b, c, d] = [RED, GREEN, BLUE, GREY];
  // What stands above left and right, below left and right, once turned.
  const upright = {
    1: [a, b, c, d],
    2: [b, a, d, c],
    3: [d, c, b, a],
    4: [c, d, a, b],
    5: [a, c, b, d],
    6: [c, a, d, b],
    7: [d, b, c, a],
    8: [b, d, a, c],
    // No turn there is.
    9: [a, b, c, d],
  };
  await Promise.all(
    Object.entries(upright).map(async ([turn, colours]) =>
      shows(
        copyOf(await smallPictureOf(photo(1000, 500, { turn: Number(turn) }))),
        Number(turn) >= 5 && Number(turn) <= 8 ? [400, 800] : [800, 400],
        colours,
        `turn ${turn}`,
      ),
    ),
  );
});

/** Rows of points, each without a filter, `channels` bytes for one. */
const rowsOf = (
  width: number,
  height: number,
  bytes: number,
  point: (x: number, y: number) => readonly number[],
) =>
  Buffer.concat(
    Array.from({ length: height }, (_, y) =>
      Buffer.from([
        0,
        ...Array.from({ length: width }, (_, x) => {
          const one = point(x, y);
          assert.equal(one.length, bytes);
          return one;
        }).flat(),
      ]),
    ),
  );
const quarter = (x: number, y: number, w: number, h: number) =>
  (y * 2 >= h ? 2 : 0) + (x * 2 >= w ? 1 : 0);

test('an ordinary PNG of each kind becomes such a copy, and what is clear becomes white', async () => {
  const [w, h] = [40, 20];
  const four = [RED, GREEN, BLUE, GREY] as const;
  const at = (x: number, y: number) => four[quarter(x, y, w, h)]!;
  const white = [255, 255, 255] as const;
  const wide = (value: number) => [value, value];
  const flat = Buffer.concat(four.map((one) => Buffer.from(one)));
  /** One bit for a point: light on the right. */
  const bits = Buffer.concat(
    Array.from({ length: h }, () => Buffer.from([0, 0, 0, 0x0f, 255, 255])),
  );
  const greys = [0, 80, 160, 255].map((v) => [v, v, v] as const);
  // Each row by its own filter, and the same points.
  const plain = rowsOf(w, h, 3, at);
  const filtered = Buffer.from(plain);
  const row = w * 3 + 1;
  for (let y = 0; y < h; y++) {
    const filter = y % 5;
    filtered[y * row] = filter;
    for (let i = 1; i < row; i++) {
      const left = i > 3 ? plain[y * row + i - 3]! : 0;
      const up = y ? plain[(y - 1) * row + i]! : 0;
      const both = y && i > 3 ? plain[(y - 1) * row + i - 3]! : 0;
      const guess = left + up - both;
      const near = [left, up, both].sort(
        (p, q) => Math.abs(guess - p) - Math.abs(guess - q),
      )[0]!;
      filtered[y * row + i] =
        plain[y * row + i]! - [0, left, up, (left + up) >> 1, near][filter]!;
    }
  }
  const cases = {
    colours: [{ rows: plain }, four],
    'each filter': [{ rows: filtered }, four],
    'sixteen bits': [
      { depth: 16, rows: rowsOf(w, h, 6, (x, y) => at(x, y).flatMap(wide)) },
      four,
    ],
    'a list of colours': [
      {
        color: 3,
        parts: [
          ['PLTE', flat],
          ['tRNS', Buffer.from([255, 0])],
        ],
        rows: rowsOf(w, h, 1, (x, y) => [quarter(x, y, w, h)]),
      },
      [RED, white, BLUE, GREY],
    ],
    greys: [
      {
        color: 0,
        rows: rowsOf(w, h, 1, (x, y) => [greys[quarter(x, y, w, h)]![0]]),
      },
      greys,
    ],
    'black and white': [
      { color: 0, depth: 1, rows: bits },
      [[0, 0, 0], white, [0, 0, 0], white],
    ],
    'greys that are clear': [
      {
        color: 4,
        rows: rowsOf(w, h, 2, (x, y) => [0, quarter(x, y, w, h) ? 255 : 0]),
      },
      [white, [0, 0, 0], [0, 0, 0], [0, 0, 0]],
    ],
    'colours that are half clear': [
      {
        color: 6,
        rows: rowsOf(w, h, 4, (x, y) => [
          0,
          0,
          0,
          [0, 128, 255, 255][quarter(x, y, w, h)]!,
        ]),
      },
      [white, [127, 127, 127], [0, 0, 0], [0, 0, 0]],
    ],
    'one colour that is clear': [
      {
        parts: [['tRNS', Buffer.from(RED.flatMap((v) => [0, v]))]],
        rows: plain,
      },
      [white, GREEN, BLUE, GREY],
    ],
  } as const;
  await Promise.all(
    Object.entries(cases).map(async ([what, [one, colours]]) =>
      shows(
        copyOf(await smallPictureOf(png({ width: w, height: h, ...one }))),
        [w, h],
        colours,
        what,
      ),
    ),
  );
});

test('a file that asks for too much is refused before it is unpacked, and one that lies gives no copy', async () => {
  const whole = photo(300, 200);
  const small = { width: 40, height: 20, rows: rowsOf(40, 20, 3, () => GREY) };
  const cases: Record<string, [Buffer, string]> = {
    // Some bytes that unpack to 32 million points.
    'a few bytes, very many points': [
      png({
        width: 8_000,
        height: 4_000,
        depth: 1,
        color: 0,
        rows: Buffer.alloc(4_000 * 1_001),
      }),
      'large',
    ],
    'more unpacked than any picture': [
      png({ ...small, width: 4_000, height: 4_000, color: 6, depth: 16 }),
      'large',
    ],
    // It says it is small, and is not.
    'a small one that unpacks to very much': [
      png({ ...small, rows: Buffer.alloc(200 * 1024 * 1024) }),
      'broken',
    ],
    'a JPEG that states a huge size': [
      ((bytes) => {
        const at = bytes.indexOf('ffc0', 0, 'hex');
        bytes.writeUInt16BE(60_000, at + 5);
        bytes.writeUInt16BE(60_000, at + 7);
        return bytes;
      })(Buffer.from(whole)),
      'large',
    ],
    'a file over its limit': [Buffer.alloc(20 * 1024 * 1024 + 1), 'large'],
    'no picture at all': [Buffer.from('<svg onload="x">'), 'broken'],
    nothing: [Buffer.alloc(0), 'broken'],
    'words behind the first bytes of a JPEG': [
      Buffer.concat([Buffer.from([255, 216, 255]), Buffer.from('not one')]),
      'broken',
    ],
    'half a JPEG': [whole.subarray(0, 700), 'broken'],
    'half a PNG': [png(small).subarray(0, 60), 'broken'],
    'too few rows': [png({ ...small, height: 21 }), 'broken'],
    'a point of no colour': [
      png({
        width: 40,
        height: 20,
        color: 3,
        parts: [['PLTE', Buffer.from(RED)]],
        rows: rowsOf(40, 20, 1, () => [7]),
      }),
      'broken',
    ],
    'a PNG in several passes': [png({ ...small, interlaced: true }), 'kind'],
    'a PNG that moves': [
      png({ ...small, parts: [['acTL', Buffer.alloc(8)]] }),
      'kind',
    ],
    'a part nobody knows and that must be known': [
      png({ ...small, parts: [['ABCD', Buffer.alloc(1)]] }),
      'kind',
    ],
    'a JPEG of four colours': [
      ((bytes) => {
        bytes[bytes.indexOf('ffc0', 0, 'hex') + 9] = 4;
        return bytes;
      })(Buffer.from(whole)),
      'kind',
    ],
  };
  await Promise.all(
    Object.entries(cases).map(async ([what, [bytes, why]]) =>
      assert.deepEqual(await smallPictureOf(bytes), { why }, what),
    ),
  );
});

test('a photo of twelve million points keeps to its limits', async () => {
  const large = photo(4_000, 3_000);
  const began = performance.now();
  const copy = copyOf(await smallPictureOf(large));
  shows(copy, [800, 600], [RED, GREEN, BLUE, GREY]);
  assert.ok(performance.now() - began < 20_000);
});

test('work that is called off gives no verdict on the picture', async () => {
  const off = new AbortController();
  const asked = smallPictureOf(photo(2_000, 2_000), off.signal);
  off.abort(new Error('the worker ends'));
  await assert.rejects(asked, /the worker ends/u);
  await assert.rejects(
    smallPictureOf(Buffer.alloc(1), off.signal),
    /the worker ends/u,
  );
});
