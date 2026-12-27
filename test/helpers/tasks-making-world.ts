/**
 * TASKS-MAKING: the shop of `tasks-making-shop.ts`, live on a database by its
 * own drafts, and its people. Nora is the installed owner of the tests. Omar
 * and Priya are one other person who holds one role of the company at a time,
 * given and taken by the owner's signed decision. The month is a past one: the
 * clock of the program and of the books is moved to each day in turn.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { engineGrantsForDefinition } from '../../packages/canonical-model/src/capability-engine-grants.js';
import {
  roleChoiceGrants,
  type RoleChoice,
} from '../../packages/canonical-model/src/role-choices.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, type DemoActor } from '../agent/agent-world.js';
import { outcome } from './billing-drafts-world.js';
import { withEphemeralPostgres } from './postgres.js';
import {
  N,
  ZONE,
  at,
  field,
  relation,
  words,
  type Json,
} from './proof-world.js';
import { openBlank, type Blank } from './tasks-making-open.js';
import { managerIsOwner } from './daily-stock-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';
import { FINISH, PART, RECEIPT, SALE, SENT_BACK } from './tasks-making-shop.js';
import { ROLE_STEPS, ROLES } from './tasks-making-people.js';
import { normalized } from './three-in-one-setup.js';

const SHARED = ['party', 'party_role', 'item', 'location', 'legal_entity'];
const as = (actor: DemoActor) => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});
export const cents = (minor: unknown) => (Number(minor ?? 0) / 100).toFixed(2);
export const local = (operationId: string) =>
  operationId.split(':operation.')[1]!;
/** What a press is refused with, or 'done'. */
export const said = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: Error & { code?: string; lineRefusal?: { text: string } }) =>
      error.lineRefusal?.text ?? `${String(error.code ?? '')} ${error.message}`,
  );

const RealDate = Date;
/** The last month that is over and has a 30th day: a stock day is never ahead
 * of the real one, and the tasks end on day 29. */
const MONTH = (() => {
  const d = new RealDate();
  do d.setUTCDate(0);
  while (d.getUTCDate() < 30);
  return d.toISOString().slice(0, 7);
})();
/** Day n of the month, as a date. */
export const dayOf = (n: number) => `${MONTH}-${String(n).padStart(2, '0')}`;
/** The program's own "now", so many milliseconds beside the real one. */
let shift = 0;
class MovedDate extends RealDate {
  constructor(...given: unknown[]) {
    if (given.length === 0) super(RealDate.now() + shift);
    else super(...(given as [number]));
  }
  static override now() {
    return RealDate.now() + shift;
  }
}

async function open(w: Blank, scope: { t: string; e: string }) {
  const { app, pool, world } = w;
  const { runtime } = app;
  // Every "today" of the books, and the moment a cost joined stock, reads one
  // moved clock. Nothing else of the database is moved.
  await pool.query('CREATE TABLE public.month_shift(by interval NOT NULL)');
  await pool.query("INSERT INTO public.month_shift VALUES (interval '0')");
  await pool.query(
    'CREATE VIEW public.month_clock AS SELECT clock_timestamp()+by AS instant FROM public.month_shift',
  );
  await pool.query(
    'GRANT SELECT ON public.month_clock,public.month_shift TO PUBLIC',
  );
  const NOW = '(SELECT instant FROM public.month_clock)';
  const TODAY =
    /(?<=ledger_business_day\(\s*company\s*,\s*)(?:statement|clock)_timestamp\(\)/gu;
  const { rows: daily } = await pool.query<{ sql: string }>(
    `SELECT pg_get_functiondef(p.oid) AS sql FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
        AND p.prosrc ~ 'ledger_business_day\\(\\s*company\\s*,\\s*(statement|clock)_timestamp'`,
  );
  assert.ok(daily.length > 5, String(daily.length));
  for (const { sql } of daily) await pool.query(sql.replace(TODAY, NOW));
  const { rows: stamped } = await pool.query<{ sql: string }>(
    `SELECT pg_get_functiondef(p.oid) AS sql FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='north_star_internal' AND p.proname LIKE 'stock\\_%'
        AND p.prosrc ~ 'at:=date_trunc\\(''milliseconds'',clock_timestamp\\(\\)\\)'`,
  );
  assert.ok(stamped.length >= 4, String(stamped.length));
  for (const { sql } of stamped)
    await pool.query(
      sql.replaceAll(
        "at:=date_trunc('milliseconds',clock_timestamp())",
        `at:=date_trunc('milliseconds',${NOW})`,
      ),
    );
  let today = 0;
  /** Noon of day n, and from then on as fast as the real clock. */
  const day = async (n: number) => {
    assert.ok(n >= today, `day ${String(n)} is over`);
    if (n === today) return;
    today = n;
    shift = at(`${dayOf(n)}T12:00:00.000`) - RealDate.now();
    globalThis.Date = MovedDate as DateConstructor;
    await pool.query('UPDATE public.month_shift SET by=$1::interval', [
      `${String(shift)} milliseconds`,
    ]);
  };
  const date = () => dayOf(today);
  /** This moment by the company's own clock, to the millisecond. */
  const moment = () => {
    const now = new Date();
    return {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: `${now.toLocaleString('sv-SE', { timeZone: ZONE }).replace(' ', 'T')}.${String(now.getMilliseconds()).padStart(3, '0')}`,
    };
  };

  /** What one person presses and reads. */
  const person = (actor: DemoActor) => {
    const press = async (operation: string, input: Json) => {
      const done = await world.invoke(operation, input as never, { actor });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return done;
    };
    const tried = (operation: string, input: Json) =>
      outcome(world.invoke(operation, input as never, { actor }));
    const named = (type: string, kind: typeof field, given: Json) =>
      Object.fromEntries(
        Object.entries(given).map(([k, v]) => [kind(`${type}_${k}`), v]),
      );
    const create = async (
      type: string,
      values: Json,
      links: Record<string, string> = {},
    ) => {
      const recordId = randomUUID();
      await press(`${type}_create`, {
        recordId,
        ...(!SHARED.includes(type) && { legalEntityId: COMPANY }),
        values: named(type, field, values),
        relations: named(type, relation, links),
      });
      return recordId;
    };
    const { onRecord } = w;
    const edit = async (type: string, id: string, values: Json) =>
      press(`${type}_update`, {
        ...(await onRecord(type, id)),
        patch: named(type, field, values),
      });
    const move = async (type: string, id: string, action: string) =>
      press(`${type}_action_${action}`, await onRecord(type, id));
    const review = (operation: string, id: string, more?: Json) =>
      runtime.entry.run(as(actor), (view) =>
        runtime.operationGateway.prepareIssueConfirmation(
          view,
          `${N}operation.${operation}`,
          id,
          COMPANY,
          more as never,
        ),
      );
    /** Reviewed, and yes to the figures shown, as a page that posts does it. */
    const post = async (operation: string, id: string, more?: Json) => {
      const reviewed = await review(operation, id, more);
      const done = await runtime.entry.run(as(actor), (view) =>
        runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `${N}operation.${operation}`,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: randomUUID(),
          },
          runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return reviewed.review;
    };
    /** The record's own page: its address, and what it answers. */
    const urlOf = (type: string, id: string) => w.urlOf(type, id);
    const visit = async (url: URL, body?: Record<string, string>) => {
      const answer = await fetch(
        url,
        body
          ? {
              method: 'POST',
              headers: { ...as(actor).headers, origin: url.origin },
              body: new URLSearchParams(body),
              redirect: 'manual',
            }
          : as(actor),
      );
      return { status: answer.status, html: await answer.text() };
    };
    const page = async (type: string, id: string) =>
      words((await visit(urlOf(type, id))).html);
    const forms = (html: string) =>
      html
        .split('<form')
        .slice(1)
        .map((one) =>
          Object.fromEntries(
            [
              ...one
                .split('</form>')[0]!
                .matchAll(/name="([^"]+)"[^>]*?value="([^"]*)"/gu),
            ].map(([, name, value]) => [
              name!,
              value!.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
            ]),
          ),
        );
    /** "Review payment" and "Confirm payment application" on its page. */
    const pay = async (
      payment: string,
      id: string,
      document: string,
      amount: string,
    ) => {
      const url = urlOf(payment, id);
      url.searchParams.set('openBalances', '1');
      const shown = await visit(url);
      const offered = forms(shown.html).find(
        (one) => one.paymentAction === 'review',
      );
      assert.ok(offered, words(shown.html).slice(-900));
      const reviewed = await visit(url, {
        operationId: offered.operationId!,
        paymentAction: 'review',
        expectedRevision: offered.expectedRevision!,
        balanceTarget: document,
        balanceAmount: amount,
      });
      const confirm = forms(reviewed.html).find(
        (one) => one.paymentAction === 'apply',
      );
      assert.ok(confirm, words(reviewed.html).slice(-900));
      const done = await visit(url, confirm);
      assert.equal(done.status, 303, words(done.html).slice(-900));
    };
    /** A use of a payment taken back. */
    const unpay = async (payment: string, id: string) => {
      const url = urlOf(payment, id);
      url.searchParams.set('openBalances', 'applied');
      const offered = forms((await visit(url)).html).find(
        (one) => one.paymentAction === 'unapplyReview',
      );
      assert.ok(offered, 'no release is offered');
      const confirm = forms((await visit(url, offered)).html).find(
        (one) => one.paymentAction === 'unapply',
      );
      assert.ok(confirm, 'the release is not confirmed');
      assert.equal((await visit(url, confirm)).status, 303);
    };
    const voided = async (type: string, id: string) =>
      press(`${type}_action_void`, await onRecord(type, id, {}));
    /** Fill lines, its lines shown first. */
    const fill = async (type: string, link: string, id: string) => {
      const operation = `${type}_fill_${link}`;
      const shown = await runtime.entry.run(as(actor), (view) =>
        runtime.operationGateway.previewLineFill(
          view,
          `${N}operation.${operation}`,
          id,
        ),
      );
      await press(operation, (shown as unknown as { input: Json }).input);
    };
    return {
      actor,
      press,
      tried,
      create,
      edit,
      move,
      review,
      post,
      page,
      pay,
      unpay,
      voided,
      fill,
      onRecord,
      /** Asks somebody who may say yes; the answer goes to one request. */
      ask: async (type: string, id: string, action: string) => {
        const input = await onRecord(type, id);
        return runtime.entry.run(as(actor), (view) =>
          runtime.recordApprovals.submit(
            view,
            `${N}operation.${type}_action_${action}`,
            input as never,
            COMPANY,
          ),
        );
      },
      /** What waits for this person's yes. */
      waiting: () =>
        runtime.entry.run(as(actor), (view) =>
          runtime.recordApprovals.worklist(view),
        ),
      answer: (approval: string, yes: boolean, reason: string) =>
        runtime.entry.run(as(actor), (view) =>
          runtime.recordApprovals.decide(
            view,
            approval,
            yes ? 'APPROVED' : 'DECLINED',
            reason,
          ),
        ),
    };
  };
  const nora = person('manager');
  const other = person('buyer');

  // Tasks 1 to 3, the short way: the books from day 1, one cash account, the
  // owner's money, the goods, and the accounts of stock.
  await day(1);
  const company = (args: Json) => w.onRecord('legal_entity', COMPANY, args);
  await nora.press(
    'bookkeeping_books_start_set',
    await company({ date: dayOf(1), expectedPrior: '' }),
  );
  await nora.press(
    'bookkeeping_chart_setup',
    await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }),
  );
  for (const [code, kind, label] of [
    ['1590', 'accumulated_depreciation', 'Accumulated depreciation'],
    // As a second account of the kind "expense" every other bill is refused:
    // `ledger.ambiguousRole`. So it is one of the other expenses.
    ['6200', 'other_expense', 'Depreciation'],
  ] as const)
    await nora.press(
      'bookkeeping_account_put',
      await company({
        code,
        kind,
        label,
        active: 'yes',
        expectedLabel: '',
        expectedActive: '',
      }),
    );
  await nora.press(
    'bookkeeping_account_put',
    await company({
      code: '1000',
      kind: 'cash',
      label: 'Cash on hand',
      active: 'no',
      expectedLabel: 'Cash on hand',
      expectedActive: 'yes',
    }),
  );
  const principal = await runtime.entry.run(as('manager'), (view) =>
    Promise.resolve(view.principalId),
  );
  const realm = { tenantId: scope.t, environmentId: scope.e };
  const account = async (code: string) => {
    const { rows } = await pool.query<{ id: string; name: string }>(
      'SELECT account_id::text AS id, label AS name FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2',
      [COMPANY, code],
    );
    return { accountId: rows[0]!.id, code, name: rows[0]!.name };
  };
  const stockAccounts = async (operation: string, cost?: string) =>
    nora.press(
      'bookkeeping_stock_setup',
      await company({
        operationId: `${N}operation.${operation}`,
        inventoryAccount: JSON.stringify(await account('1200')),
        clearingAccount: JSON.stringify(await account('2400')),
        ...(cost && {
          costOfSalesAccount: JSON.stringify(await account(cost)),
        }),
        permanent: 'yes',
      }),
    );
  for (const [operation, cost] of [
    [`${RECEIPT}_action_receive_stock`],
    [`${SENT_BACK}_action_move_goods`],
    [`${PART}_stock_slip_take`, '5000'],
    [`${PART}_stock_return_put_back`, '5000'],
    [`${SALE}_lines_stock_slip_take`, '5000'],
    [`${SALE}_lines_stock_return_put_back`, '5000'],
    [local(FINISH.finish)],
    [local(FINISH.undoFinish)],
  ] as const)
    await stockAccounts(operation, cost);
  // The owner's switch for serial numbers, as its page writes it.
  await switchStockTracking(
    pool,
    realm,
    await seatStaffAccount(pool, realm, 'staff-owner'),
    COMPANY,
  );
  const place = await nora.create('location', {
    code: 'STORE',
    name: 'Main store',
    type: `${N}option.warehouse`,
  });
  let goods = 0;
  const item = (name: string, more: Json = {}) =>
    nora.create('item', {
      sku: `G-${String((goods += 1))}`,
      name,
      base_unit: 'EA',
      ...more,
    });
  let parties = 0;
  const party = (name: string) =>
    nora.create('party', { number: `C-${String((parties += 1))}`, name });

  const scoped = async <R extends object>(sql: string, given: unknown[]) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [scope.t, scope.e, principal],
      );
      return (await db.query<R>(sql, given)).rows;
    } finally {
      await db.query('ROLLBACK');
      db.release();
    }
  };
  /** Pieces of an item, and what they are worth. */
  const shelf = async (id: string) => {
    const [row] = await scoped<{ units: string; value: string }>(
      'SELECT trim_scale(units)::text AS units, minor::text AS value FROM north_star_internal.stock_cost_pool($1,$2)',
      [COMPANY, id],
    );
    return `${row?.units ?? '0'} / ${cents(row?.value)}`;
  };
  /** What each account holds, debit less credit; empty ones left out. */
  const books = async () => {
    const { rows } = await pool.query<{ code: string; net: string }>(
      `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 GROUP BY 1 ORDER BY 1`,
      [COMPANY],
    );
    assert.equal(
      rows.reduce((sum, { net }) => sum + Number(net), 0),
      0,
      'the books are not even',
    );
    return Object.fromEntries(
      rows
        .filter(({ net }) => Number(net) !== 0)
        .map(({ code, net }) => [code, cents(net)]),
    );
  };
  /** The entries posted since, each as `day: account amount, ...`. */
  const entries = async () => {
    const { rows } = await pool.query<{ entry: string }>(
      `SELECT to_char(x.accounting_date,'FMDD')||': '||string_agg(a.account_code||' '||
                to_char((CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)/100.0,'FM999990.00'), ', ' ORDER BY l.line_number) AS entry
         FROM platform.ledger_lines l
         JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 GROUP BY x.entry_id,x.accounting_date,x.entry_number ORDER BY x.entry_number`,
      [COMPANY],
    );
    return rows.map(({ entry }) => entry);
  };
  /** "Stock by item", as the owner reads it: its row of one item. */
  const stockRow = async (id: string): Promise<Record<string, string>> => {
    const url = new URL('/', app.baseUrl);
    url.searchParams.set('surface', `${N}surface.item_stock_list`);
    url.searchParams.set(
      `${N}parameter.item_stock_list_legal_entity_scope`,
      COMPANY,
    );
    const html = await (await fetch(url, as('manager'))).text();
    const cells = (row: string) =>
      [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gu)].map(([, cell]) =>
        words(cell!).trim(),
      );
    const rows = html.match(/<tr[\s\S]*?<\/tr>/gu) ?? [];
    const sku = String(
      (await world.read('item', id)).values[field('item_sku')],
    );
    const row = rows.map(cells).find(([first]) => first === sku);
    assert.ok(row, words(html).slice(0, 600));
    return Object.fromEntries(
      cells(rows[0]!).map((head, k) => [
        head.replace(/ [↑↕↓].*$/u, ''),
        row[k]!,
      ]),
    );
  };
  /** The lines of a record, in the order of their numbers. */
  const lines = async (type: string, parent: string) => {
    const numberOf = ({ values }: { values: Json }) =>
      Number(values[field(`${type}_lines_line_number`)]);
    return [
      ...(await world.list(`${N}query.${type}_lines_list`, {
        parentScope: {
          recordId: parent,
          relationId: relation(`${type}_lines_parent`),
        },
      })),
    ].sort((a, b) => numberOf(a) - numberOf(b));
  };
  const value = async (type: string, id: string, name: string) => {
    const { values } = await world.read(type, id);
    const key = Object.keys(values).find((one) =>
      one.endsWith(`.${type}_${name}`),
    );
    return key === undefined ? undefined : (values[key] ?? null);
  };
  return {
    ...w,
    scope,
    principal,
    nora,
    other,
    day,
    date,
    moment,
    account,
    item,
    party,
    place,
    scoped,
    company: COMPANY,
    shelf,
    stockRow,
    books,
    entries,
    lines,
    value,
    all: (type: string) => world.list(`${N}query.${type}_list`),
    state: w.state,
  };
}
type Opened = Awaited<ReturnType<typeof open>>;
export type Shop = Opened & {
  /** The other person holds this role of the company and no other. */
  readonly works: (role: string) => Promise<void>;
};

/** What every role that is given to somebody lets them do: open the program. */
const SIGNED_IN = [
  'legal-entity-read-scope',
  'semantic-operation-boundary',
  'semantic-query-boundary',
].map((one) => `northstar.runtime:permission.${one}`);

/** "Names of shared records", ticked on both roles. */
const SHARED_NAMES = [
  'northstar.runtime:permission.shared_names_read',
  'northstar.runtime:scope.shared-names',
] as const;

/**
 * The roles of the company, given to the other person one at a time. Each is
 * taken by the form of a role as it stands; it is written as rows and not made
 * live, because each would be a change of its own, approved as long as half of
 * the company (as in PROOF-3). The rights of the books that go with a right of
 * the program are worked out by the function a live role uses.
 */
async function givesRoles(w: Blank, scope: { t: string; e: string }) {
  const { pool } = w;
  const definition = normalized(w.authored);
  const buyer = await w.app.runtime.entry.run(as('buyer'), (view) =>
    Promise.resolve(view.principalId),
  );
  for (const step of ROLE_STEPS) assert.ok(step.draft(w.authored), step.name);
  const taken = () =>
    pool.query(
      `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
      [scope.t, scope.e, buyer],
    );
  await taken();
  let has = '';
  return async (name: string) => {
    if (has === name) return;
    has = name;
    const {
      permissions,
      ticks = [],
    }: {
      readonly permissions: readonly string[];
      readonly ticks?: readonly RoleChoice[];
    } = ROLES.find((one) => one.name === name)!;
    const { rows } = await pool.query<{ role: string }>(
      `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
       VALUES($1,$2,gen_random_uuid(),'tasks-making-'||gen_random_uuid()) RETURNING role_id::text AS role`,
      [scope.t, scope.e],
    );
    const role = rows[0]!.role;
    const { rowCount } = await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT tenant_id,environment_id,$3::uuid,permission_id,resource_id
         FROM platform.current_policy_permission_grants
        WHERE (tenant_id,environment_id)=($1,$2) AND permission_id = ANY($4) AND revoked_at IS NULL`,
      [scope.t, scope.e, role, [...permissions, ...SIGNED_IN]],
    );
    assert.equal(rowCount, permissions.length + SIGNED_IN.length, name);
    for (const [permission, resource] of [
      ...engineGrantsForDefinition(definition as never, new Set(permissions)),
      ...roleChoiceGrants(definition, {
        applicationPermissions: permissions,
        choices: ticks,
      }),
      SHARED_NAMES,
    ])
      await pool.query(
        'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
        [scope.t, scope.e, role, permission, resource],
      );
    await taken();
    await pool.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
      [scope.t, scope.e, buyer, role, COMPANY],
    );
  };
}

export const withShop = (slug: string, run: (shop: Shop) => Promise<void>) =>
  withEphemeralPostgres(
    slug,
    async (database) => {
      const { close, ...world } = await openBlank(database, slug);
      const { pool } = database;
      try {
        const scope = await world.app.runtime.entry.run(as('manager'), (view) =>
          Promise.resolve({ t: view.tenantId, e: view.environmentId }),
        );
        // Nora has the owner's seat, with the rights its own function gives it.
        const realm = { tenantId: scope.t, environmentId: scope.e };
        await managerIsOwner(world, pool, realm);
        await pool.query(
          'SELECT north_star_internal.staff_owner_seat_sync($1,$2)',
          [scope.t, scope.e],
        );
        const works = await givesRoles(world, scope);
        await run({ ...(await open(world, scope)), works });
      } finally {
        globalThis.Date = RealDate;
        await close();
      }
    },
    { dataSizeMegabytes: 2048 },
  );
