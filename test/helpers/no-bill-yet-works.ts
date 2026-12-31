/**
 * ACCRUE-1: finished outside work, its supplier and the bill that names it, all
 * types a test makes, and what a person does with them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { BILLS, lastDayIn, type noBillYetWorld } from './no-bill-yet-world.js';
import { setClosedThroughAsOwner } from './ledger-closed-through-fixture.js';
import type { MarksWorld } from './result-marks-world.js';

const NS = 'northstar.app';
export const WORK = `${NS}:entity.custom_glaze_job`;
export const NOTE = `${NS}:entity.custom_fee_note`;
export const glaze = (local: string) => `${NS}:field.custom_glaze_job_${local}`;
export const note = (local: string) => `${NS}:field.custom_fee_note_${local}`;
export const NAMES = `${NS}:relation.custom_fee_note_lines_glaze_job`;
export const DONE_BY = `${NS}:relation.custom_glaze_job_done_by`;
export const BILLED = `${NS}:field.custom_fee_note_lines_hours_billed`;
export const DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Glaze job',
    companyOwnership: 'entityOwned',
    fields: [
      { type: 'text', label: 'Name' },
      { type: 'date', label: 'Finished on' },
      { type: 'decimal', label: 'Hours', scale: 2 },
      {
        type: 'money',
        label: 'Rate',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: WORK,
    initial: 'Planned',
    states: ['Planned', 'Done', 'Dropped'].map((label) => ({ label })),
    transitions: [
      { label: 'Finish', from: 'Planned', to: 'Done' },
      { label: 'Drop', from: 'Done', to: 'Dropped', cancels: true },
    ],
  },
  {
    kind: 'addLink',
    entity: WORK,
    label: 'Done by',
    target: `${NS}:entity.custom_account`,
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.custom_fee_note_lines`,
    label: 'Glaze job',
    target: WORK,
  },
  {
    kind: 'addField',
    entity: NOTE,
    field: { type: 'date', label: 'From day' },
  },
  { kind: 'addField', entity: NOTE, field: { type: 'date', label: 'To day' } },
  {
    kind: 'addField',
    entity: `${NS}:entity.custom_fee_note_lines`,
    field: { type: 'decimal', label: 'Hours billed', scale: 2 },
  },
];
export const RULES = [
  BILLS,
  {
    kind: 'declareNoBillYet',
    label: 'Outside work',
    entity: WORK,
    day: glaze('finished_on'),
    party: DONE_BY,
    quantity: glaze('hours'),
    price: glaze('rate'),
    billed: NAMES,
    billedQuantity: BILLED,
    // Dropped is called off: naming it makes nothing owed.
    stages: ['done', 'dropped'].map(
      (stage) => `${NS}:state.custom_glaze_job_${stage}`,
    ),
  },
  {
    kind: 'declareNoBillYet',
    label: 'Bills by their days',
    entity: NOTE,
    firstDay: note('from_day'),
    lastDay: note('to_day'),
  },
];

export function worksWorld(
  w: MarksWorld,
  x: Awaited<ReturnType<typeof noBillYetWorld>>,
) {
  const open = async (since = -1) => {
    const company = await w.company();
    await w.pool.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       VALUES ($1,$2,$3,gen_random_uuid(),'2300','northstar.ledger:role.accrued_liability',true,'Costs owed')`,
      [...w.scope, company],
    );
    await setClosedThroughAsOwner(
      w.pool,
      'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
      [company, lastDayIn(since - 1)],
    );
    return company;
  };
  const work = async (
    company: string,
    day: string | null,
    hours = '12',
    moves: readonly ('finish' | 'drop')[] = ['finish'],
  ) => {
    const recordId = randomUUID();
    const made = await w.world.invoke('custom_glaze_job_create', {
      recordId,
      legalEntityId: company,
      values: {
        [glaze('name')]: 'Blue tiles',
        ...(day && { [glaze('finished_on')]: day }),
        [glaze('hours')]: hours,
        [glaze('rate')]: '95',
      },
      relations: { [DONE_BY]: w.party },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    for (const [i, move] of moves.entries()) {
      const moved = await w.world.invoke(`custom_glaze_job_action_${move}`, {
        recordId,
        expectedRevision: i + 1,
      });
      assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
    }
    return recordId;
  };
  const named = async (
    company: string,
    day: string,
    amount: string,
    job: string,
  ) =>
    (
      await w.document('fee_note', company, day, [
        { amount, links: { [NAMES]: job } },
      ])
    ).issue(amount);
  /** A paper of the supplier whose line names the work; `more`: its own fields. */
  const paper = (
    company: string,
    day: string,
    amount: string,
    job: string,
    more: Readonly<Record<string, string>> = {},
    hours?: string,
  ) =>
    w.document(
      'fee_note',
      company,
      day,
      [
        {
          amount,
          links: { [NAMES]: job },
          ...(hours !== undefined && { values: { [BILLED]: hours } }),
        },
      ],
      undefined,
      undefined,
      {},
      more,
    );
  /** A paper that says its days, in the books. */
  const stated = async (
    company: string,
    day: string,
    amount: string,
    from: string,
    to: string,
  ) => {
    const one = await w.document(
      'fee_note',
      company,
      day,
      [{ amount }],
      undefined,
      undefined,
      {},
      { [note('from_day')]: from, [note('to_day')]: to },
    );
    await one.issue(amount);
    return one;
  };
  const drafted = async (company: string, answers = {}) => {
    const { rowId } = await x.rowAt(company, 'missing');
    const done = await x
      .press(company, rowId, 'draftNoBillYet')
      .done({ account: '2300', ...answers });
    assert.equal(done.kind, 'done', JSON.stringify(done));
    return (done as { made: readonly { recordId: string }[] }).made[0]!
      .recordId;
  };

  return { open, work, named, paper, stated, drafted };
}
