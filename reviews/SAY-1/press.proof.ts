/** READ-SAY-1: what the check said of the eight designs, and what I found in the
 * engine beside it, pressed on PostgreSQL. It tells what was said and asserts
 * nothing: `ONLY=W1 node --import tsx --test reviews/SAY-1/press.proof.ts`. */
import test, { type TestContext } from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { accountFor } from '../../packages/canonical-model/src/config-blocks-papers.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { randomUUID } from 'node:crypto';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../../test/agent/agent-world.js';
import {
  hireRelease,
  type Row,
} from '../../test/helpers/company-rule-fixture.js';
import {
  designOf,
  field,
  id,
  operation,
} from '../../test/helpers/config-made-up.js';
import { goodsBillsDesign } from '../../test/helpers/config-goods-bills.js';
import {
  booksOf,
  goodsOf,
  papersOf,
} from '../../test/helpers/config-papers-world.js';
import {
  eachLineSays,
  kindOfAccount,
  wickGoods,
  wickPapers,
} from '../../test/helpers/config-papers.js';
import { pressWay, sayWay } from '../../test/helpers/config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
} from '../../test/helpers/config-world.js';
import { setUpOtherCurrencies } from '../../test/helpers/other-currency.js';
import { DESIGNS } from './designs.js';

const DAY = '2026-06-01';
const BILL = { values: { document_date: DAY }, amounts: ['5', '2.5'] };
const PAID = { values: { document_date: DAY, amount: '3' } };
const KINDS = [
  'expense',
  'payable',
  'cash',
  'revenue',
  'receivable',
  'undeposited_funds',
];
const TODAY = () => new Date().toISOString().slice(0, 10);
const COMPANY_SAYS = {
  companies: [
    {
      name: 'north',
      settings: { books: 'begun', stockInBooks: 'no' },
      setUp: [
        'businessCalendar',
        ...KINDS.map((one) => accountFor(kindOfAccount(one))),
      ],
    },
  ],
};
interface Desk {
  t: TestContext;
  world: ConfigWorld;
  driver: ConfigDriver;
  papers: ReturnType<typeof papersOf>;
  books: ReturnType<typeof booksOf>;
  say: (what: string, said: string) => string;
  begin: () => Promise<void>;
  ways: () => Promise<void>;
}
const at = (
  name: string,
  design: () => Row,
  work: (desk: Desk) => Promise<void>,
) =>
  test(
    name,
    {
      timeout: 500_000,
      skip: !(process.env.ONLY ?? name).split(',').includes(name),
    },
    async (t) => {
      const made = design();
      const report = checkConfig(made, COMPANY_SAYS);
      await withConfigWorld(
        `read-say-${name.toLowerCase()}`,
        made,
        hireRelease(made),
        async (world) => {
          const driver = new ConfigDriver(world, made, report, true);
          const books = booksOf(world);
          const say = (what: string, said: string) => {
            t.diagnostic(`${name} | ${what} | ${said.slice(0, 420)}`);
            return said;
          };
          await work({
            ...{
              t,
              world,
              driver,
              books,
              say,
              papers: papersOf(world, driver),
            },
            begin: async () => {
              await books.start('2026-01-01');
              for (const one of KINDS) await books.account(one);
            },
            ways: async () => {
              const own = [...report.ways].flatMap(([one, all]) =>
                one.includes('custom_') ? all : [],
              );
              let went = 0;
              for (const way of own) {
                const said = await pressWay(world, driver, way);
                if (said) say(`way ${sayWay(way)}`, said);
                else went += 1;
              }
              say('ways that went', `${String(went)} of ${String(own.length)}`);
            },
          });
        },
      );
    },
  );
const jobRow = { part: 'A wick', amount: '5', done_on: DAY };
/** A job billed by its button, with the day on its bill. */
const billedJob = async ({ papers, say }: Desk, before: readonly string[]) => {
  const { id: job } = await papers.job('wick_jobs', { rows: [jobRow] });
  for (const act of before)
    say(`job: ${act}`, await papers.act('wick_jobs', `action_${act}`, job));
  const bill = await papers.madeBy('job_bills', async () => {
    say('Bill it', await papers.act('wick_jobs', 'job_bills_generate', job));
  });
  say(
    'its day',
    await papers.act('job_bills', 'update', bill, { document_date: DAY }),
  );
  return { job, bill };
};

at('R1', DESIGNS.R1!, async (desk) => {
  await desk.begin();
  await desk.ways();
  const { bill } = await billedJob(desk, ['finish']);
  desk.say(
    'Issue, the job is Done',
    await desk.papers.press('job_bills', 'issue', bill),
  );
});
at('W1', DESIGNS.W1!, async (desk) => {
  await desk.begin();
  await desk.ways();
  const { job, bill } = await billedJob(desk, ['finish', 'close']);
  const { say, papers } = desk;
  say(
    'Issue, the job is Closed',
    await papers.press('job_bills', 'issue', bill),
  );
  say(
    '“Bill it” once more, as the check advises',
    await papers.act('wick_jobs', 'job_bills_generate', job),
  );
  say('Issue after that', await papers.press('job_bills', 'issue', bill));
});
at('R2', DESIGNS.R2!, async (desk) => {
  const { papers, say, books } = desk;
  // Part 5, the first fault.
  const old = await papers.paper('oil_bills', BILL);
  say(
    'Issue before the books begin',
    await papers.press('oil_bills', 'issue', old),
  );
  const early = await papers.paper('oil_paid', PAID);
  say(
    'money before the books begin',
    await papers.press('oil_paid', 'issue', early),
  );
  await desk.begin();
  say(
    'Void of the old bill afterwards',
    await papers.press('oil_bills', 'void', old),
  );
  const later = await papers.paper('oil_paid', PAID);
  say(
    'money issued afterwards',
    await papers.press('oil_paid', 'issue', later),
  );
  say(
    'later money used on the old bill',
    (await papers.use('oil_uses', later, old, '1')).said,
  );
  say(
    'old money used on the old bill',
    (await papers.use('oil_uses', early, old, '1')).said,
  );
  const [line] = await papers.linesOf('oil_bills', old);
  const credit = await papers.credit('oil_credits', old, [[line!, '5']], {
    document_date: DAY,
  });
  say(
    'a credit of the old bill',
    await papers.press('oil_credits', 'issue', credit),
  );
  await books.trusted([
    'UPDATE platform.ledger_companies SET books_start = books_start WHERE company_id = $1',
    [COMPANY],
  ]);
  await desk.ways();
});
at('R4', DESIGNS.R4!, async (desk) => {
  await desk.begin();
  await desk.ways();
  const bill = await desk.papers.paper('wick_bills', BILL);
  desk.say(
    'Issue without its yes',
    await desk.papers.press('wick_bills', 'issue', bill),
  );
});
at('W3C', DESIGNS.W3C!, async (desk) => {
  const { papers, say, world, driver } = desk;
  await desk.begin();
  const bill = await papers.paper('wick_bills', BILL);
  say('Issue without a yes', await papers.press('wick_bills', 'issue', bill));
  const { revision } = await world.world.read('custom_wick_bills', bill);
  const { recordApprovals } = world.runtime;
  const actId = operation('wick_bills_action_issue');
  const asked = await driver
    .owner()((view) =>
      recordApprovals.submit(
        view,
        actId,
        { recordId: bill, expectedRevision: revision },
        COMPANY,
      ),
    )
    .catch((error: unknown) => `not asked: ${(error as Error).message}`);
  say('a yes is asked for', asked);
  for (const who of ['the owner', 'somebody with the role “Checker”'])
    say(
      `the yes of ${who}`,
      await world.people.get(who)!((view) =>
        recordApprovals.decide(view, asked, 'APPROVED', 'I looked at it'),
      ).catch((error: unknown) => (error as Error).message),
    );
});
at('W4', DESIGNS.W4!, async (desk) => {
  const { papers, say } = desk;
  await desk.begin();
  await desk.ways();
  const out = await papers.paper('oil_paid', {
    values: { document_date: DAY, amount: '-3' },
  });
  say('Issue of -3', await papers.press('oil_paid', 'issue', out));
  say(
    'a payment of 3 is made',
    await papers.paper('oil_paid', PAID).then(
      () => 'succeeded',
      (error: unknown) => (error as Error).message.split('\n')[0]!,
    ),
  );
});

/** Goods at a cost, ready to be received. */
const ready = async (
  { papers }: Desk,
  line: Record<string, string> = {},
  ware = randomUUID().slice(0, 8),
) => {
  const { recordId: order } = await papers.create(
    operation('wick_orders_create'),
    {
      [field('wick_orders_name')]: 'An order',
    },
  );
  const item = await papers.common('item', {
    sku: ware,
    name: 'A ware',
    base_unit: 'ea',
  });
  const place = await papers.common('location', {
    ...{ code: ware, name: 'A place', type: 'northstar.app:option.warehouse' },
  });
  const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const arrival = await papers.arrival(
    order,
    place,
    day,
    [[item, { unit_cost: '3', ...line }]],
    { currency: 'CAD' },
  );
  await papers.act('wick_arrivals', 'action_mark_ready', arrival);
  return arrival;
};
const receiveAs = async (
  { world, driver }: Desk,
  who: string,
  arrival: string,
) => {
  const { revision } = await world.world.read('custom_wick_arrivals', arrival);
  return driver.invoke(
    world.people.get(who)!,
    operation('wick_arrivals_action_receive_stock'),
    { recordId: arrival, expectedRevision: revision, arguments: {} },
    false,
  );
};
const KEEPER = 'somebody with the role “Keeper”';
for (const name of ['R3', 'W2'])
  at(name, DESIGNS[name]!, async (desk) => {
    await desk.begin();
    const { say } = desk;
    if (name === 'R3') await desk.ways();
    say(
      'the keeper receives',
      await receiveAs(desk, KEEPER, await ready(desk)),
    );
    say(
      'the owner receives',
      await receiveAs(desk, 'the owner', await ready(desk)),
    );
  });
at(
  'GOODS',
  () => designOf([...wickGoods(true)]),
  async (desk) => {
    const { say, books } = desk;
    await books.trusted(
      ['SET LOCAL session_replication_role = replica', []],
      [
        `UPDATE north_star_module.${physicalNameFor('table', id('entity.legal_entity'))}
          SET ${physicalNameFor('column', id('field.legal_entity_status'))} = $2 WHERE record_id = $1`,
        [COMPANY, id('option.legal_entity_status_inactive')],
      ],
    );
    say(
      'the company is not active any more',
      await receiveAs(desk, 'the owner', await ready(desk)),
    );
  },
);

/** Issue with the bank account it goes to, and what the bank shows. */
const issueTo = async (
  { world, driver }: Desk,
  type: string,
  recordId: string,
  account?: string,
  moved?: string,
) => {
  const { runtime } = world;
  const operationId = operation(`${type}_action_issue`);
  return driver
    .owner()(async (view) => {
      parsePinnedOperationCatalog(view.projections.operation.payload);
      const issue = () =>
        runtime.operationMediation.issueInvocation(view, 'UI', COMPANY);
      issue();
      const made = await runtime.operationGateway.prepareIssueConfirmation(
        ...([view, operationId, recordId, COMPANY] as const),
        ...([undefined, account, true, undefined, undefined, moved] as const),
      );
      const { outcome } = await runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: made.review.input as ImmutableJsonValue,
          idempotencyKey: randomUUID(),
          confirmationGrant: made.grant,
        },
        issue(),
      );
      return String(outcome);
    })
    .catch(
      (error: unknown) =>
        `${String((error as { code?: string }).code)}: ${(error as Error).message}`,
    );
};
at(
  'MONEY',
  () => designOf(wickPapers()),
  async (desk) => {
    const { papers, say, books, world } = desk;
    await books.start('2026-01-01');
    for (const one of ['revenue', 'receivable', 'undeposited_funds'])
      await books.account(one);
    await books.account('cash', '1000');
    await books.home('CAD');
    const client = await world.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('north_star.tenant_id',tenant_id::text,true),set_config('north_star.environment_id',environment_id::text,true)
         FROM platform.ledger_companies WHERE company_id=$1`,
        [COMPANY],
      );
      await setUpOtherCurrencies(client, COMPANY, {
        USD: [
          [DAY, '1.3'],
          ['2026-06-03', '1.4'],
          [TODAY(), '1.4'],
        ],
      });
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const dollars = (document_date: string) => ({
      document_date,
      currency: 'USD',
    });
    const bill = await papers.paper('wick_bills', {
      values: dollars(DAY),
      amounts: ['5'],
    });
    say('a bill in dollars', await papers.press('wick_bills', 'issue', bill));
    const money = await papers.paper('wick_money', {
      values: { ...dollars('2026-06-03'), amount: '3' },
    });
    say('money in dollars', await papers.press('wick_money', 'issue', money));
    const { said, recordId } = await papers.use('wick_uses', money, bill, '3');
    say('it is used', said);
    // One account for cash in the money of the books: the check asks for no more.
    const direct = await papers.paper('wick_bank', {
      values: { ...dollars('2026-06-03'), amount: '2' },
    });
    say(
      'dollars to the one bank account',
      await issueTo(desk, 'wick_bank', direct),
    );
    const [cash] = await books.trusted([
      "SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='1000'",
      [COMPANY],
    ]);
    say(
      'and that account is said, with what the bank shows',
      await issueTo(desk, 'wick_bank', direct, String(cash!.id), '2.80'),
    );
    await books.account('currency_clearing');
    say(
      'and an account in between is there',
      await issueTo(desk, 'wick_bank', direct, String(cash!.id), '2.80'),
    );
    // Money that the bank statement shows, matched to its line.
    const home = await papers.paper('wick_bank', PAID);
    say(
      'home money to the bank',
      await papers.press('wick_bank', 'issue', home),
    );
    await books.trusted(
      ['SET LOCAL session_replication_role = replica', []],
      [
        `INSERT INTO platform.bank_reconciliation_matches (tenant_id,environment_id,company_id,match_set,line_id,entry_id,entry_line,amount,invocation_id)
       SELECT x.tenant_id,x.environment_id,x.company_id,gen_random_uuid(),gen_random_uuid(),x.entry_id,l.line_number,l.amount,gen_random_uuid()
         FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
        WHERE x.record_id=$1 AND l.side='D'`,
        [home],
      ],
    );
    say(
      'Void of money that is matched to the bank statement',
      await papers.press('wick_bank', 'void', home),
    );
    await books.trusted(
      ['SET LOCAL session_replication_role = replica', []],
      [
        'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
        [COMPANY, TODAY()],
      ],
    );
    say(
      'money in dollars is taken off, the books closed through today',
      await papers.takeOff('wick_uses', money, recordId),
    );
  },
);
at(
  'RESERVED',
  () =>
    designOf(
      eachLineSays(
        wickPapers().filter(
          (one) => !JSON.stringify(one).includes('wick_bank'),
        ),
      ),
    ),
  async (desk) => {
    const { papers, say, books } = desk;
    await books.start('2026-01-01');
    await books.account('receivable');
    await books.account('other_income', '7000');
    await books.account('other_income', '7100');
    await books.trusted(
      ['SET LOCAL session_replication_role = replica', []],
      [
        `INSERT INTO platform.ledger_intercompany_accounts (tenant_id,environment_id,company_id,counterparty_company_id,due_from_account_id,due_to_account_id,designated_by,invocation_id)
         SELECT :scope,$1,gen_random_uuid(),min(account_id::text) FILTER (WHERE account_code='7000')::uuid,min(account_id::text) FILTER (WHERE account_code='7100')::uuid,gen_random_uuid(),gen_random_uuid()
           FROM platform.ledger_accounts WHERE company_id=$1`,
        [COMPANY],
      ],
    );
    const bill = await papers.paper('wick_bills', {
      ...BILL,
      line: {
        posting_role: kindOfAccount('other_income'),
        account_number: '7000',
      },
    });
    say(
      'an account that is kept for another company',
      await papers.press('wick_bills', 'issue', bill),
    );
  },
);
at(
  'FAULTS',
  () => goodsBillsDesign(true),
  async (desk) => {
    const { papers, say, books } = desk;
    const day = (back: number) =>
      new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
    const ware = await papers.common('item', {
      sku: 'P1',
      name: 'A ware',
      base_unit: 'ea',
    });
    const place = await papers.common('location', {
      ...{
        code: 'W1',
        name: 'A place',
        type: 'northstar.app:option.warehouse',
      },
    });
    const goods = goodsOf(papers, place);
    const seller = await goods.seller();
    const came = await goods.came(seller, ware, day(3));
    await books.start('2026-01-01');
    await books.account('expense');
    await books.account('payable');
    for (const [what, more] of [
      ['the delivery is billed', {}],
      ['the same delivery once more', {}],
      ['and at nine for each', { price: '9', amount: '18' }],
    ] as const)
      say(
        what,
        await papers.press(
          'oil_bills',
          'issue',
          await goods.bill(seller, day(1), came, more),
        ),
      );
    const back = await goods.back(
      'oil_returned',
      came.arrival,
      `${day(2)}T10:00`,
      [[came.came, came.asked, '1']],
    );
    await papers.act('oil_returned', 'action_mark_ready', back.id);
    say(
      'one goes back',
      await papers.press('oil_returned', 'move_goods', back.id),
    );
    const again = await goods.back('oil_again', back.id, `${day(1)}T10:00`, [
      [back.lines[0]!, came.asked, '1'],
    ]);
    await papers.act('oil_again', 'action_mark_ready', again.id);
    say(
      'it is taken in again',
      await papers.press('oil_again', 'move_goods', again.id),
    );
    const next = await goods.came(seller, ware, day(1), true, came);
    say(
      'what a person can do: one more arrival of the same order',
      next.arrival ? 'succeeded' : 'no',
    );
  },
);
