/**
 * BOOKS-ASK-1: the months of a small company with jobs ("units"), shops and
 * kettles, all types a test makes, and its assistant's one way to read.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { kettle } from './books-ask-design.js';
import { UNIT_LINK } from './ledger-cost-object-fixture.js';
import {
  BILL_SHOP,
  JOURNAL_LINE_SHOP,
  LINE_SHOP,
  type MarksWorld,
} from './result-marks-world.js';

// The answers of a tool are read as a model reads them: by their names.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Bag = Record<string, any>;
const NS = 'northstar.app';

/** A session as the person of the page, and its one way to read. */
export function person(
  w: Pick<MarksWorld, 'app'>,
  company: string,
  more: Bag = {},
) {
  const session = new OperationsAgentSession({
    runtime: w.app,
    personHeaders: { cookie: 'northstar-demo-actor=manager' },
    companyId: company,
    approve: () => Promise.resolve(false),
    immediateEdits: [],
    ...more,
  });
  const query = async (
    queryId: string,
    asked: Bag = {},
    more: Bag = {},
  ): Promise<Bag> => {
    const { content, isError } = await session.call('erp_query', {
      queryId,
      arguments: asked,
      ...more,
    });
    assert.equal(isError, false, JSON.stringify(content));
    return content as Bag;
  };
  return { session, query };
}

/** The months of a small company, written into its books. */
export async function fill(w: MarksWorld) {
  const company = await w.company();
  for (const [code, kind, label] of [
    ['1010', 'cash', 'Bank'],
    ['4000', 'revenue', 'Sales'],
    ['5000', 'cost_of_sales', 'Steel'],
    ['5100', 'cost_of_sales', 'Paint'],
  ])
    await w.pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$6)',
      [...w.scope, company, code, `northstar.ledger:role.${kind!}`, label],
    );
  await w.pool.query(
    "UPDATE platform.ledger_accounts SET label='Repairs' WHERE company_id=$1 AND account_code='6000'",
    [company],
  );
  const [weir, moss, cairn] = [
    await w.job(company, 'Weir'),
    await w.job(company, 'Moss'),
    await w.job(company, 'Cairn'),
  ];
  const [north, south] = [
    await w.shop(company, 'North'),
    await w.shop(company, 'South'),
  ];
  const of = (job?: string, shop?: string) => ({
    ...(job && { [UNIT_LINK]: job }),
    ...(shop && { [JOURNAL_LINE_SHOP]: shop }),
  });
  const book = async (
    day: string,
    lines: Parameters<MarksWorld['journal']>[1],
  ) =>
    (
      await w.journal(
        company,
        lines,
        {},
        {
          date: day,
        },
      )
    ).post();
  await book('2025-04-10', [
    ['5000', 'debit', '1200', of(weir, north)],
    ['5000', 'debit', '300', of(moss, south)],
    ['1010', 'credit', '1500'],
  ]);
  await book('2025-04-20', [
    ['1010', 'debit', '5000'],
    ['4000', 'credit', '5000', of(undefined, north)],
  ]);
  await book('2025-05-06', [
    ['5000', 'debit', '2950.5', of(weir, north)],
    ['1010', 'credit', '2950.5'],
  ]);
  await book('2025-05-14', [
    ['5000', 'debit', '410.25', of(moss, south)],
    ['1010', 'credit', '410.25'],
  ]);
  await book('2025-05-21', [
    ['5000', 'debit', '99.99'],
    ['1010', 'credit', '99.99'],
  ]);
  await book('2025-05-28', [
    ['1010', 'debit', '7250'],
    ['4000', 'credit', '4250', of(undefined, north)],
    ['4000', 'credit', '3000', of(undefined, south)],
  ]);
  await book('2025-05-30', [
    ['5100', 'debit', '75.1', of(cairn)],
    ['1010', 'credit', '75.1'],
  ]);
  const bill = await w.document(
    'fee_note',
    company,
    '2025-05-15',
    [{ amount: '640', job: weir, links: { [LINE_SHOP]: north } }],
    undefined,
    undefined,
    { [BILL_SHOP]: north },
  );
  await bill.issue('640');
  for (const [name, metal, day, price] of [
    ['Kettle 1', 'copper', '2025-04-03', '120.1'],
    ['Kettle 2', 'copper', '2025-05-09', '210.2'],
    ['Kettle 3', 'tin', '2025-05-19', '80.05'],
    ['Kettle 4', 'tin', '2025-05-20', null],
  ] as const) {
    const made = await w.world.invoke('custom_kettle_create', {
      recordId: randomUUID(),
      legalEntityId: company,
      values: {
        [kettle('name')]: name,
        [kettle('metal')]: `${NS}:option.custom_kettle_metal_${metal}`,
        [kettle('sold_on')]: day,
        ...(price && { [kettle('price')]: price }),
      },
      relations: {},
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  }
  return { company, weir, moss, north, bill: bill.recordId };
}

/** Work done while nobody has one right, or one person alone has it not; then
 * it is given back. */
export const withoutRight =
  (w: Pick<MarksWorld, 'pool' | 'scope'>, person?: string) =>
  async (permission: string, work: () => Promise<void>): Promise<void> => {
    const [tenant] = w.scope;
    const turn = async (gone: boolean) => {
      await w.pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=${gone ? 'transaction_timestamp()' : 'NULL'}
          WHERE tenant_id=$1 AND permission_id=$2 AND ($3::uuid IS NULL OR role_id IN
            (SELECT role_id FROM platform.current_policy_memberships WHERE tenant_id=$1 AND principal_id=$3))`,
        [tenant, permission, person ?? null],
      );
      await w.pool.query(
        'UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE tenant_id=$1',
        [tenant],
      );
    };
    await turn(true);
    try {
      await work();
    } finally {
      await turn(false);
    }
  };
