/** Pictures a test makes itself, with whatever a camera or a stranger would
 * write into the file. */
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

interface Points {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}
/** The library of the package that makes the small copies. */
const jpeg = createRequire(resolve('packages/postgres-provider/package.json'))(
  'jpeg-js',
) as {
  encode(points: Points, quality: number): Points;
  decode(bytes: Uint8Array, options: { useTArray: true }): Points;
};

type Colour = readonly [red: number, green: number, blue: number];
export const RED: Colour = [220, 30, 30];
export const GREEN: Colour = [30, 180, 40];
export const BLUE: Colour = [30, 40, 210];
export const GREY: Colour = [120, 120, 120];

/** Four fields of one colour each: above left and right, below left and right. */
export function fields(
  width: number,
  height: number,
  colours: readonly Colour[] = [RED, GREEN, BLUE, GREY],
): Buffer {
  const data = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      data.set(
        colours[(y * 2 >= height ? 2 : 0) + (x * 2 >= width ? 1 : 0)]!,
        (y * width + x) * 4,
      );
  return data;
}

const segment = (marker: number, body: Buffer) => {
  const head = Buffer.from([255, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
};

/** What a made-up phone writes beside the points, each easy to find again. */
export const SECRETS = {
  device: 'MadeUp Phone 7',
  taken: '2031:02:03 04:05:06',
  place: 'N 12 34 56 W 65 43 21',
  comment: 'taken behind the workshop',
  profile: 'made-up colour profile',
  preview: 'embedded-preview-bytes',
} as const;

/** A note of a camera, in the layout of TIFF: device, time, turn and place. */
function cameraNote(turn: number): Buffer {
  const texts = [
    [0x0110, SECRETS.device],
    [0x0132, SECRETS.taken],
    [0x013b, SECRETS.place],
  ] as const;
  const entries = [...texts.map(([tag]) => tag), 0x0112].sort((a, b) => a - b);
  let after = 8 + 2 + entries.length * 12 + 4;
  const head = Buffer.alloc(after);
  head.write('MM', 0, 'latin1');
  head.writeUInt16BE(42, 2);
  head.writeUInt32BE(8, 4);
  head.writeUInt16BE(entries.length, 8);
  const tail: Buffer[] = [];
  entries.forEach((tag, n) => {
    const at = 10 + n * 12;
    const text = texts.find(([one]) => one === tag)?.[1];
    head.writeUInt16BE(tag, at);
    head.writeUInt16BE(text ? 2 : 3, at + 2);
    head.writeUInt32BE(text ? text.length + 1 : 1, at + 4);
    if (!text) return head.writeUInt16BE(turn, at + 8);
    head.writeUInt32BE(after, at + 8);
    tail.push(Buffer.from(`${text}\0`, 'latin1'));
    after += text.length + 1;
  });
  return Buffer.concat([
    Buffer.from('Exif\0\0', 'latin1'),
    head,
    ...tail,
    Buffer.from(SECRETS.preview),
  ]);
}

/** A JPEG as a phone writes it, with everything it says about itself. */
export function photo(
  width: number,
  height: number,
  { turn = 1, points = fields(width, height) } = {},
): Buffer {
  const plain = Buffer.from(
    jpeg.encode({ data: points, width, height }, 90).data,
  );
  return Buffer.concat([
    plain.subarray(0, 2),
    segment(0xe1, cameraNote(turn)),
    segment(0xe2, Buffer.from(`ICC_PROFILE\0\x01\x01${SECRETS.profile}`)),
    segment(0xfe, Buffer.from(SECRETS.comment)),
    plain.subarray(2),
  ]);
}

const chunk = (type: string, body: Buffer) => {
  const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const [head, foot] = [Buffer.alloc(4), Buffer.alloc(4)];
  head.writeUInt32BE(body.length);
  foot.writeUInt32BE(crc32(named));
  return Buffer.concat([head, named, foot]);
};

export interface Png {
  readonly width: number;
  readonly height: number;
  readonly depth?: number;
  readonly color?: number;
  readonly interlaced?: boolean;
  /** Each row with its filter before it. */
  readonly rows: Buffer;
  /** Other parts, before the points. */
  readonly parts?: readonly (readonly [type: string, body: Buffer])[];
}
export function png(one: Png): Buffer {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(one.width, 0);
  head.writeUInt32BE(one.height, 4);
  head.set([one.depth ?? 8, one.color ?? 2, 0, 0, one.interlaced ? 1 : 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    ...(one.parts ?? []).map(([type, body]) => chunk(type, body)),
    chunk('IDAT', deflateSync(one.rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The points of a small copy; a colour of it, by where it stands in parts of
 * the whole. */
export function looked(copy: Buffer) {
  const { width, height, data } = jpeg.decode(copy, { useTArray: true });
  return {
    width,
    height,
    at: (across: number, down: number): Colour => {
      const from =
        (Math.floor(down * height) * width + Math.floor(across * width)) * 4;
      return [data[from]!, data[from + 1]!, data[from + 2]!];
    },
  };
}
/** Whether two colours look alike: a JPEG keeps none exactly. */
export const alike = (one: Colour, other: Colour) =>
  one.every((value, n) => Math.abs(value - other[n]!) <= 12);
