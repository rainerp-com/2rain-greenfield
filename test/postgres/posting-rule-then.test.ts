// postgres-suite: postgres-918 (estimate 200 s)
/**
 * CHANGE-RULE-THEN-1: what a record was posted from stays as it was while its
 * entry stands, whatever the design says by then. Each road let it go: the
 * release was taken back to one without the rule, or with a rule that reads
 * another amount, the rule was replaced by such a one, and the calculation of
 * the posted amount ended. The lines went to 35.00 (the hours to 5) beside 30.00 (32.00) in the
 * books, with no refusal and no second entry. Made-up record types throughout.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { whileLineMoves } from '../../packages/postgres-provider/src/line-moving.js';
import { COMPANY } from '../agent/agent-world.js';
import { ownerOf } from '../helpers/owner-seat.js';
import {
  endedTotalPatches,
  endedTotalRule,
  JOB_TICKET,
  jobTicket,
  jobTicketLine,
  role,
  step,
} from '../helpers/posting-rule-fixture.js';
import { entity, id, type Json } from '../helpers/record-follows-fixture.js';
import { oneCompany } from '../helpers/taken-back-world.js';

const SHIFT = entity('shift');
const shift = (local: string) => id('field', `shift_${local}`);
const WORKER = entity('worker');
const workerOf = id('relation', 'shift_worker');
const CREW = entity('crew');
const crewOf = id('relation', 'shift_crew');
const LINES = entity('job_ticket_lines');
const LINES_PARENT = id('relation', 'job_ticket_lines_parent');
const DOER = id('relation', 'job_ticket_lines_doer');
/** The sentence of this guard, not that of the one for the design in force. */
const HELD =
  /This record is posted\. Take its reverse step before changing it\. \(“[^”]+” was read when it was posted\.\)/u;

const shiftPatches: Json[] = [
  {
    kind: 'addRecordType',
    label: 'Worker',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Rate', type: 'decimal', scale: 0 },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Shift',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Day', type: 'date', required: true },
      { label: 'Hours', type: 'decimal', scale: 0 },
      { label: 'Cost', type: 'decimal', scale: 0 },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: SHIFT,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Posted' }],
    transitions: [
      { label: 'Post', from: 'Draft', to: 'Posted' },
      { label: 'Undo', from: 'Posted', to: 'Draft' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Crew',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  { kind: 'addLink', entity: CREW, label: 'Lead', target: WORKER },
  { kind: 'addLink', entity: SHIFT, label: 'Crew', target: CREW },
  { kind: 'addLink', entity: SHIFT, label: 'Worker', target: WORKER },
];
/** The worker of a shift is the lead of its crew, and follows a new one. */
const follows: Json = {
  kind: 'declareStartingValue',
  entity: SHIFT,
  fieldId: workerOf,
};
const fromCrew: Json = {
  ...follows,
  from: `${crewOf} ${id('relation', 'crew_lead')}`,
};
/** What the lines are worth to nobody's books: the ticket's "Undo" asks for
 * the surcharge that it is worked out from. */
const estimatePatches: Json[] = [
  // What the lines pay whoever did them, twice the rate.
  { kind: 'addLink', entity: LINES, label: 'Doer', target: WORKER },
  {
    kind: 'addField',
    entity: LINES,
    field: { label: 'Pay', type: 'decimal', scale: 2 },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: LINES,
    value: {
      kind: 'derived',
      fieldId: jobTicketLine('pay'),
      expression: {
        kind: 'arithmetic',
        operator: 'add',
        left: {
          kind: 'path',
          relationIds: [DOER],
          fieldId: id('field', 'worker_rate'),
        },
        right: {
          kind: 'path',
          relationIds: [DOER],
          fieldId: id('field', 'worker_rate'),
        },
      },
    },
  },
  {
    kind: 'addField',
    entity: JOB_TICKET,
    field: { label: 'Surcharge', type: 'decimal', scale: 2 },
  },
  {
    kind: 'addField',
    entity: LINES,
    field: { label: 'Estimate', type: 'decimal', scale: 2 },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: LINES,
    value: {
      kind: 'derived',
      fieldId: jobTicketLine('estimate'),
      expression: {
        kind: 'arithmetic',
        operator: 'add',
        left: {
          kind: 'path',
          relationIds: [LINES_PARENT],
          fieldId: jobTicket('surcharge'),
        },
        right: {
          kind: 'path',
          relationIds: [LINES_PARENT],
          fieldId: jobTicket('surcharge'),
        },
      },
    },
  },
  ...[true, false].map((required) => ({
    kind: 'requireApproval',
    entity: JOB_TICKET,
    action: 'Undo',
    ...(required
      ? { argumentFields: [jobTicket('surcharge')] }
      : { required: false }),
  })),
];
const calculation: Json = {
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: SHIFT,
  value: {
    kind: 'derived',
    fieldId: shift('cost'),
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: shift('hours') },
      right: {
        kind: 'path',
        relationIds: [workerOf],
        fieldId: id('field', 'worker_rate'),
      },
    },
    savedRecords: 'keep',
  },
};
const shiftRule: Json = {
  ...endedTotalRule(shift('cost'))[0],
  entity: SHIFT,
  postStep: step('shift_post'),
  reverseStep: step('shift_undo'),
  dateField: shift('day'),
  currencyField: shift('currency'),
};

test('what a record was posted from is kept while its entry stands', (t) =>
  oneCompany('posted-then', async (a, admin) => {
    const shipped = async (change: Json, why: string) => {
      await a.ship(change, why);
      return (await a.service.status()).activeChain.at(-1)!.patchId;
    };
    await a.ship(
      {
        kind: 'changeSet',
        patches: [
          ...endedTotalPatches,
          {
            kind: 'addField',
            entity: JOB_TICKET,
            field: { label: 'Fee', type: 'decimal', scale: 2 },
          },
          ...shiftPatches,
          ...estimatePatches,
          fromCrew,
          {
            kind: 'declareLinkLater',
            entity: SHIFT,
            links: [crewOf],
            change: 'yes',
          },
        ],
      },
      'the two record types',
    );
    const { tenantId, environmentId } = a.runtime.identity;
    const trusted = async (sql: string, params: readonly unknown[]) => {
      const db = await admin.connect();
      try {
        await db.query('BEGIN');
        await db.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
          [tenantId, environmentId],
        );
        await db.query(sql, [...params]);
        await db.query('COMMIT');
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      } finally {
        db.release();
      }
    };
    await trusted('SELECT north_star_internal.ledger_provision_company($1)', [
      COMPANY,
    ]);
    await trusted('SELECT north_star_internal.ledger_set_books_start($1,$2)', [
      COMPANY,
      '2026-01-01',
    ]);
    for (const [code, kind] of [
      ['2100', 'accrued_liability'],
      ['6100', 'expense'],
    ] as const)
      await trusted(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
        [COMPANY, randomUUID(), code, role(kind), `Account ${code}`],
      );

    const booked = async (recordId: string) =>
      (
        await admin.query<{ reason: string; amount: string }>(
          `SELECT x.reason_code AS reason,
                  (SELECT sum(l.amount)::text FROM platform.ledger_lines l
                    WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id) AND l.side='D') AS amount
             FROM platform.ledger_entries x
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$4)
            ORDER BY x.entry_number`,
          [tenantId, environmentId, COMPANY, recordId],
        )
      ).rows.map(({ reason, amount }) => `${reason} ${amount}`);
    const [ann, bea] = [
      await a.add({ name: 'Ann', rate: '8' }, 'worker'),
      await a.add({ name: 'Bea', rate: '9' }, 'worker'),
    ];
    /** A ticket with lines of 10 and 20, and a fee of 7. */
    const ticketed = async (doer = ann) => {
      const ticket = randomUUID();
      assert.equal(
        await a.invoke('custom_job_ticket_create', {
          recordId: ticket,
          legalEntityId: COMPANY,
          relations: {},
          values: {
            [jobTicket('name')]: 'Ticket',
            [jobTicket('currency')]: 'CAD',
            [jobTicket('ticket_date')]: '2026-12-12',
            [jobTicket('fee')]: '7',
            [jobTicket('surcharge')]: '1',
          },
        }),
        'saved',
      );
      const lines: string[] = [];
      for (const [index, amount] of ['10', '20'].entries()) {
        lines.push(randomUUID());
        assert.equal(
          await a.invoke('custom_job_ticket_lines_create', {
            recordId: lines[index]!,
            legalEntityId: COMPANY,
            values: {
              [jobTicketLine('line_number')]: String(index + 1),
              [jobTicketLine('amount')]: amount,
            },
            relations: { [LINES_PARENT]: ticket, [DOER]: doer },
          }),
          'saved',
        );
      }
      /** With a new surcharge the step works its lines out again. */
      const act = async (action: 'post' | 'undo', surcharge = '1') =>
        a.invoke(`custom_job_ticket_action_${action}`, {
          recordId: ticket,
          expectedRevision: (await a.read(ticket, 'job_ticket')).revision,
          ...(action === 'undo' && {
            arguments: { [jobTicket('surcharge')]: surcharge },
          }),
        });
      const adjust = async (at = 0) =>
        a.invoke('custom_job_ticket_lines_action_adjust', {
          recordId: lines[at]!,
          expectedRevision: (await a.read(lines[at]!, 'job_ticket_lines'))
            .revision,
          arguments: { [jobTicketLine('amount')]: '15' },
        });
      return { ticket, lines, act, adjust };
    };
    const ofFee = endedTotalRule(jobTicket('fee'))[0] as Json;
    const ofTotal = endedTotalRule()[0] as Json;
    /** One that posts each line by itself, and their sum against them. */
    const ofEachLine = (local: string): Json => ({
      ...ofTotal,
      replace: true,
      lineRelation: LINES_PARENT,
      legs: [
        {
          legId: 'cost',
          side: 'debit',
          roleId: role('expense'),
          scope: 'line',
          amount: { kind: 'field', fieldId: jobTicketLine(local) },
        },
        {
          legId: 'owed',
          side: 'credit',
          roleId: role('accrued_liability'),
          scope: 'header',
          amount: { kind: 'lineSum', fieldId: jobTicketLine(local) },
        },
      ],
    });

    await t.test('a release without the rule', async () => {
      await a.ship(ofTotal, 'the first rule of the type');
      const { ticket, lines, act, adjust } = await ticketed();
      const other = await ticketed();
      assert.equal(await act('post'), 'saved');
      await a.takeBack();
      let gone = true;
      try {
        assert.match(
          await act('undo'),
          /the rule that posted it is not in your application now/u,
          'a step back that books nothing was let through',
        );
        assert.match(
          await adjust(),
          HELD,
          'a line changed under its entry without any rule',
        );
        // "Move lines": the parent it goes to stands beside the edit.
        const line = await a.read(lines[1]!, 'job_ticket_lines');
        assert.match(
          await whileLineMoves(
            {
              entityId: LINES,
              recordId: lines[1]!,
              relationId: LINES_PARENT,
              from: ticket,
              to: other.ticket,
              all: null,
            },
            () =>
              a.invoke('custom_job_ticket_lines_update', {
                recordId: lines[1]!,
                expectedRevision: line.revision,
                patch: { [jobTicketLine('line_number')]: '3' },
              }),
          ),
          HELD,
          'a line left the record that was posted with it',
        );
        assert.deepEqual(await booked(ticket), ['postingRule.post 3000']);
        // The same change once more is the same release, and its rule answers.
        await a.ship(ofTotal, 'the same rule once more');
        gone = false;
        assert.match(await adjust(), /is read by its posting rule/u);
        assert.equal(await act('undo'), 'saved');
        assert.deepEqual(await booked(ticket), [
          'postingRule.post 3000',
          'postingRule.reverse 3000',
        ]);
        assert.equal(
          await adjust(),
          'saved',
          'an entry that was reversed still held the line',
        );
      } finally {
        // The next parts replace a rule, whatever this one found.
        if (gone) await a.ship(ofTotal, 'the rule for the parts that follow');
      }
    });

    await t.test('a release that is taken back', async () => {
      await a.ship({ ...ofFee, replace: true }, 'a rule that posts the fee');
      await a.ship({ ...ofTotal, replace: true }, 'one that posts the total');
      const one = await ticketed();
      assert.equal(await one.act('post'), 'saved');
      assert.deepEqual(await booked(one.ticket), ['postingRule.post 3000']);
      await a.takeBack();
      assert.match(
        await one.adjust(),
        HELD,
        'a line changed under its entry after the release was taken back',
      );
      assert.equal(
        Number(
          (await a.read(one.ticket, 'job_ticket')).values[jobTicket('total')],
        ),
        30,
      );
      assert.equal(await one.act('undo'), 'saved');
      assert.deepEqual(await booked(one.ticket), [
        'postingRule.post 3000',
        'postingRule.reverse 3000',
      ]);
      assert.equal(
        await one.adjust(),
        'saved',
        'an entry that was reversed still held the line',
      );
    });

    await t.test('a rule that is replaced', async () => {
      await a.ship({ ...ofTotal, replace: true }, 'the total once more');
      const before = await ticketed();
      assert.equal(await before.act('post'), 'saved');
      const reversed = await ticketed();
      assert.equal(await reversed.act('post'), 'saved');
      assert.equal(await reversed.act('undo'), 'saved');
      await a.ship({ ...ofFee, replace: true }, 'the fee in its place');
      assert.match(
        await before.adjust(),
        HELD,
        'a line changed under its entry after the rule was replaced',
      );
      assert.deepEqual(await booked(before.ticket), ['postingRule.post 3000']);
      assert.equal(
        await reversed.adjust(),
        'saved',
        'an entry that was reversed still held the line',
      );
      // What the new rule posts holds what the new rule read, and no more.
      const after = await ticketed();
      assert.equal(await after.act('post'), 'saved');
      assert.deepEqual(await booked(after.ticket), ['postingRule.post 700']);
      assert.equal(
        await after.adjust(),
        'saved',
        'a rule that was replaced held what it never posted',
      );
      // Reversed and posted again, it is the new rule's as well.
      assert.equal(
        await before.act('undo', '3'),
        'saved',
        'the reverse step was held by the entry it takes back',
      );
      assert.equal(await before.act('post'), 'saved');
      assert.deepEqual(await booked(before.ticket), [
        'postingRule.post 3000',
        'postingRule.reverse 3000',
        'postingRule.post 700',
      ]);
      assert.equal(await before.adjust(), 'saved');
    });

    await t.test('a rate that changed before the reverse step', async () => {
      const cy = await a.add({ name: 'Cy', rate: '8' }, 'worker');
      await a.ship(ofEachLine('pay'), 'what each line pays');
      const paid = await ticketed(cy);
      assert.equal(await paid.act('post'), 'saved');
      assert.deepEqual(await booked(paid.ticket), ['postingRule.post 3200']);
      await a.ship(ofEachLine('amount'), 'the amount of each line instead');
      // The worker is no part of the ticket, and what it was posted for stays.
      assert.equal(await a.edit(cy, { rate: '9' }, 'worker'), 'saved');
      const pay = async () =>
        Number(
          (await a.read(paid.lines[0]!, 'job_ticket_lines')).values[
            jobTicketLine('pay')
          ],
        );
      assert.equal(await pay(), 16);
      assert.equal(
        await paid.act('undo', '3'),
        'saved',
        'the reverse step was held by what it works out again',
      );
      assert.deepEqual(await booked(paid.ticket), [
        'postingRule.post 3200',
        'postingRule.reverse 3200',
      ]);
      // It is a draft again, with the amounts of today.
      assert.equal(await pay(), 18);
    });

    const pressed = async (recordId: string, action: 'post' | 'undo') =>
      a.invoke(`custom_shift_action_${action}`, {
        recordId,
        expectedRevision: (await a.read(recordId, 'shift')).revision,
      });
    const shiftOf = async (relations: Record<string, string>) => {
      const recordId = randomUUID();
      assert.equal(
        await a.invoke('custom_shift_create', {
          recordId,
          legalEntityId: COMPANY,
          relations,
          values: {
            [shift('name')]: 'Night',
            [shift('currency')]: 'CAD',
            [shift('day')]: '2026-12-12',
            [shift('hours')]: '3',
          },
        }),
        'saved',
      );
      return recordId;
    };
    const change = async (recordId: string, relationId: string, to: string) => {
      const at = {
        entityId: SHIFT,
        relationId,
        recordId,
        company: COMPANY,
        to,
      };
      return a.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (view) => {
          const seen = await a.runtime.linkChanges.preview(view as never, at);
          if (seen.kind !== 'preview') return JSON.stringify(seen);
          const said = await a.runtime.linkChanges.confirm(view as never, {
            ...at,
            ...seen.confirmation,
            requestKey: randomUUID(),
          });
          return said.kind === 'changed' ? 'saved' : JSON.stringify(said);
        },
      );
    };

    await t.test('a link that follows another one', async () => {
      const led = async (lead: string) => {
        const recordId = randomUUID();
        assert.equal(
          await a.invoke('custom_crew_create', {
            recordId,
            legalEntityId: COMPANY,
            values: { [id('field', 'crew_name')]: 'Crew' },
            relations: { [id('relation', 'crew_lead')]: lead },
          }),
          'saved',
        );
        return recordId;
      };
      const [first, second] = [await led(ann), await led(bea)];
      const worked = await shiftOf({ [crewOf]: first });
      // What a calculation reads through may not follow. One version stops the
      // following and posts; the one before it, taken back to, does neither.
      await a.ship(
        {
          kind: 'changeSet',
          patches: [{ ...follows, remove: 'yes' }, calculation, shiftRule],
        },
        'a cost that is posted',
      );
      assert.equal(await a.edit(worked, { hours: '4' }, 'shift'), 'saved');
      assert.equal(await pressed(worked, 'post'), 'saved');
      assert.deepEqual(await booked(worked), ['postingRule.post 3200']);
      await a.takeBack();
      // The crew itself is no matter of the books, so it changes. Its lead would
      // follow, and stays, and the record says so.
      assert.equal(await change(worked, crewOf, second), 'saved');
      assert.match(
        String(
          (await a.read(worked, 'shift')).values[shift('worker_comes_from')],
        ),
        /^Stays as it was: /u,
        'the worker behind a posted cost followed the crew',
      );
    });

    await t.test('a calculation that ended', async () => {
      const worked = await shiftOf({ [workerOf]: ann });
      await a.ship({ ...follows, remove: 'yes' }, 'the worker does not follow');
      const calculated = await shipped(calculation, 'hours times rate');
      await a.ship(shiftRule, 'a rule that posts the cost');
      assert.equal(await a.edit(worked, { hours: '4' }, 'shift'), 'saved');
      assert.equal(await pressed(worked, 'post'), 'saved');
      assert.deepEqual(await booked(worked), ['postingRule.post 3200']);

      await ownerOf(admin, calculated);
      const [databaseUrl, , tenantSlug] = a.at;
      const { service, close } = await openCustomizeService({
        databaseUrl,
        tenantSlug,
        reviewLiveRights: true,
      });
      try {
        const end = await service.draft(
          { kind: 'declareLiveChange', of: calculated },
          'visualBuilder',
        );
        assert.ok(end.status === 'drafted', JSON.stringify(end));
        await service.approve(end.patchId);
        assert.equal((await service.activate(end.patchId)).status, 'activated');
      } finally {
        await close();
      }
      assert.match(
        await a.edit(worked, { hours: '5' }, 'shift'),
        HELD,
        'the hours behind a posted cost changed after their calculation ended',
      );
      assert.equal(
        await a.edit(worked, { name: 'Late' }, 'shift'),
        'saved',
        'a value that nothing was posted from was held',
      );
      // Nor does the person it was worked out for change, on its own page.
      await a.ship(
        {
          kind: 'declareLinkLater',
          entity: SHIFT,
          links: [workerOf],
          change: 'yes',
        },
        'the worker may be changed later',
      );
      assert.match(
        await change(worked, workerOf, bea),
        HELD,
        'the worker behind a posted cost changed after the calculation ended',
      );
      assert.equal(await pressed(worked, 'undo'), 'saved');
      assert.equal(
        await a.edit(worked, { hours: '5' }, 'shift'),
        'saved',
        'an entry that was reversed still held the hours',
      );
      assert.equal(
        await change(worked, workerOf, bea),
        'saved',
        'a link whose start was taken off could not be changed any more',
      );
      assert.deepEqual(await booked(worked), [
        'postingRule.post 3200',
        'postingRule.reverse 3200',
      ]);
    });
  }));
