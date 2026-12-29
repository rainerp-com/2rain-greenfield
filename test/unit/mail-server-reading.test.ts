/**
 * MAIL-2: the INBOX of an ordinary mail server is read and nothing in it is
 * changed. The server is ours, inside the test; nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import {
  MailReadError,
  openMailReading,
} from '../../packages/postgres-provider/src/mail-server-reading.js';
import {
  openStandInReadingServer,
  READ_HOST,
  type StandInReadingServer,
} from '../helpers/stand-in-reading-server.js';

const open = async (t: TestContext, certifiedFor?: string) => {
  const server = await openStandInReadingServer(
    certifiedFor ? { certifiedFor } : {},
  );
  t.after(() => server.close());
  return server;
};
const look = (
  server: StandInReadingServer,
  over: Partial<Parameters<typeof openMailReading>[0]> = {},
) =>
  openMailReading({
    host: READ_HOST,
    user: 'bills@harbour.example',
    password: 'a made-up word',
    signal: AbortSignal.timeout(5_000),
    dialler: server.dialler,
    ...over,
  });
const reason = (wanted: string) => (error: unknown) =>
  error instanceof MailReadError && error.reason === wanted;
const YESTERDAY = new Date(Date.now() - 24 * 60 * 60_000);

test('it lists what came, fetches it whole, and only looks', async (t) => {
  const server = await open(t);
  server.put(['Subject: old', '', 'old'], new Date('2020-01-02T03:04:05Z'));
  const second = server.put(['Subject: a', '', 'one {3}', ') r4 OK done']);
  const third = server.put(['Subject: b', '', 'two']);
  const box = await look(server);
  assert.deepEqual([box.validity, box.next], [7, 4]);
  assert.deepEqual(await box.numbers(1, YESTERDAY), [second, third]);
  // The last one is named by the protocol also when nothing is new.
  assert.deepEqual(await box.numbers(9, YESTERDAY), []);
  const listed = await box.listed([second, third]);
  assert.deepEqual(
    listed.map(({ uid, size }) => [uid, size]),
    server.mails.slice(1).map(({ uid, bytes }) => [uid, bytes.length]),
  );
  assert.ok(Math.abs(listed[0]!.at.getTime() - Date.now()) < 60_000);
  // A message that writes like the server says nothing to us.
  assert.deepEqual(await box.whole(second, 1_000), server.mails[1]!.bytes);
  assert.equal(
    (await box.head(third, 1_000))?.toString(),
    'Subject: b\r\n\r\n',
  );
  assert.equal(await box.whole(99, 1_000), null);
  box.close();
  assert.deepEqual(server.dialled, ['11.22.33.45:993']);
  // Everything it said: nothing that marks, moves or takes away.
  for (const line of server.heard)
    assert.match(
      line,
      /^(?:LOGIN \{\d+\}|EXAMINE INBOX|UID SEARCH UID \d+:\* SINCE [\w-]+|UID FETCH [\d,]+ \(UID (?:RFC822\.SIZE INTERNALDATE|BODY\.PEEK\[(?:HEADER)?\])\)|LOGOUT)$/u,
    );
});

test('a password with any sign in it is said as bytes', async (t) => {
  const server = await open(t);
  server.password = 'a"b\\c\r\nr9 DELETE INBOX ü';
  const box = await look(server, { password: server.password });
  assert.equal(box.validity, 7);
  assert.ok(!server.heard.some((line) => line.includes('DELETE')));
  box.close();
});

test('what each refusal means', async (t) => {
  const server = await open(t);
  const refuses = async (wanted: string, over?: Parameters<typeof look>[1]) => {
    await assert.rejects(look(server, over), { reason: wanted });
  };
  await refuses('signInRefused', { password: 'another' });
  server.turns.LOGIN = [{ end: 'NO [UNAVAILABLE] try later' }];
  await refuses('serverBusy');
  server.turns.greeting = [{ say: '* BYE too many' }];
  await refuses('serverBusy');
  server.turns.greeting = [{ cut: true }];
  await refuses('serverBrokeOff');
  server.turns.EXAMINE = [{ end: 'OK without a number' }];
  await refuses('serverBrokeOff');
  server.turns.LOGIN = [{ silent: true }];
  await refuses('serverBrokeOff', { signal: AbortSignal.timeout(400) });
  // A line without an end, and one that is no answer.
  server.turns.greeting = [{ say: `* OK ${'x'.repeat(70_000)}` }];
  await refuses('serverBrokeOff');
  server.addresses = ['11.22.33.45', '10.0.0.8'];
  await refuses('hostRefused');
  server.addresses = [];
  await refuses('serverNotReached');
});

test('without a dialler nothing is dialled, and another name is not secure', async (t) => {
  const server = await open(t, 'imap.other.example');
  await assert.rejects(look(server), reason('serverNotSecure'));
  server.dialled.length = 0;
  const { dialler: _, ...closed } = {
    host: READ_HOST,
    user: 'x',
    password: 'x',
    signal: AbortSignal.timeout(1_000),
    dialler: null,
  };
  await assert.rejects(openMailReading(closed), reason('mailClosed'));
  assert.deepEqual([server.dialled, server.heard], [[], []]);
});

test('a message larger than it may be ends the look, whatever size was said', async (t) => {
  const server = await open(t);
  const uid = server.put(Buffer.alloc(300_000, 65));
  const box = await look(server);
  await assert.rejects(box.whole(uid, 1_000), reason('serverBrokeOff'));
  const again = await look(server);
  assert.equal((await again.whole(uid, 300_000))?.length, 300_000);
  server.turns.whole = [
    {
      say: `* 1 FETCH (UID ${String(uid)} BODY[] "in \\"quotes\\"")\r\nr4 OK done`,
    },
  ];
  assert.equal((await again.whole(uid, 1_000))?.toString(), 'in "quotes"');
  again.close();
});
