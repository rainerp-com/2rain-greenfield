// postgres-suite: postgres-918 (estimate 200 s)
/**
 * CHANGE-RULE-THEN-1: what a record was posted from stays as it was while its
 * entry stands, whatever the design says by then. Three roads let it go, each
 * seen red: the release was taken back to a rule that reads another amount,
 * the rule was replaced by such a one, and the calculation of the posted amount
 * ended. The lines went to 35.00 (the hours to 5) beside 30.00 (32.00) in the
 * books, with no refusal and no second entry. Made-up record types throughout.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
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
const HELD =
  /This record is posted\. Take its reverse step before changing it\. \(“(Amount|Hours|Lines parent|Job ticket)” was read when it was posted\.\)/u;

const shiftPatches: Json[] = [
  {
    kind: 'addRecordType',
    label: 'Shift',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Day', type: 'date', required: true },
      { label: 'Hours', type: 'decimal', scale: 0 },
      { label: 'Rate', type: 'decimal', scale: 0 },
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
      right: { kind: 'field', fieldId: shift('rate') },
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
    /** A ticket with lines of 10 and 20, and a fee of 7. */
    const ticketed = async () => {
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
            relations: {
              [id('relation', 'job_ticket_lines_parent')]: ticket,
            },
          }),
          'saved',
        );
      }
      const act = async (action: 'post' | 'undo') =>
        a.invoke(`custom_job_ticket_action_${action}`, {
          recordId: ticket,
          expectedRevision: (await a.read(ticket, 'job_ticket')).revision,
        });
      const adjust = async (at = 0) =>
        a.invoke('custom_job_ticket_lines_action_adjust', {
          recordId: lines[at]!,
          expectedRevision: (await a.read(lines[at]!, 'job_ticket_lines'))
            .revision,
          arguments: { [jobTicketLine('amount')]: '15' },
        });
      return { ticket, act, adjust };
    };
    const ofFee = endedTotalRule(jobTicket('fee'))[0] as Json;
    const ofTotal = endedTotalRule()[0] as Json;

    await t.test('a release that is taken back', async () => {
      await a.ship(ofFee, 'a rule that posts the fee');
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
      await a.ship({ ...ofFee, replace: true }, 'the fee in its place');
      assert.match(
        await before.adjust(),
        HELD,
        'a line changed under its entry after the rule was replaced',
      );
      assert.deepEqual(await booked(before.ticket), ['postingRule.post 3000']);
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
      assert.equal(await before.act('undo'), 'saved');
      assert.equal(await before.act('post'), 'saved');
      assert.deepEqual(await booked(before.ticket), [
        'postingRule.post 3000',
        'postingRule.reverse 3000',
        'postingRule.post 700',
      ]);
      assert.equal(await before.adjust(), 'saved');
    });

    await t.test('a calculation that ended', async () => {
      const calculated = await shipped(calculation, 'hours times rate');
      await a.ship(shiftRule, 'a rule that posts the cost');
      const worked = randomUUID();
      assert.equal(
        await a.invoke('custom_shift_create', {
          recordId: worked,
          legalEntityId: COMPANY,
          relations: {},
          values: {
            [shift('name')]: 'Night',
            [shift('currency')]: 'CAD',
            [shift('day')]: '2026-12-12',
            [shift('hours')]: '4',
            [shift('rate')]: '8',
          },
        }),
        'saved',
      );
      const act = async (action: 'post' | 'undo') =>
        a.invoke(`custom_shift_action_${action}`, {
          recordId: worked,
          expectedRevision: (await a.read(worked, 'shift')).revision,
        });
      assert.equal(await act('post'), 'saved');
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
      assert.equal(await act('undo'), 'saved');
      assert.equal(await a.edit(worked, { hours: '5' }, 'shift'), 'saved');
      assert.deepEqual(await booked(worked), [
        'postingRule.post 3200',
        'postingRule.reverse 3200',
      ]);
    });
  }));
