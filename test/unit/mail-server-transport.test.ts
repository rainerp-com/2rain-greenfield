/**
 * MAIL-1: what became of a message at an ordinary mail server, said surely, and
 * the guarded way to a host that a person typed. The server is ours, inside the
 * test; no name is looked up and nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import {
  guardedConnection,
  isTypedHost,
  publicAddress,
} from '../../packages/postgres-provider/src/guarded-connection.js';
import {
  deliverToMailServer,
  MAIL_ATTEMPT_MS,
  MAIL_CLOCKS,
  type MailClocks,
  type MailServerDelivery,
} from '../../packages/postgres-provider/src/mail-server-transport.js';
import { writeMailMessage } from '../../packages/runtime/src/mail-message.js';
import {
  MAIL_HOST,
  openStandInMailServer,
  type MailStep,
  type MailTurn,
  type StandInMailServer,
} from '../helpers/stand-in-mail-server.js';

const FROM = 'office@harbour.example';
const TO = 'accounts@clinic.example';
const message = (over: Partial<Parameters<typeof writeMailMessage>[0]> = {}) =>
  writeMailMessage({
    messageId: `${'0a'.repeat(16)}@harbour.example`,
    from: { address: FROM, name: 'Harbour office' },
    to: TO,
    answersTo: null,
    subject: 'Fee note 12',
    words: 'Hello,\n\n.a line that begins with a dot\n.\nGoodbye',
    file: {
      name: 'Fee note 12.pdf',
      contentType: 'application/pdf',
      bytes: Buffer.from('%PDF-made-up'.repeat(20_000)),
    },
    at: new Date('2027-01-05T09:08:07Z'),
    ...over,
  });
const began = () => ({
  monotonic: MAIL_CLOCKS.monotonic(),
  wall: MAIL_CLOCKS.wall(),
});
const deliver = (
  server: StandInMailServer,
  over: Partial<MailServerDelivery> = {},
) =>
  deliverToMailServer({
    host: MAIL_HOST,
    port: server.port,
    user: FROM,
    password: 'a made-up word',
    from: FROM,
    to: TO,
    message: message(),
    began: began(),
    localDemo: false,
    standIn: server.standIn,
    ...over,
  });
const open = async (
  t: TestContext,
  input: Parameters<typeof openStandInMailServer>[0] = {},
) => {
  const server = await openStandInMailServer(input);
  t.after(() => server.close());
  return server;
};
/** Little time left, so that a test of silence does not take a minute. */
const almostOver = () => {
  const { monotonic, wall } = began();
  return {
    monotonic: monotonic - MAIL_ATTEMPT_MS + 700,
    wall: wall - MAIL_ATTEMPT_MS + 700,
  };
};

for (const port of [465, 587] as const)
  test(`MAIL-1: port ${String(port)}: one message goes whole, and nothing about us is said before TLS`, async (t) => {
    const server = await open(t, { port });
    assert.deepEqual(await deliver(server), {
      outcome: 'sent',
      reference: '4XyZ12AbCd',
    });
    assert.equal(server.taken.length, 1);
    const [mail] = server.taken;
    assert.deepEqual([mail!.from, mail!.to], [FROM, [TO]]);
    assert.equal(
      mail!.text,
      message()
        .toString('latin1')
        .replaceAll(/=_[0-9a-f]{36}/gu, /=_[0-9a-f]{36}/u.exec(mail!.text)![0]),
    );
    assert.deepEqual(
      server.heard.filter(({ secure }) => !secure).map(({ line }) => line),
      port === 587 ? ['EHLO [127.0.0.1]', 'STARTTLS'] : [],
    );
    // The address that was looked up is the one that is dialled.
    assert.deepEqual(server.dialled, [{ address: '11.22.33.44', port }]);
  });

test('MAIL-1: a server that only knows AUTH LOGIN is signed in to as well', async (t) => {
  const server = await open(t);
  server.offers = ['AUTH LOGIN'];
  assert.equal((await deliver(server)).outcome, 'sent');
});

const at = (step: MailStep, turn: MailTurn) => ({ step, turn });
for (const [name, { step, turn }, wanted] of [
  [
    'busy at the greeting',
    at('greeting', { say: '421 later' }),
    { outcome: 'later', reason: 'serverBusy' },
  ],
  [
    'no service at the greeting',
    at('greeting', { say: '554 no' }),
    { outcome: 'later', reason: 'serverBusy' },
  ],
  [
    'nonsense at the greeting',
    at('greeting', { say: 'HTTP/1.1 200 OK' }),
    { outcome: 'later', reason: 'serverBrokeOff' },
  ],
  [
    'busy at the sign-in',
    at('AUTH', { say: '454 4.7.0 later' }),
    { outcome: 'later', reason: 'serverBusy' },
  ],
  [
    'the sign-in refused',
    at('AUTH', { say: '534 5.7.9 use an app password' }),
    { outcome: 'later', reason: 'signInRefused', pause: true },
  ],
  [
    'the sender refused',
    at('MAIL', { say: '550 5.7.1 not yours' }),
    { outcome: 'notSent', reason: 'senderRefused' },
  ],
  [
    'a sign-in asked again',
    at('MAIL', { say: '530 5.7.0 sign in' }),
    { outcome: 'later', reason: 'signInRefused', pause: true },
  ],
  [
    'nobody there',
    at('RCPT', { say: '550 5.1.1 no such user' }),
    { outcome: 'notSent', reason: 'receiverRefused', stopAddress: true },
  ],
  [
    'nobody there, without a code',
    at('RCPT', { say: '550 no such user' }),
    { outcome: 'notSent', reason: 'receiverRefused', stopAddress: true },
  ],
  [
    'a full mailbox',
    at('RCPT', { say: '552 5.2.2 full' }),
    { outcome: 'notSent', reason: 'receiverCannotNow' },
  ],
  [
    'our own fault at the receiver',
    at('RCPT', { say: '550 5.7.1 we block you' }),
    { outcome: 'notSent', reason: 'receiverCannotNow' },
  ],
  [
    'the sender’s own address is wrong',
    at('RCPT', { say: '550 5.1.8 bad sender' }),
    { outcome: 'notSent', reason: 'receiverCannotNow' },
  ],
  [
    'grey listing',
    at('RCPT', { say: '450 4.2.0 come back' }),
    { outcome: 'later', reason: 'receiverCannotNow' },
  ],
  [
    'cut before the message',
    at('DATA', { cut: true }),
    { outcome: 'later', reason: 'serverBrokeOff' },
  ],
  [
    'DATA refused',
    at('DATA', { say: '554 5.5.1 no' }),
    { outcome: 'notSent', reason: 'messageRefused' },
  ],
  [
    'busy after the last dot',
    at('message', { say: '451 4.3.0 later' }),
    { outcome: 'later', reason: 'serverBusy' },
  ],
  [
    'it looks like spam',
    at('message', { say: '554 5.7.1 spam' }),
    { outcome: 'notSent', reason: 'messageRefused' },
  ],
  [
    'too large after the last dot',
    at('message', { say: '552 5.3.4 too large' }),
    { outcome: 'notSent', reason: 'messageTooLarge' },
  ],
] as const)
  test(`MAIL-1: ${name}`, async (t) => {
    const server = await open(t);
    server.turns[step] = [turn];
    assert.deepEqual(await deliver(server), wanted);
    assert.equal(server.taken.length, 0);
  });

for (const [name, turn] of [
  ['the line breaks', { cut: true, took: true }],
  ['it never answers', { silent: true, took: true }],
  ['it says something that is no answer', { say: '354 go on' }],
  ['it says nonsense', { say: 'ok' }],
] as const satisfies readonly (readonly [string, MailTurn])[])
  test(`MAIL-1: after the last dot, ${name}: unknown, never "later"`, async (t) => {
    const server = await open(t);
    server.turns.message = [turn];
    await assert.rejects(deliver(server, { began: almostOver() }), {
      code: 'MAIL_UNKNOWN',
      message: 'mail.unknown',
    });
  });

test('MAIL-1: a message that is larger than the server takes is not handed over', async (t) => {
  const server = await open(t);
  server.offers = ['AUTH PLAIN', 'SIZE 1000'];
  assert.deepEqual(await deliver(server), {
    outcome: 'notSent',
    reason: 'messageTooLarge',
  });
  assert.ok(!server.heard.some(({ line }) => line.startsWith('MAIL')));
});

test('MAIL-1: a wrong password pauses the mailbox and stands in no answer', async (t) => {
  const server = await open(t);
  assert.deepEqual(await deliver(server, { password: 'another word' }), {
    outcome: 'later',
    reason: 'signInRefused',
    pause: true,
  });
});

test('MAIL-1: a worker that slept hands over no last dot, on either clock', async (t) => {
  for (const slept of ['monotonic', 'wall'] as const) {
    const server = await open(t);
    let woke = 0;
    const clocks: MailClocks = {
      monotonic: () =>
        MAIL_CLOCKS.monotonic() + (slept === 'monotonic' ? woke : 0),
      wall: () => MAIL_CLOCKS.wall() + (slept === 'wall' ? woke : 0),
    };
    server.turns.DATA = [
      {
        wait: new Promise<void>((resolve) =>
          setTimeout(() => {
            woke = 5 * 60_000;
            resolve();
          }, 50),
        ),
      },
    ];
    assert.deepEqual(await deliver(server, { clocks }), {
      outcome: 'later',
      reason: 'serverBrokeOff',
    });
    assert.equal(server.taken.length, 0, slept);
  }
});

test('MAIL-1: somebody in the middle of STARTTLS gets no password', async (t) => {
  const server = await open(t, { port: 587 });
  server.behindStartTls = '250 AUTH PLAIN\r\n';
  assert.deepEqual(await deliver(server), {
    outcome: 'later',
    reason: 'serverNotSecure',
  });
  const without = await open(t, { port: 587 });
  without.turns.EHLO = [{ say: '250 no encryption here' }];
  assert.deepEqual(await deliver(without), {
    outcome: 'later',
    reason: 'serverNotSecure',
  });
  for (const { heard, taken } of [server, without]) {
    assert.ok(!heard.some(({ line }) => /AUTH|MAIL/u.test(line)));
    assert.equal(taken.length, 0);
  }
});

test('MAIL-1: a certificate of another name, or one nobody vouches for, ends it', async (t) => {
  const other = await open(t, { certifiedFor: 'mail.other.example' });
  assert.deepEqual(await deliver(other), {
    outcome: 'later',
    reason: 'serverNotSecure',
  });
  const own = await open(t);
  const { lookup, dial } = own.standIn;
  const unvouched = { lookup, dial, anyName: true as const };
  assert.deepEqual(await deliver(own, { standIn: unvouched }), {
    outcome: 'later',
    reason: 'serverNotSecure',
  });
  assert.deepEqual([...other.heard, ...own.heard], []);
});

test('MAIL-1: a name that leads into a private network is never dialled', async (t) => {
  const server = await open(t);
  for (const addresses of [
    ['10.1.2.3'],
    // One bad address among good ones refuses the name.
    ['11.22.33.44', '127.0.0.1'],
    ['::ffff:10.0.0.1'],
    ['64:ff9b::a00:1'],
  ]) {
    server.addresses = addresses;
    assert.deepEqual(await deliver(server), {
      outcome: 'later',
      reason: 'serverNotReached',
      pause: true,
    });
  }
  server.addresses = [];
  assert.deepEqual(await deliver(server), {
    outcome: 'later',
    reason: 'serverNotReached',
  });
  assert.deepEqual(server.dialled, []);
});

test('MAIL-1: which addresses are on the public internet', () => {
  const none = new Set<string>();
  for (const address of [
    ...['0.0.0.0', '10.9.8.7', '100.64.0.1', '127.0.0.1', '169.254.169.254'],
    ...[
      '172.16.0.1',
      '172.31.255.255',
      '192.0.0.1',
      '192.0.2.1',
      '192.168.1.1',
    ],
    ...[
      '198.18.0.1',
      '198.51.100.1',
      '203.0.113.9',
      '224.0.0.1',
      '255.255.255.255',
    ],
    ...['::', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::10.0.0.1'],
    ...['64:ff9b::7f00:1', '64:ff9b:1::1', 'fc00::1', 'fd12::1', 'fe80::1'],
    ...['fe80::1%eth0', 'ff02::1', '2001::1', '2001:db8::1', '2002:7f00:1::1'],
    ...['3fff::1', 'not an address', ''],
  ])
    assert.equal(publicAddress(address, none), false, address);
  for (const address of ['11.22.33.44', '172.32.0.1', '2a00:1450::1'])
    assert.equal(publicAddress(address, none), true, address);
  // The public address of this very machine is ours too.
  assert.equal(publicAddress('11.22.33.44', new Set(['11.22.33.44'])), false);
});

test('MAIL-1: a typed host is a name with a dot, never a number or a local name', () => {
  for (const host of [
    ...['localhost', 'mail', '127.0.0.1', '2130706433', '0x7f.1', '[::1]'],
    ...['mail.internal', 'a.local', 'x.localhost', 'mail.example', 'a b.com'],
    ...[
      'mail.host.com:25',
      'user@host.com',
      'mail.host.com.',
      'MAIL.HOST.COM',
      '',
    ],
  ])
    assert.equal(isTypedHost(host), false, host);
  for (const host of ['smtp.harbour-mail.com', 'mail.a.co'])
    assert.equal(isTypedHost(host), true, host);
});

test('MAIL-1: without the tests’ stand-in nothing is looked up or dialled outside the demo', async () => {
  for (const localDemo of [false, true]) {
    const before = { ...process.env };
    try {
      // In the demo the switch is asked too, and CI refuses whatever it says.
      process.env.NORTH_STAR_CONNECTOR_DEMO = '1';
      process.env.CI = 'true';
      await assert.rejects(
        guardedConnection({
          host: 'smtp.harbour-mail.com',
          port: 465,
          ports: [465],
          localDemo,
          signal: AbortSignal.timeout(1_000),
        }),
        { code: 'guarded.outsideDemo' },
      );
    } finally {
      process.env = before;
    }
  }
});

test('MAIL-1: the writer: a header holds no line break, a name is no second receiver', () => {
  const text = message({
    subject:
      'Счёт № 12 – für die Klinik mit einem sehr langen Betreff, der umbricht',
    from: { address: FROM, name: 'Kim "K" <other@bad.example>' },
    answersTo: 'desk@harbour.example',
  }).toString('latin1');
  const [head] = text.split('\r\n\r\n');
  assert.match(head!, /^Date: Tue, 05 Jan 2027 09:08:07 \+0000\r\n/u);
  assert.ok(
    head!.includes(
      `From: "Kim \\"K\\" <other@bad.example>" <${FROM}>\r\nTo: ${TO}\r\nReply-To: desk@harbour.example\r\n`,
    ),
    head,
  );
  const subject = /Subject: ((?:.|\r\n )*)\r\nMessage-ID/u.exec(head!)![1]!;
  assert.equal(
    subject
      .split('\r\n ')
      .map((word) => {
        assert.ok(word.length <= 75);
        return Buffer.from(
          /^=\?UTF-8\?B\?(.*)\?=$/u.exec(word)![1]!,
          'base64',
        ).toString();
      })
      .join(''),
    'Счёт № 12 – für die Klinik mit einem sehr langen Betreff, der umbricht',
  );
  assert.ok(text.split('\r\n').every((line) => line.length <= 200));
  for (const over of [
    { subject: 'One\r\nBcc: other@bad.example' },
    { to: 'a@b.example, c@d.example' },
    { from: { address: FROM, name: 'A\nB' } },
    { messageId: 'x@y' },
  ])
    assert.throws(() => message(over), /mail\.partRefused/u);
});

test('MAIL-1: the words arrive as they were read, whatever is in them', () => {
  const words = `.\n..\n${'é'.repeat(200)} \nends with a space \n=3D\n${'x'.repeat(74)}.y\n`;
  const body = message({ words, file: null })
    .toString('latin1')
    .split('\r\n\r\n')
    .slice(1)
    .join('\r\n\r\n');
  assert.ok(body.split('\r\n').every((line) => line.length <= 76));
  assert.ok(!/^\./mu.test(body));
  const decoded = Buffer.from(
    body
      .replaceAll('=\r\n', '')
      .replaceAll(/=([0-9A-F]{2})/gu, (_, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)),
      ),
    'latin1',
  ).toString('utf8');
  assert.equal(decoded, `${words.replaceAll('\n', '\r\n')}\r\n`);
});
