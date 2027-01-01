/**
 * FILE-SEARCH-2: the program that reads printed words out of pictures, as a
 * server runs it: in a closed room, on a photo of a type plate and on scans in
 * PDFs of every kind that is read. Then what comes from outside to do harm: it
 * ends its own process, and the next picture is read.
 *
 * On GitHub this file starts itself once more under the AppArmor profile that we
 * ship (`CODE_ROOM_TEST=unit`), for only there may a program make a room.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { deflateSync } from 'node:zlib';

import type * as PdfLib from '../../packages/postgres-provider/node_modules/pdf-lib/cjs/index.js';
import {
  readFilePictures,
  readingLines,
  TAKEN_OUT,
} from '../../packages/postgres-provider/src/file-picture-read.js';
import { RoomWallsMissing } from '../../packages/postgres-provider/src/code-room-walls.js';
import { pictureTurns } from '../../packages/postgres-provider/src/file-picture-work.js';
import {
  openPictureRoom,
  PICTURE_BOUNDS,
  pictureSize,
  type PictureRoom,
} from '../../packages/postgres-provider/src/file-picture-room.js';
import { readFileText } from '../../packages/postgres-provider/src/file-text-read.js';
import { findInPiece } from '../../packages/runtime/src/file-text-find.js';

const { PDFDocument, PDFName } = createRequire(
  resolve('packages/postgres-provider/package.json'),
)('pdf-lib') as typeof PdfLib;

const onGitHub = process.env.GITHUB_ACTIONS === 'true';
const inUnit = process.env.FILE_PICTURES_IN_UNIT === '1';
const byUnit = process.env.CODE_ROOM_TEST === 'unit' && !inUnit;
const missing =
  !existsSync('/usr/bin/tesseract') &&
  !onGitHub &&
  !inUnit &&
  'the program that reads pictures is not on this machine (tesseract-ocr)';

/** Under its unit the service has its limits; elsewhere they are said for it. */
const HELD = {
  account: 1000,
  ...{ memoryBytes: 4 * 1024 ** 3, swapBytes: 0, tasks: 400 },
};
const SERVICE = inUnit ? undefined : HELD;

const fixture = (name: string) =>
  readFileSync(join('test/fixtures/file-pictures', name));
const PLATE = fixture('type-plate.jpg');
const FAX = fixture('page-of-a-manual.tif');
/** The strip of that page, as a scanner lays it into a PDF. */
const STRIP = FAX.subarray(8, 8 + 13_203);
const [WIDE, HIGH] = [1654, 740];

if (byUnit)
  test('under the profile that we ship, as a service on a server', () => {
    const { status, stdout, stderr } = spawnSync(
      'sudo',
      [
        ...['systemd-run', '--quiet', '--pipe', '--wait', '--collect'],
        ...['--expand-environment=no', `--working-directory=${process.cwd()}`],
        `--uid=${String(process.getuid!())}`,
        `--gid=${String(process.getgid!())}`,
        ...[
          'AppArmorProfile=erp-code-room',
          'NoNewPrivileges=yes',
          'MemoryMax=4G',
          'MemorySwapMax=0',
          'TasksMax=400',
          'OOMPolicy=continue',
          'Environment=FILE_PICTURES_IN_UNIT=1',
          `Environment=PATH=${process.env.PATH ?? ''}`,
        ].flatMap((one) => ['-p', one]),
        ...[process.execPath, '--import', 'tsx', '--test'],
        'test/integration/file-pictures.test.ts',
      ],
      { encoding: 'utf8', timeout: 280_000 },
    );
    assert.equal(status, 0, `${stdout}\n${stderr}`);
    assert.match(stdout, /^# pass [1-9]/mu);
    assert.match(stdout, /^# skipped 0$/mu);
  });
else {
  let room: PictureRoom;
  before(async () => {
    if (!missing) room = await openPictureRoom({}, SERVICE);
  });
  after(() => {
    if (!missing) room.close();
  });
  const tried = (name: string, work: () => Promise<void>) =>
    test(name, { skip: missing, timeout: 120_000 }, work);
  const finds = (
    { pieces }: Awaited<ReturnType<typeof readFilePictures>>,
    code: string,
  ) =>
    pieces.flatMap((piece) => {
      const hit = findInPiece(piece, code);
      return hit ? [{ page: hit.place.page, sure: hit.sure }] : [];
    });

  /** A PDF with one picture over each page, exactly as given. */
  const scans = async (
    ...pictures: { settings: Record<string, unknown>; bytes: Buffer }[]
  ) => {
    const doc = await PDFDocument.create();
    for (const { settings, bytes } of pictures) {
      const page = doc.addPage([595, 266]);
      const image = doc.context.register(
        doc.context.stream(bytes, {
          ...{ Type: 'XObject', Subtype: 'Image' },
          ...{ Width: WIDE, Height: HIGH, BitsPerComponent: 1 },
          ...{ ColorSpace: 'DeviceGray', ...settings },
        } as never),
      );
      page.node.set(
        PDFName.of('Resources'),
        doc.context.obj({ XObject: { I: image } }),
      );
      page.node.set(
        PDFName.of('Contents'),
        doc.context.register(
          doc.context.flateStream('q 595 0 0 266 0 0 cm /I Do Q'),
        ),
      );
    }
    return Buffer.from(await doc.save({ useObjectStreams: false }));
  };

  /** The same page as plain points, one bit each: 1 is white. */
  const points = () => {
    const jpeg = createRequire(
      resolve('packages/postgres-provider/package.json'),
    )('jpeg-js') as {
      decode(b: Buffer): { width: number; height: number; data: Buffer };
    };
    const { width, height, data } = jpeg.decode(PLATE);
    const gray = Buffer.alloc(width * height);
    for (let i = 0; i < gray.length; i += 1) gray[i] = data[i * 4]!;
    return { width, height, gray };
  };

  tried(
    'a type plate on a photo is found by its codes, less sure',
    async () => {
      const answer = await readFilePictures(room, PLATE, [1]);
      for (const code of ['HK-2200/B', '48-10736', '18.5'])
        assert.deepEqual(
          finds(answer, code)[0],
          { page: 1, sure: false },
          code,
        );
      assert.deepEqual(
        [answer.looked, answer.read, answer.why],
        [[1], [1], null],
      );
    },
  );

  tried('a scanned manual is found by a code on its page', async () => {
    const fax = { K: -1, Columns: WIDE, Rows: HIGH };
    const { width, height, gray } = points();
    const size = { Width: width, Height: height, BitsPerComponent: 8 };
    const less = Buffer.from(gray);
    const marked = Buffer.alloc((width + 1) * height);
    const turned = Buffer.alloc((width + 1) * height);
    for (let y = 0; y < height; y += 1) {
      marked[y * (width + 1)] = 1;
      turned[y * (width + 1)] = 1;
      for (let x = 0; x < width; x += 1) {
        const step = gray[y * width + x]! - (x ? gray[y * width + x - 1]! : 0);
        less[y * width + x] = step;
        marked[y * (width + 1) + x + 1] = step;
        turned[y * (width + 1) + x + 1] = x ? -step : 255 - step;
      }
    }
    const pdf = await scans(
      {
        settings: { Filter: 'CCITTFaxDecode', DecodeParms: fax },
        bytes: STRIP,
      },
      { settings: { ...size, Filter: 'DCTDecode' }, bytes: PLATE },
      {
        settings: { ...size, Filter: ['FlateDecode', 'DCTDecode'] },
        bytes: deflateSync(PLATE),
      },
      {
        settings: { ...size, Filter: 'FlateDecode' },
        bytes: deflateSync(gray),
      },
      ...(
        [
          [2, less],
          [15, marked],
        ] as const
      ).map(([Predictor, bytes]) => ({
        settings: {
          ...{ ...size, Filter: 'FlateDecode' },
          DecodeParms: { Predictor, Columns: width, Colors: 1 },
        },
        bytes: deflateSync(bytes),
      })),
      {
        settings: {
          ...{ ...size, Filter: 'FlateDecode' },
          Decode: [1, 0],
        },
        bytes: deflateSync(gray.map((value) => 255 - value)),
      },
      {
        settings: {
          ...{ ...size, Filter: 'FlateDecode', Decode: [1, 0] },
          DecodeParms: { Predictor: 15, Columns: width, Colors: 1 },
        },
        bytes: deflateSync(turned),
      },
      {
        settings: { ...size, Filter: 'FlateDecode' },
        // Its last bytes are missing.
        bytes: deflateSync(gray).subarray(0, -2_000),
      },
      {
        settings: { Filter: 'JBIG2Decode' },
        bytes: Buffer.from('no words for this one'),
      },
    );
    const words = await readFileText(pdf, 'scan.pdf');
    assert.ok(words.kind === 'read');
    const pages = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    assert.deepEqual(words.text.gaps.unseenPages, pages);
    const answer = await readFilePictures(room, pdf, pages);
    assert.deepEqual(finds(answer, 'E47'), [{ page: 1, sure: false }]);
    assert.deepEqual(finds(answer, 'QV-1204'), [{ page: 1, sure: false }]);
    assert.deepEqual(
      finds(answer, '48-10736').map(({ page }) => page),
      [2, 3, 4, 5, 6, 7, 8, 9],
    );
    assert.deepEqual(answer.looked, pages);
    assert.deepEqual(
      [answer.read, answer.why],
      [pages.slice(0, 9), 'unsupported'],
    );
  });

  tried(
    'a long scan is read in turns, so that nothing waits behind it',
    async () => {
      const pdf = await scans(
        ...Array.from({ length: 12 }, () => ({
          settings: { Filter: 'DCTDecode', BitsPerComponent: 8 },
          bytes: Buffer.from('no picture'),
        })),
      );
      const left = Array.from({ length: 12 }, (_, i) => i + 1);
      let asked = 0;
      const slow = {
        read: () => {
          asked += 1;
          return Promise.resolve({ table: '' });
        },
      };
      const first = await readFilePictures(slow, pdf, left);
      assert.deepEqual(first.looked, left.slice(0, 10));
      // A clock that jumps a minute at each look: one page, and the turn is over.
      let clock = 0;
      const late = await readFilePictures(slow, pdf, left, undefined, () => {
        clock += 60_000;
        return clock;
      });
      assert.deepEqual(late.looked, [1]);
      assert.equal(asked, 11);
    },
  );

  tried(
    'the room has no network, no login, no right, and no file but the program and its languages',
    async () => {
      const own = readlinkSync('/proc/self/ns/net');
      process.env.FILE_PICTURES_SECRET = 'postgresql://nobody';
      const reading = room.read(PLATE, 'page');
      let seen:
        | { net: string; settings: string; rights: string; disk: string[] }
        | undefined;
      const until = performance.now() + 20_000;
      while (!seen && performance.now() < until) {
        for (const pid of readdirSync('/proc').filter((one) =>
          /^\d+$/u.test(one),
        ))
          try {
            const at = `/proc/${pid}`;
            if (readFileSync(`${at}/comm`, 'utf8').trim() !== 'tesseract')
              continue;
            seen = {
              net: readlinkSync(`${at}/ns/net`),
              settings: readFileSync(`${at}/environ`, 'utf8'),
              rights: /^CapEff:\s*(\S+)/mu.exec(
                readFileSync(`${at}/status`, 'utf8'),
              )![1]!,
              disk: ['', 'words', 'usr/bin'].flatMap((folder) =>
                readdirSync(`${at}/root/${folder}`).map((one) =>
                  join('/', folder, one),
                ),
              ),
            };
          } catch {
            // It ended meanwhile, or is another's.
          }
        await new Promise((settle) => setTimeout(settle, 5));
      }
      delete process.env.FILE_PICTURES_SECRET;
      assert.ok('table' in (await reading));
      assert.ok(seen, 'the program was not seen while it read');
      assert.notEqual(seen.net, own, 'the room has the network of the server');
      assert.doesNotMatch(seen.settings, /SECRET|DATABASE|HOME=/u);
      assert.match(seen.rights, /^0+$/u, 'the room has a right');
      assert.deepEqual(
        seen.disk
          .filter((one) => !/^\/(?:lib|lib64|usr|words)$/u.test(one))
          .sort(),
        [
          ...['/old', '/proc', '/usr/bin/setpriv', '/usr/bin/tesseract'],
          ...['/usr/bin/umount', '/words/configs'],
          ...readdirSync('/usr/share/tesseract-ocr/5/tessdata')
            .filter((one) => one.endsWith('.traineddata'))
            .map((one) => `/words/${one}`),
        ].sort(),
      );
    },
  );

  tried(
    'what is broken or hostile ends its own process and nothing more',
    async () => {
      const claims = (width: number, height: number) => {
        const file = Buffer.from(PLATE);
        const at = file.indexOf(Buffer.from('ffc0', 'hex'));
        file.writeUInt16BE(height, at + 5);
        file.writeUInt16BE(width, at + 7);
        return file;
      };
      const none = async (what: string, bytes: Buffer) => {
        const answer = await readFilePictures(room, bytes, [1]);
        assert.deepEqual([answer.looked, answer.read], [[1], []], what);
        return answer.why;
      };
      // The program would take a text for a list of files, and read those.
      assert.equal(
        await none(
          'a list of files',
          Buffer.from('/etc/passwd\n/words/eng.traineddata\n'),
        ),
        'unsupported',
      );
      assert.equal(
        await none('too many points', claims(29_000, 29_000)),
        'tooLarge',
      );
      assert.equal(
        await none('too long a side', claims(65_000, 20)),
        'tooLarge',
      );
      // Its head stands, and behind it is nothing, or noise.
      const start = PLATE.indexOf(Buffer.from('ffda', 'hex'));
      await none('no points', PLATE.subarray(0, start));
      await none('a head alone', PLATE.subarray(0, 30));
      const noise = Buffer.from(FAX);
      for (let i = 300; i < noise.length - 300; i += 1)
        noise[i] = (i * 7919) % 251;
      const strip = await scans({
        settings: {
          Filter: 'CCITTFaxDecode',
          DecodeParms: { K: -1, Columns: WIDE },
        },
        bytes: noise,
      });
      await none('a fax of noise', strip);
      // Few bytes that unpack to very many.
      const bomb = await scans({
        settings: {
          Width: 20_000,
          Height: 2_000,
          BitsPerComponent: 8,
          Filter: 'FlateDecode',
        },
        bytes: deflateSync(Buffer.alloc(200 * 1024 * 1024)),
      });
      await none('a picture that unpacks without end', bomb);
      const answer = await readFilePictures(room, PLATE, [1]);
      assert.equal(
        finds(answer, '48-10736').length,
        1,
        'the next picture is not read',
      );
    },
  );

  tried(
    'one that takes too much time or memory is ended, and is told from a missing room',
    async () => {
      // Sixteen plates on one picture: more than a second of work.
      const { width, height, gray } = points();
      const rows = Array.from({ length: height * 4 }, (_, y) => {
        const from = (y % height) * width;
        return gray.subarray(from, from + width);
      });
      const wide = await scans({
        settings: {
          ...{ Width: width * 4, Height: height * 4, BitsPerComponent: 8 },
          Filter: 'FlateDecode',
        },
        bytes: deflateSync(
          Buffer.concat(rows.flatMap((row) => [row, row, row, row])),
          { level: 1 },
        ),
      });
      const whole = await readFilePictures(room, wide, [1]);
      assert.ok(finds(whole, '48-10736').length > 0, 'with room it is read');
      for (const limits of [
        { cpuSeconds: 1 },
        { dataBytes: 60 * 1024 * 1024 },
        { residentBytes: 40 * 1024 * 1024 },
      ]) {
        const small = await openPictureRoom(limits, SERVICE);
        try {
          const answer = await readFilePictures(small, wide, [1]);
          assert.deepEqual(answer.read, []);
          assert.match(String(answer.why), /^(?:tooLarge|damaged)$/u);
        } finally {
          small.close();
        }
        await assert.rejects(
          small.read(PLATE, 'page'),
          /cannot be made here/u,
          'a room that is gone is held against the picture',
        );
      }
    },
  );

  tried(
    'a program that was taken over, clears its own end and forks, is gone with all its processes; the next picture is read',
    async () => {
      const mark = `left-behind-${randomUUID()}`;
      /** `itself`: the program alone, not what is still building its room. */
      const alive = (itself = false) =>
        readdirSync('/proc').filter((pid) => {
          try {
            const command = /^\d+$/u.test(pid)
              ? readFileSync(`/proc/${pid}/cmdline`, 'utf8')
              : '';
            return (
              command.includes(mark) &&
              (!itself || command.startsWith('/usr/bin/perl'))
            );
          } catch {
            return false;
          }
        });
      // 157, 1, 0: the signal that comes when `unshare` ends is switched off.
      const clears = 'syscall(157, 1, 0, 0, 0, 0);';
      const stays = `${clears} if (!fork) { ${clears} while (1) { sleep 1 } }`;
      const waits = `${stays} while (1) { sleep 1 }`;
      for (const [how, limits, script] of [
        ['its time', { clock: 3 }, waits],
        [
          'its memory',
          { residentBytes: 100 * 1024 * 1024 },
          `${stays} my $n = 300_000_000; my $x = 'a' x $n; while (1) { sleep 1 }`,
        ],
        [
          'its output',
          {},
          `${stays} $| = 1; while (1) { print 'a' x 100_000 }`,
        ],
        ['a stop', {}, waits],
      ] as const) {
        const hostile = await openPictureRoom(limits, SERVICE, {
          program: '/usr/bin/perl',
          name: mark,
          script,
        });
        const ends = new AbortController();
        const start = performance.now();
        try {
          const reading = hostile.read(PLATE, 'page', ends.signal);
          const settled = reading.catch((error: unknown) => error);
          // Both are there before anything ends them; output comes too fast to see.
          let most = 0;
          while (most < 2 && performance.now() - start < 2_500) {
            most = Math.max(most, alive(true).length);
            await new Promise((settle) => setTimeout(settle, 5));
          }
          if (how !== 'its output')
            assert.ok(most >= 2, `${how}: the program never came to stand`);
          if (how === 'a stop') ends.abort();
          const answer = await settled;
          if (how === 'a stop') assert.ok(answer instanceof Error);
          else assert.ok('why' in (answer as object), how);
          assert.ok(
            performance.now() - start < 9_000,
            `${how}: the turn never ends`,
          );
          assert.deepEqual(alive(), [], `after ${how} its processes live on`);
        } finally {
          hostile.close();
        }
      }
      const answer = await readFilePictures(room, PLATE, [1]);
      assert.equal(finds(answer, '48-10736').length, 1);
    },
  );

  test('no room is made for a service that is not held itself, or runs as root', async () => {
    for (const [service, why] of [
      [{ memoryBytes: Infinity }, /no limit on its memory/u],
      [{ swapBytes: Infinity }, /no limit on its swap/u],
      [{ tasks: Infinity }, /no limit on its processes/u],
      [{ account: 0 }, /does not run as root/u],
    ] as const)
      await assert.rejects(
        async () => {
          (await openPictureRoom({}, { ...HELD, ...service })).close();
        },
        (error: Error) =>
          error.name === 'RoomWallsMissing' && why.test(error.message),
        `a room was made although: ${String(why)}`,
      );
  });

  test('a room that is missing or lost is said once, and asked for again later', async () => {
    const asked: string[] = [];
    const photosFirst: unknown[] = [];
    const pool = {
      query: (text: string, values: unknown[] = []) => {
        const name = /file_\w+/u.exec(text)![0];
        asked.push(name);
        if (name === 'file_pictures_take') photosFirst.push(values[0]);
        return Promise.resolve({
          rows:
            name === 'file_pictures_take'
              ? [{ ticket: 'one', byte_length: PLATE.length, pages: [1] }]
              : name === 'file_text_bytes'
                ? [{ bytes: PLATE }]
                : [],
        });
      },
    };
    const said: string[] = [];
    let clock = 0;
    let there = false;
    let holds = true;
    let closed = 0;
    const turns = pictureTurns(
      pool as never,
      (what) => said.push(what),
      undefined,
      () =>
        there
          ? Promise.resolve({
              program: 'a reader',
              read: () =>
                holds
                  ? Promise.resolve({ table: '' })
                  : Promise.reject(new RoomWallsMissing('it is gone')),
              close: () => {
                closed += 1;
              },
            })
          : Promise.reject(new RoomWallsMissing('no program')),
      () => clock,
    );
    assert.equal(await turns.next(), false);
    there = true;
    assert.equal(await turns.next(), false, 'it asks at every look');
    assert.deepEqual(asked, [
      'file_pictures_no_program',
      'file_pictures_no_program',
    ]);
    clock += 5 * 60_000;
    for (let i = 0; i < 5; i += 1) assert.equal(await turns.next(), true);
    // One turn in four begins with the photos, so old scans never hold them all.
    assert.deepEqual(photosFirst, [false, false, false, true, false]);
    holds = false;
    asked.length = 0;
    assert.equal(await turns.next(), false);
    assert.equal(asked.at(-1), 'file_pictures_back');
    assert.equal(closed, 1);
    holds = true;
    clock += 5 * 60_000;
    assert.equal(await turns.next(), true, 'a lost room never comes back');
    turns.close();
    assert.equal(closed, 2);
    assert.deepEqual(said, [
      'not read: no program',
      'read by a reader',
      'not read: it is gone',
      'read by a reader',
    ]);
  });

  test('of what the program says, the unsure words and a reading without sense are left out', () => {
    const table = (...words: [number, number, string][]) =>
      [
        'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
        '4\t1\t1\t1\t1\t0\t0\t0\t9\t9\t-1\t',
        ...words.map(([line, sure, said]) =>
          [5, 1, 1, 1, line, 1, 0, 0, 9, 9, sure, said].join('\t'),
        ),
      ].join('\n');
    assert.deepEqual(
      readingLines(
        table([1, 96, 'Error'], [1, 91, 'E47'], [2, 12, '~|'], [3, 80, 'pump']),
      ),
      ['Error E47', 'pump'],
    );
    assert.deepEqual(
      readingLines(table([1, 60, 'un'], [1, 31, 'dn'], [2, 28, 'q'])),
      [],
    );
    assert.deepEqual(readingLines(''), []);
  });

  test('the longest turn ends before the file is given to another reader', () => {
    assert.ok(2 * TAKEN_OUT.clock + 4 * PICTURE_BOUNDS.clock <= 540);
  });

  test('the sides of a picture are read from its head, and nothing else counts as one', () => {
    assert.deepEqual(pictureSize(PLATE), { width: 1000, height: 750 });
    for (const odd of [
      Buffer.alloc(0),
      Buffer.from('%PDF-1.7 and more than twenty-six letters'),
      // A TIFF of somebody else’s, which may name many pages.
      FAX,
    ])
      assert.equal(pictureSize(odd), null);
  });
}
