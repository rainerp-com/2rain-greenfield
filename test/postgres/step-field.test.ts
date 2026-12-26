// postgres-suite: postgres-533 (estimate 226 s)
/**
 * STEPS-2 (a): an action sets a field first, then does the rest of its list.
 * The person reads the value before the yes; the press writes exactly that,
 * through the record's own Edit, or nothing at all.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { stepEdgesWorld } from '../helpers/step-edges-world.js';
import {
  CREW,
  fieldOf,
  fieldStepRelease,
} from '../helpers/step-field-fixture.js';

test('an action sets a field, then does the rest of its list', async (t) => {
  const s = await stepEdgesWorld('step-field', fieldStepRelease());
  const { world, admin, create, stateOf, review, confirm } = s;
  const job = (label: string, crew: string | null = null) =>
    create('job', { name: label, ...(crew === null ? {} : { crew }) });
  const ticket = async (label: string, crew: string | null = null) => {
    const on = await job(label, crew);
    return { on, id: await create('ticket', { name: label }, { job: on }) };
  };
  const read = async (local: string, recordId: string, field: string) =>
    (await world.read(`custom_${local}`, recordId)).values[
      fieldOf(`${local}_${field}`)
    ] ?? null;
  const all = async ({ id, on }: { id: string; on: string }) => [
    await stateOf('ticket', id),
    await read('ticket', id, 'closed_on'),
    await stateOf('job', on),
    await read('job', on, 'crew'),
  ];
  const untouched = ['open', null, 'waiting', null];
  // A zone where it is another day than in the server's, at any hour.
  const day = async () =>
    (
      await admin.query<{ here: string; server: string }>(
        `SELECT to_char(now() AT TIME ZONE v.time_zone,'YYYY-MM-DD') AS here,
                to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD') AS server
           FROM platform.business_calendar_versions v JOIN platform.business_calendars c
             ON (c.tenant_id,c.calendar_id)=(v.tenant_id,v.calendar_id)
          WHERE c.tenant_id=$1 ORDER BY v.version DESC LIMIT 1`,
        [s.tenant],
      )
    ).rows[0]!;
  // Twelve hours behind it is yesterday until 12:00 UTC, fourteen ahead it is
  // tomorrow from 10:00: switching at 11 leaves this file an hour on both sides.
  await admin.query(
    `ALTER TABLE platform.business_calendar_versions DISABLE TRIGGER USER;
     UPDATE platform.business_calendar_versions SET time_zone=
       CASE WHEN extract(hour FROM now() AT TIME ZONE 'UTC')<11 THEN 'Etc/GMT+12' ELSE 'Pacific/Kiritimati' END;
     ALTER TABLE platform.business_calendar_versions ENABLE TRIGGER USER;`,
  );

  await t.test(
    'F1: the review names the day and the crew and writes nothing; one yes sets both, starts the job and closes the ticket; the same request again changes nothing more',
    async () => {
      const one = await ticket('F1');
      const before = await s.written();
      const prepared = await review('ticket', 'close', one.id);
      const { here, server } = await day();
      assert.notEqual(here, server, 'the test needs two different days');
      assert.deepEqual(
        prepared.review.actionLines?.map(({ outcome, sets }) => [
          outcome,
          sets?.value,
          sets?.today ?? false,
        ]),
        [
          ['run', here, true],
          ['run', CREW, false],
        ],
        JSON.stringify(prepared.review),
      );
      assert.ok(prepared.grant, JSON.stringify(prepared.review));
      assert.deepEqual(await s.written(), before, 'the review left a row');
      assert.deepEqual(await all(one), untouched, 'the review set a field');
      const key = randomUUID();
      const answers = [
        await confirm('ticket', 'close', prepared, key),
        await confirm('ticket', 'close', prepared, key),
      ];
      assert.deepEqual(
        answers.map(({ outcome }) => outcome),
        ['done', 'done'],
        JSON.stringify(answers.map(({ why }) => why)),
      );
      assert.deepEqual(await all(one), ['closed', here, 'started', CREW]);
      // Set and moved: two changes of each record, however often it is sent.
      assert.deepEqual(
        [
          await s.revisionOf('ticket', one.id),
          await s.revisionOf('job', one.on),
        ],
        [3, 3],
        'one request wrote twice',
      );
      assert.deepEqual(
        answers[1]!.result!.capabilityResult,
        answers[0]!.result!.capabilityResult,
        'the repeated request says something else',
      );
    },
  );

  await t.test(
    'F2: a later step refuses, so no field is set; the review says it before the yes',
    async () => {
      const two = await ticket('F2');
      const prepared = await review('ticket', 'skip', two.id);
      assert.equal(
        prepared.grant,
        undefined,
        'a yes that cannot be carried out',
      );
      assert.equal(prepared.review.moveLines?.[0]?.outcome, 'wrongState');
      // Reviewed while the job could still be started; then somebody starts it
      // and finishes it.
      const close = await review('ticket', 'close', two.id);
      await s.press('job', 'update', two.on, {
        patch: { [fieldOf('job_crew')]: 'Day crew' },
      });
      await s.press('job', 'action_start', two.on);
      await s.press('job', 'action_finish', two.on);
      const refused = await confirm('ticket', 'close', close);
      assert.match(refused.outcome, /:stale$/u);
      const late = await review('ticket', 'close', two.id);
      assert.equal(late.grant, undefined);
      assert.deepEqual(
        await all(two),
        ['open', null, 'finished', 'Day crew'],
        'a refused list set a field',
      );
    },
  );

  await t.test(
    'F3: what somebody else changed since the review stops everything, on the linked record and on the ticket itself',
    async () => {
      const three = await ticket('F3');
      const linked = await review('ticket', 'close', three.id);
      await s.press('job', 'update', three.on, {
        patch: { [fieldOf('job_name')]: 'F3, renamed' },
      });
      assert.match(
        (await confirm('ticket', 'close', linked)).outcome,
        /:stale$/u,
        'a change of the job was written over',
      );
      const own = await review('ticket', 'close', three.id);
      await s.press('ticket', 'update', three.id, {
        patch: { [fieldOf('ticket_closed_on')]: '2020-02-29' },
      });
      const refused = await confirm('ticket', 'close', own);
      assert.deepEqual(
        await all(three),
        ['open', '2020-02-29', 'waiting', null],
        'a change of the ticket was written over',
      );
      assert.equal(refused.outcome, 'MODULE_REVISION_CONFLICT', refused.why);
    },
  );

  await t.test(
    'F4: two people press at once, and one person’s request arrives twice at once: it is done once',
    async () => {
      const four = await ticket('F4');
      const [a, b] = await Promise.all([
        review('ticket', 'close', four.id),
        review('ticket', 'close', four.id),
      ]);
      const answers = await Promise.all([
        confirm('ticket', 'close', a),
        confirm('ticket', 'close', b),
      ]);
      assert.equal(
        answers.filter(({ outcome }) => outcome === 'done').length,
        1,
        JSON.stringify(answers.map(({ outcome }) => outcome)),
      );
      assert.equal(await s.revisionOf('job', four.on), 3);
      const again = await ticket('F4b');
      const prepared = await review('ticket', 'close', again.id);
      const key = randomUUID();
      const same = await Promise.all([
        confirm('ticket', 'close', prepared, key),
        confirm('ticket', 'close', prepared, key),
      ]);
      assert.deepEqual(
        same.map(({ outcome }) => outcome),
        ['done', 'done'],
        JSON.stringify(same.map(({ why }) => why)),
      );
      assert.equal(await s.revisionOf('job', again.on), 3, 'written twice');
    },
  );

  await t.test(
    'F5: one step alone sets a yes; a value nobody read is refused',
    async () => {
      const five = await ticket('F5');
      const prepared = await review('ticket', 'park', five.id);
      const forged = await confirm('ticket', 'park', {
        ...prepared,
        input: {
          ...prepared.input,
          linkedSteps: (prepared.input!.linkedSteps as object[]).map(
            (step) => ({ ...step, value: false }),
          ),
        } as never,
      });
      assert.notEqual(forged.outcome, 'done');
      assert.equal(await read('ticket', five.id, 'checked'), null);
      assert.equal((await confirm('ticket', 'park', prepared)).outcome, 'done');
      assert.equal(await read('ticket', five.id, 'checked'), true);
      assert.equal(await stateOf('ticket', five.id), 'parked');
    },
  );

  await t.test(
    'F6: without the right to one step nothing is set, whichever step it is, and the review says so',
    async () => {
      const revoke = (operation: string) =>
        admin.query(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
            WHERE permission_id LIKE '%' || $1 AND revoked_at IS NULL`,
          [operation],
        );
      const six = await ticket('F6');
      const prepared = await review('ticket', 'close', six.id);
      assert.ok(prepared.grant);
      // The right to the last step is gone when both fields are written.
      await revoke('custom_job_action_start');
      assert.notEqual(
        (await confirm('ticket', 'close', prepared)).outcome,
        'done',
      );
      assert.deepEqual(
        await all(six),
        untouched,
        'a field stayed although the last step was refused',
      );
      const { id } = await ticket('F6b');
      const park = await review('ticket', 'park', id);
      assert.ok(park.grant, JSON.stringify(park.review));
      await revoke('custom_ticket_update');
      const refused = await confirm('ticket', 'park', park);
      assert.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:permission');
      assert.deepEqual(
        [await stateOf('ticket', id), await read('ticket', id, 'checked')],
        ['open', null],
        'the action went on without the right to edit',
      );
      const told = await review('ticket', 'park', id);
      assert.equal(told.grant, undefined);
      assert.equal(told.review.actionLines?.[0]?.outcome, 'permission');
    },
  );
});
