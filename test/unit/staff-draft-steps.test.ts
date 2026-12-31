/**
 * ONE-COPY-4: the last three steps of the staff forms, decided in one place.
 * The approval form had no answer of its own for a save pressed while a change
 * goes live: the other forms showed the service's sentence, it failed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { staffDraftSteps } from '../../packages/postgres-provider/src/staff-draft-steps.js';

const PATCH = '0190a0b0-0000-7000-8000-000000000001';
type Form = Parameters<typeof staffDraftSteps>[0];
const form = (more: Partial<Form> = {}) =>
  staffDraftSteps({
    key: Buffer.alloc(32, 7),
    signedAs: { draft: 'a.draft/v1', review: 'a.review/v1' },
    context: { tenantId: 't', environmentId: 'e', principalId: 'p' } as never,
    generation: { pointerId: 'x', releaseId: 'r', fence: 1 },
    previewed: [{ kind: 'addField', label: 'Colour' }],
    write: () =>
      Promise.resolve({
        status: 'drafted',
        reused: false,
        patchId: PATCH,
      } as DraftOutcome),
    send: () => Promise.resolve(),
    withheld: undefined,
    ...more,
  });
const refusal = (code: string, message: string) =>
  Object.assign(new Error(message), {
    name: 'CustomizationServiceRefusal',
    code,
  });
const refused = (code: string): DraftOutcome => ({
  status: 'refused',
  code,
  message: 'Why.',
});

test('a save while a change goes live says so, in every form', async () => {
  for (const code of [
    'CUSTOMIZE_ACTIVATION_UNVERIFIED',
    'CUSTOMIZE_RELEASE_BUSY',
  ]) {
    const steps = form({
      write: () => Promise.reject(refusal(code, 'Try again in a minute.')),
    });
    assert.deepEqual(await steps.save(steps.token), {
      status: 'notSent',
      message: 'Try again in a minute.',
    });
  }
  const other = form({
    write: () => Promise.reject(refusal('CUSTOMIZE_NOT_STARTED', 'No.')),
  });
  await assert.rejects(other.save(other.token), /No\./u);
});

test('a token is good for one form, one change and one step', async () => {
  let wrote = 0;
  const asked: string[] = [];
  const counted = {
    write: () => {
      wrote += 1;
      return Promise.resolve({
        status: 'drafted',
        reused: wrote > 1,
        patchId: PATCH,
      } as DraftOutcome);
    },
    send: (patchId: string) => Promise.resolve(asked.push(patchId)),
  };
  const steps = form(counted);
  for (const more of [
    { previewed: [{ kind: 'addField', label: 'Size' }] },
    { signedAs: { draft: 'b.draft/v1', review: 'a.review/v1' } },
    { generation: { pointerId: 'x', releaseId: 'r', fence: 2 } },
    { context: { tenantId: 't', environmentId: 'e', principalId: 'q' } },
  ] as unknown as Partial<Form>[])
    assert.equal(await steps.save(form(more).token), 'stale');
  assert.equal(await steps.save('no token'), 'refused');
  assert.equal(wrote, 0, 'nothing is written without this preview');

  const saved = await steps.save(steps.token);
  assert.ok(typeof saved === 'object' && 'reviewToken' in saved);
  assert.equal(saved.status, 'saved');
  const { reviewToken } = saved;
  assert.equal(await steps.submit!(steps.token), 'refused');
  const elsewhere = form({
    signedAs: { draft: 'a.draft/v1', review: 'b.review/v1' },
  });
  assert.equal(await elsewhere.submit!(reviewToken), 'stale');
  assert.equal(
    await steps.submit!(reviewToken.replace(PATCH, PATCH.replace(/1$/u, '2'))),
    'stale',
  );
  assert.deepEqual(asked, [], 'nothing is sent without this saved change');
  assert.equal(await steps.submit!(reviewToken), 'submitted');
  assert.deepEqual(asked, [PATCH]);
});

test('a refused save is told in words only where the form asks for it', async () => {
  const saves = async (code: string, says?: Form['says']) => {
    const steps = form({
      write: () => Promise.resolve(refused(code)),
      ...(says && { says }),
    });
    return steps.save(steps.token);
  };
  assert.equal(await saves('CUSTOMIZE_DRAFT_STALE', () => true), 'stale');
  assert.equal(await saves('ANOTHER'), 'refused');
  assert.deepEqual(await saves('ANOTHER', ({ code }) => code === 'ANOTHER'), {
    status: 'notSent',
    message: 'Why.',
  });
  const only = form({ send: undefined });
  assert.equal(await only.save(only.token), 'saved');
  assert.equal(only.submit, undefined);
});
