import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import test from 'node:test';
import { draftHeadStart } from '../../apps/api/src/draft-head-start.js';

// CUSTOMIZE-OPEN-1: what a save does first is done while the author fills in
// the form: once per live release, never in the way of a draft or a page.

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

test('CUSTOMIZE-OPEN-1: one head start per live release, outside the request that asked', async () => {
  const request = new AsyncLocalStorage<string>();
  const ran: [string, string | undefined][] = [];
  const headStart = draftHeadStart({
    run: (task) => task(),
    idle: () => true,
    delayMilliseconds: 0,
  });
  const open = (release: string) =>
    request.run('a request', () =>
      headStart.start(release, () => {
        ran.push([release, request.getStore()]);
        return Promise.resolve();
      }),
    );
  open('one');
  assert.deepEqual(ran, [], 'the page waited for the head start');
  open('one');
  open('two');
  await settled();
  open('one');
  await settled();
  assert.deepEqual(ran, [
    ['one', undefined],
    ['two', undefined],
  ]);
});

test('CUSTOMIZE-OPEN-1: a head start that met a draft is tried at the next opening', async () => {
  let idle = false;
  let ran = 0;
  const headStart = draftHeadStart({
    run: (task) => task(),
    idle: () => idle,
    delayMilliseconds: 0,
  });
  const open = async () => {
    headStart.start('one', () => {
      ran++;
      return Promise.resolve();
    });
    await settled();
  };
  await open();
  assert.equal(ran, 0, 'a head start ran beside a draft');
  idle = true;
  await open();
  assert.equal(ran, 1);
  await open();
  assert.equal(ran, 1);
});

test('BATCH-257: a head start that failed is not tried again for that release, and is logged once', async (t) => {
  const log = t.mock.method(console, 'error', () => undefined);
  const ran: string[] = [];
  const headStart = draftHeadStart({
    run: (task) => task(),
    idle: () => true,
    delayMilliseconds: 0,
  });
  const open = async (release: string) => {
    headStart.start(release, () => {
      ran.push(release);
      return release === 'broken'
        ? Promise.reject(new Error('Customer A, 12 High Street'))
        : Promise.resolve();
    });
    await settled();
  };
  await open('broken');
  await open('broken');
  // More releases than are remembered as started, and the failed one again.
  const later = Array.from({ length: 9 }, (_, index) => `later ${index}`);
  for (const release of later) await open(release);
  await open('broken');
  assert.deepEqual(
    ran,
    ['broken', ...later],
    'a head start that failed was tried again',
  );
  assert.deepEqual(
    log.mock.calls.map((call) => call.arguments),
    [['CUSTOMIZE_HEAD_START_FAILED']],
  );
});

test('CUSTOMIZE-OPEN-1: closing the drafting service drops a head start that has not begun', async () => {
  let ran = 0;
  const headStart = draftHeadStart({
    run: (task) => task(),
    idle: () => true,
    delayMilliseconds: 0,
  });
  headStart.start('one', () => {
    ran++;
    return Promise.resolve();
  });
  headStart.stop();
  await settled();
  assert.equal(ran, 0);
});
