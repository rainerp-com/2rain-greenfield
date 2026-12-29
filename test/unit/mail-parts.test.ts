/**
 * MAIL-2: a received email is taken apart. Every message here is made up; the
 * hostile ones do no harm, and what could not be read is said.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAIL_PART_LIMITS,
  plainText,
  readMailParts,
  wordsOfHtml,
} from '../../packages/runtime/src/mail-parts.mjs';

import { takeMailApart } from '../../packages/postgres-provider/src/mail-parts.js';
import { writeMailMessage } from '../../packages/runtime/src/mail-message.js';

const raw = (lines: readonly string[]) =>
  Buffer.from(lines.join('\r\n'), 'latin1');
const HEAD = [
  'From: Ada Vale <ada@clinic.example>',
  'To: office@harbour.example',
  'Subject: Two crates',
  'MIME-Version: 1.0',
];
const message = (body: readonly string[], head: readonly string[] = HEAD) =>
  readMailParts(raw([...head, ...body]));
const attached = (name: string, bytes: Buffer, type = 'application/pdf') => [
  '--x',
  `Content-Type: ${type}`,
  'Content-Transfer-Encoding: base64',
  `Content-Disposition: attachment; filename="${name}"`,
  '',
  bytes.toString('base64'),
];

test('what our own writer writes is read back whole', () => {
  const id = 'ab'.repeat(16);
  const read = readMailParts(
    writeMailMessage({
      messageId: `${id}@harbour.example`,
      from: { address: 'office@harbour.example', name: 'Zoë, “Harbour”' },
      to: 'ada@clinic.example',
      answersTo: null,
      subject:
        'Überfällig: ひまわり fee note with a long subject that needs two words',
      words: 'Hello,\n\n.a dot\n= equals and ひまわり',
      file: {
        name: 'Übersicht 12.pdf',
        contentType: 'application/pdf',
        bytes: Buffer.from('%PDF-made-up'),
      },
      at: new Date('2027-01-05T09:08:07Z'),
    }),
  );
  assert.equal(read.from, 'office@harbour.example');
  assert.equal(read.fromName, 'Zoë, “Harbour”');
  assert.equal(
    read.subject,
    'Überfällig: ひまわり fee note with a long subject that needs two words',
  );
  assert.equal(read.text, 'Hello,\n\n.a dot\n= equals and ひまわり');
  assert.deepEqual(
    read.files.map(({ name, type, bytes, why }) => [
      name,
      type,
      Buffer.from(bytes!, 'base64').toString(),
      why,
    ]),
    [['Übersicht 12.pdf', 'application/pdf', '%PDF-made-up', null]],
  );
  assert.deepEqual(
    [read.notes, read.answers, read.check, read.automatic, read.writtenAt],
    [[], [], 'none', false, '2027-01-05T09:08:07.000Z'],
  );
  assert.equal(read.messageId, `<${id}@harbour.example>`);
  assert.match(read.files[0]!.digest, /^[0-9a-f]{64}$/u);
});

test('no subject, no sender, several senders: said, never guessed', () => {
  const bare = message(['', 'Hello'], ['To: office@harbour.example']);
  assert.deepEqual(
    [bare.from, bare.subject, bare.text, bare.notes],
    [null, null, 'Hello', []],
  );
  for (const from of [
    ['From: a@one.example, b@two.example'],
    ['From: a@one.example', 'From: b@two.example'],
    ['From: "boss@harbour.example" <not an address>'],
    ['From: Boss <a@one.example> <b@two.example>'],
  ]) {
    const read = message(['', 'x'], from);
    assert.deepEqual([read.from, read.notes], [null, ['severalSenders']]);
  }
  // A name that looks like an address stays a name.
  const posing = message(
    ['', 'x'],
    ['From: "boss@harbour.example" <a@one.example>'],
  );
  assert.deepEqual(
    [posing.from, posing.fromName],
    ['a@one.example', 'boss@harbour.example'],
  );
});

test('a broken character set is read as far as it goes, and it says so', () => {
  const read = message([
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Gr\xfc\xdfe and more',
  ]);
  assert.match(read.text, /^Gr.*e and more$/u);
  assert.match(read.text, /\ufffd/u);
  assert.deepEqual(read.notes, ['unclear']);
  const unknown = message([
    'Content-Type: text/plain; charset=no-such-set',
    '',
    'still words',
  ]);
  assert.deepEqual([unknown.text, unknown.notes], ['still words', ['unclear']]);
  const old = message([
    'Content-Type: text/plain; charset=iso-8859-1',
    '',
    'Gr\xfc\xdfe',
  ]);
  assert.deepEqual([old.text, old.notes], ['Grüße', []]);
});

test('HTML gives its words alone, and nothing of it is a tag or a link', () => {
  const words = wordsOfHtml(
    '<html><head><title>no</title><style>p{color:red}</style></head><body onload="steal()">' +
      '<script>alert("<b>no</b>")</script><p>Dear&nbsp;office,</p><!-- hidden --><div>two &lt;b&gt; crates &#8364;5</div>' +
      '<img src="https://track.example/x.png" alt="no"><a href="https://bad.example">here</a> 3 < 4</body></html>',
  );
  assert.equal(words, 'Dear office,\n\ntwo <b> crates €5\nhere 3 < 4');
  const both = message([
    'Content-Type: multipart/alternative; boundary=x',
    '',
    '--x',
    'Content-Type: text/html',
    '',
    '<p>as html</p>',
    '--x',
    'Content-Type: text/plain',
    '',
    'as words',
    '--x--',
  ]);
  assert.equal(both.text, 'as words');
  const only = message(['Content-Type: text/html', '', '<b>only</b> html']);
  assert.equal(only.text, 'only html');
});

test('signs that hide or turn text are taken out', () => {
  assert.equal(
    plainText('in\u202evoice\u200b \u0000\u0007\u{e0041}paid\u2066\r\nnext'),
    'invoice paid\nnext',
  );
  const read = message(
    ['', 'x'],
    [
      'From: a@one.example',
      'Subject: =?utf-8?B?' +
        Buffer.from('one\r\nBcc: all\u202e two').toString('base64') +
        '?=',
    ],
  );
  assert.equal(read.subject, 'one Bcc: all two');
});

test('twenty files: ten are kept, the rest are named with the reason', () => {
  const read = message([
    'Content-Type: multipart/mixed; boundary="x"',
    '',
    '--x',
    '',
    'Twenty files',
    ...Array.from({ length: 20 }, (_, n) =>
      attached(`file ${String(n)}.pdf`, Buffer.from(`%PDF-${String(n)}`)),
    ).flat(),
    '--x--',
  ]);
  assert.equal(read.text, 'Twenty files');
  assert.equal(read.files.length, 20);
  assert.deepEqual(
    [...new Set(read.files.slice(0, 10).map((one) => one.why))],
    [null],
  );
  assert.deepEqual(
    read.files.slice(10).map((one) => [one.why, one.bytes]),
    Array.from({ length: 10 }, () => ['tooMany', null]),
  );
  const many = message([
    'Content-Type: multipart/mixed; boundary="x"',
    '',
    ...Array.from({ length: 60 }, () =>
      attached('f.pdf', Buffer.from('a')),
    ).flat(),
    '--x--',
  ]);
  assert.deepEqual([many.files.length, many.moreFiles], [30, 30]);
});

test('a path in the name of a file is no path, and a logo is no file', () => {
  const read = message([
    'Content-Type: multipart/related; boundary="x"',
    '',
    '--x',
    'Content-Type: text/html',
    '',
    'Hi <img src="cid:logo">',
    '--x',
    'Content-Type: image/png; name="logo.png"',
    'Content-ID: <logo>',
    '',
    'png',
    ...attached('../../etc/in\u0000voice.pdf', Buffer.from('%PDF')),
    '--x--',
  ]);
  assert.deepEqual(
    read.files.map(({ name, why }) => [name, why]),
    [
      ['logo.png', 'inText'],
      ['invoice.pdf', null],
    ],
  );
});

test('parts in parts without end are not followed', () => {
  let body: string[] = ['Content-Type: text/plain', '', 'deep down'];
  for (let level = 0; level < 40; level += 1)
    body = [
      `Content-Type: multipart/mixed; boundary=b${String(level)}`,
      '',
      `--b${String(level)}`,
      ...body,
      `--b${String(level)}--`,
    ];
  const deep = readMailParts(raw([...HEAD, ...body]));
  assert.deepEqual([deep.text, deep.notes], ['', ['deep']]);
  const wide = message([
    'Content-Type: multipart/mixed; boundary=x',
    '',
    ...Array.from({ length: 500 }, () => ['--x', '', 'a']).flat(),
    '--x--',
  ]);
  assert.deepEqual(wide.notes, ['deep']);
});

test('it answers one of ours only by our own ID', () => {
  const [one, two] = ['0a'.repeat(16), '1b'.repeat(16)];
  const read = message(
    ['', 'x'],
    [
      ...HEAD,
      `In-Reply-To: <${two}@harbour.example>`,
      `References: <other@somewhere.example> <${one}@harbour.example>`,
      ` <${two}@harbour.example>`,
    ],
  );
  assert.deepEqual(read.answers, [two, one]);
  const none = message(
    ['', `<${one}@harbour.example>`],
    [...HEAD.slice(0, 2), `Subject: Re: <${one}@harbour.example>`],
  );
  assert.deepEqual(none.answers, []);
});

test('only the topmost check line counts, and it says whose it is', () => {
  const check = (...fields: string[]) => {
    const read = message(
      ['', 'x'],
      [
        ...fields.map((value) => `Authentication-Results: ${value}`),
        'From: a@one.example',
      ],
    );
    return [read.check, read.checkBy];
  };
  const own = 'mx.own.example';
  assert.deepEqual(check(`${own}; dmarc=fail header.from=x`), ['failed', own]);
  assert.deepEqual(
    check('spf=fail (sender IP is 1.2.3.4) smtp.mailfrom=x; dkim=none'),
    ['failed', null],
  );
  assert.deepEqual(check(`${own}; spf=softfail; dkim=pass`), ['passed', own]);
  assert.deepEqual(check(`${own}; spf=neutral; dkim=none`), ['none', own]);
  // The sender's own line below the true one does not undo it, nor a comment.
  assert.deepEqual(check(`${own}; dmarc=fail`, `${own}; dmarc=pass`), [
    'failed',
    own,
  ]);
  assert.deepEqual(check(`${own}; dmarc=fail (dmarc=pass)`), ['failed', own]);
  assert.deepEqual(check(), ['none', null]);
});

test('mail a machine wrote, or that came back, is marked', () => {
  const automatic = (head: string) =>
    message(['', 'x'], [head, 'From: a@one.example']).automatic;
  assert.equal(automatic('Auto-Submitted: auto-replied'), true);
  assert.equal(automatic('Return-Path: < >'), true);
  assert.equal(automatic('Auto-Submitted: no'), false);
  assert.equal(automatic('Return-Path: <a@one.example>'), false);
  const dated = (date: string) =>
    message(['', 'x'], [`Date: ${date}`]).writtenAt;
  assert.equal(
    dated('Tue, 5 Jan 2027 09:08:07 +0100 (CET)'),
    '2027-01-05T08:08:07.000Z',
  );
  assert.equal(dated('yesterday'), null);
});

test('a long text is cut, and it says so', () => {
  const read = message(['', 'word '.repeat(40_000)]);
  assert.equal(read.text.length, MAIL_PART_LIMITS.textLength);
  assert.deepEqual(read.notes, ['textCut']);
});

test('it is taken apart in a process of its own that can die alone', async () => {
  const one = await takeMailApart(raw([...HEAD, '', 'Hello']));
  assert.deepEqual([one?.from, one?.text], ['ada@clinic.example', 'Hello']);
  const head = await takeMailApart(raw(HEAD), { headOnly: true });
  assert.deepEqual([head?.subject, head?.notes], ['Two crates', ['headOnly']]);
  // Out of time, and larger than may be: no answer, and no error here.
  assert.equal(
    await takeMailApart(raw([...HEAD, '', 'Hello']), { milliseconds: 1 }),
    null,
  );
  assert.equal(
    await takeMailApart(raw([...HEAD, '', 'Hello']), {
      limits: { ...MAIL_PART_LIMITS, messageBytes: 10 },
    }),
    null,
  );
});

test('the largest message and the worst shapes stay inside the time', async () => {
  const size = 24 * 1024 * 1024;
  const shapes: Readonly<Record<string, Buffer>> = {
    files: raw([
      ...HEAD,
      'Content-Type: multipart/mixed; boundary="x"',
      '',
      ...attached('a.pdf', Buffer.alloc(9 * 1024 * 1024, 7)),
      ...attached('b.pdf', Buffer.alloc(8 * 1024 * 1024, 7)),
      '--x--',
    ]),
    quotes: raw([
      ...HEAD,
      'Content-Type: text/html',
      '',
      '<a "'.repeat(size / 4),
    ]),
    marks: raw([
      ...HEAD,
      'Content-Type: multipart/mixed; boundary="x"',
      '',
      '--x '.repeat(size / 4),
    ]),
    words: raw([
      ...HEAD.slice(0, 2),
      `Subject: ${'=?utf-8?Q?a?= '.repeat(size / 14)}`,
    ]),
  };
  for (const [name, bytes] of Object.entries(shapes)) {
    const read = await takeMailApart(bytes);
    assert.ok(read, `${name} was read`);
  }
});
