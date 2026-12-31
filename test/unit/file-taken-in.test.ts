/**
 * FILE-ROOM-1: what of a file goes into the store, for every way in, and which
 * requests may take long. Every picture is made here.
 */
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { onlyFilesTakeLong } from '../../apps/api/src/slow-files.js';
import {
  fileTakenIn,
  mostOnTheWay,
} from '../../packages/postgres-provider/src/file-taken-in.js';
import { looked, photo, png, SECRETS } from '../helpers/made-pictures.js';

const MiB = 1024 * 1024;
/** One empty page. */
const smallPdf = (): Buffer => {
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Count 1/Kids[3 0 R]>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 60 40]>>',
  ];
  let said = '%PDF-1.4\n';
  const at = objects.map((object, n) => {
    const from = said.length;
    said += `${String(n + 1)} 0 obj\n${object}\nendobj\n`;
    return `${String(from).padStart(10, '0')} 00000 n \n`;
  });
  return Buffer.from(
    `${said}xref\n0 4\n0000000000 65535 f \n${at.join('')}trailer\n<</Size 4/Root 1 0 R>>\nstartxref\n${String(said.length)}\n%%EOF\n`,
  );
};
const ANY = { most: 100 * MiB, takes: null };
const drawing = (parts: Parameters<typeof png>[0]['parts'] = []) =>
  png({
    width: 60,
    height: 40,
    rows: Buffer.concat(
      Array.from({ length: 40 }, (_, y) =>
        Buffer.concat([Buffer.of(0), Buffer.alloc(180, y * 6)]),
      ),
    ),
    parts,
  });
const take = (
  bytes: Buffer,
  declared: string,
  fileName: string,
  place: Parameters<typeof fileTakenIn>[1] = ANY,
) => fileTakenIn({ bytes, declared, fileName }, place);

test('a photo with a place in it is stored without it: large, small, turned, and with something behind its end', async () => {
  for (const [what, bytes, size] of [
    ['large', photo(2600, 1300), [2000, 1000]],
    ['small', photo(400, 200), [400, 200]],
    ['small and turned', photo(400, 200, { turn: 6 }), [200, 400]],
    [
      'with something behind its end',
      Buffer.concat([photo(400, 200), Buffer.from(SECRETS.preview)]),
      [400, 200],
    ],
  ] as const) {
    const made = await take(bytes, 'image/jpeg', 'a.jpg');
    const seen = looked(made.bytes);
    assert.deepEqual([seen.width, seen.height], size, what);
    assert.equal(made.contentType, 'image/jpeg');
    for (const [name, secret] of Object.entries(SECRETS))
      if (name !== 'profile')
        assert.ok(!made.bytes.includes(secret), `${what}: ${name} was stored`);
    // The same file gives the same bytes, and what is stored changes no more.
    assert.deepEqual(
      (await take(bytes, 'image/jpeg', 'a.jpg')).bytes,
      made.bytes,
    );
    assert.deepEqual(
      (await take(made.bytes, 'image/jpeg', 'a.jpg')).bytes,
      made.bytes,
      `${what}: a second time made it worse`,
    );
  }
});

test('a drawing stays a PNG, point for point, without its notes', async () => {
  const plain = drawing();
  assert.deepEqual((await take(plain, 'image/png', 'a.png')).bytes, plain);
  const noted = drawing([
    ['tEXt', Buffer.from(`Comment\0${SECRETS.comment}`)],
    ['iTXt', Buffer.from(`XML:com.adobe.xmp\0\0\0\0\0${SECRETS.place}`)],
  ]);
  const made = await take(noted, 'image/png', 'a.png');
  assert.deepEqual(made.bytes, plain);
  assert.equal(made.fileName, 'a.png');
});

test('the size and the kinds of a place are asked of what is stored', async () => {
  const large = photo(2600, 1300);
  const place = { most: Math.floor(large.length * 0.9), takes: ['image/jpeg'] };
  assert.ok(large.length > place.most);
  const made = await take(large, 'image/jpeg', 'a.jpg', place);
  assert.ok(made.bytes.length <= place.most);
  assert.equal(mostOnTheWay(place.most, place.takes), 40 * MiB);
  assert.equal(mostOnTheWay(place.most, ['application/pdf']), place.most);
  await assert.rejects(
    take(large, 'image/jpeg', 'a.jpg', { most: 1000, takes: null }),
    { status: 413 },
  );
  await assert.rejects(
    take(photo(100, 50), 'image/jpeg', 'a.jpg', {
      most: MiB,
      takes: ['image/png'],
    }),
    { status: 415 },
  );
  // Sent as something it is not.
  await assert.rejects(take(photo(100, 50), 'image/png', 'a.png'), {
    status: 415,
  });
  await assert.rejects(
    take(Buffer.from([255, 216, 1, 2]), 'image/jpeg', 'a.jpg'),
    {
      status: 415,
    },
  );
});

test('text, CSV and what is none of the kinds: told by the bytes, with a sentence that says what to do', async () => {
  const text = Buffer.from('Pump 7; checked\r\nHose; torn\r\n');
  for (const [declared, fileName, type] of [
    ['text/plain', 'a.txt', 'text/plain'],
    ['text/csv', 'a.csv', 'text/csv'],
    // As Windows with Excel names it.
    ['application/vnd.ms-excel', 'a.csv', 'text/csv'],
  ] as const) {
    const made = await take(text, declared, fileName);
    assert.equal(made.contentType, type, declared);
    assert.deepEqual(made.bytes, text);
  }
  await assert.rejects(take(text, 'application/pdf', 'a.pdf'), { status: 415 });
  await assert.rejects(
    take(Buffer.from('d0cf11e0a1b11ae1', 'hex'), 'application/msword', 'a.doc'),
    { status: 415, message: /Save it as \.docx or \.xlsx/u },
  );
  await assert.rejects(
    take(Buffer.from('<html><script>1</script></html>'), 'text/plain', 'a.txt'),
    { status: 415 },
  );
  await assert.rejects(
    take(text, 'text/csv', 'a.csv', { most: MiB, takes: ['application/pdf'] }),
    { status: 415 },
  );
});

test('a name that says something else than the bytes is refused, whatever the kind, for the name chooses the program', async () => {
  const text = Buffer.from('MsgBox 1\r\n');
  const pdf = smallPdf();
  for (const [bytes, declared, name] of [
    [text, 'text/plain', 'a.hta'],
    [text, 'application/octet-stream', 'a.url. .'],
    [photo(40, 20), 'image/jpeg', 'front.exe'],
    [drawing(), 'image/png', 'front.js'],
    [pdf, 'application/pdf', 'manual.scr'],
  ] as const)
    await assert.rejects(
      take(bytes, declared, name),
      { status: 415 },
      `${name} kept a name that is not its own`,
    );
  const name = async (bytes: Buffer, declared: string, given: string) =>
    (await take(bytes, declared, given)).fileName;
  assert.equal(await name(pdf, 'application/pdf', 'manual.PDF'), 'manual.PDF');
  assert.equal(await name(text, 'text/plain', 'notes'), 'notes');
  // A phone calls the JPEG it sends by what it was before.
  assert.equal(
    await name(photo(40, 20), 'image/jpeg', 'IMG 1.HEIC'),
    'IMG 1.jpg',
  );
});

test('a file may take long to arrive, and nothing else may', async () => {
  const server = createServer((asked, answer) => {
    asked.resume();
    asked.on('end', () => answer.end('whole'));
  });
  onlyFilesTakeLong(server, 5_000, 300);
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  const { port } = server.address() as AddressInfo;
  const slowly = (path: string) =>
    new Promise<string>((resolve) => {
      const sent = request(
        { port, path, method: 'POST', headers: { 'content-length': '2' } },
        (got) => {
          got.setEncoding('utf8');
          got.on('data', (text: string) => resolve(text));
        },
      );
      sent.on('error', () => resolve('cut off'));
      sent.write('a');
      setTimeout(() => sent.end('b'), 900);
    });
  try {
    assert.deepEqual(
      await Promise.all(
        [
          '/documents?mode=upload&record=1',
          '/documents?record=1&mode=upload',
          '/upload/some-grant',
          '/documents?mode=take-off',
          '/documents?reason=mode=upload',
          '/',
        ].map(slowly),
      ),
      ['whole', 'whole', 'whole', 'cut off', 'cut off', 'cut off'],
    );
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
