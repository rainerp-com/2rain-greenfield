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

test('CUSTOMIZE-OPEN-1: a head start that failed or met a draft is tried at the next opening', async () => {
  let idle = false;
  let fail = true;
  let ran = 0;
  const headStart = draftHeadStart({
    run: (task) => task(),
    idle: () => idle,
    delayMilliseconds: 0,
  });
  const open = async () => {
    headStart.start('one', () => {
      ran++;
      return fail
        ? Promise.reject(new Error('no database'))
        : Promise.resolve();
    });
    await settled();
  };
  await open();
  assert.equal(ran, 0, 'a head start ran beside a draft');
  idle = true;
  await open();
  assert.equal(ran, 1);
  fail = false;
  await open();
  await open();
  assert.equal(ran, 2);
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
