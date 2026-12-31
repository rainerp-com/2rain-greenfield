/**
 * INTERCO-BILL-1: two companies of one owner, a repair shop and a rental
 * company, with their books, their customers and suppliers, and the engine as an
 * action, a list or a form of the blocks asks it (RULE ZERO: it has no page). The
 * trades are words of the tests only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  ownBillStopWords,
  paperDifferences,
} from '../../packages/canonical-model/src/own-company-bills.js';
import {
  MOST_OWN_LINES,
  type OwnBillDraft,
  type OwnBillPress,
} from '../../packages/postgres-provider/src/own-company-bills.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  parsePinnedOperationCatalog,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import { engineForm, engineHttp, placedButton } from './engine-press.js';
import {
  NS,
  today,
  withMonthlyBooks,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';
import {
  BILL,
  CREDIT,
  INVOICE,
  ownBillsDesign,
} from './own-company-bills-design.js';

export { today } from './monthly-books-world.js';
export * from './own-company-bills-design.js';

const id = (kind: string, local: string) => `${NS}:${kind}.${local}`;
export type OwnBillsWorld = Awaited<ReturnType<typeof ownWorld>>;

export const withOwnBills = (
  slug: string,
  run: (w: OwnBillsWorld) => Promise<void>,
  /** What this company added besides. */
  more: readonly Record<string, unknown>[] = [],
) =>
  withMonthlyBooks(
    slug,
    [...ownBillsDesign().changes.map((c) => c.patch), ...more] as never,
    async (w) => run(await ownWorld(w)),
  );

async function ownWorld(w: MonthlyBooksWorld) {
  const { world, pool, app } = w;
  /** The shop is the company the world starts with. */
  const shop: string = COMPANY;
  const rental = randomUUID();
  const succeeded = async (local: string, input: object) => {
    const done = await world.invoke(local, input as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  const company = (recordId: string, name: string) =>
    succeeded('legal_entity_create', {
      recordId,
      relations: {},
      values: {
        // The app calls a company by its code.
        [id('field', 'legal_entity_code')]: name,
        [id('field', 'legal_entity_name')]: name,
        [id('field', 'legal_entity_is_default')]: false,
        [id('field', 'legal_entity_status')]: id(
          'option',
          'legal_entity_status_active',
        ),
      },
    });
  await company(rental, 'Quayside Rentals');
  await w.openBooks(rental);
  const master = w.table(id('entity', 'legal_entity'));
  const { rows: names } = await pool.query<{ name: string }>(
    `SELECT ${master.column(id('field', 'legal_entity_code'))} AS name FROM ${master.name} WHERE record_id=$1`,
    [shop],
  );
  const shopName = names[0]!.name;

  const revisionOf = async (local: string, recordId: string) => {
    const { rows } = await pool.query<{ revision: number }>(
      `SELECT revision::int AS revision FROM ${w.table(id('entity', local)).name} WHERE record_id=$1`,
      [recordId],
    );
    return rows[0]!.revision;
  };
  /** A paper with lines, as its own form makes it; issued when asked. */
  const paper = async (
    local: string,
    at: string,
    links: Readonly<Record<string, string>>,
    lines: readonly {
      readonly item: string;
      readonly amount: string;
      readonly of?: string;
      /** Links a company added to its lines, by their IDs. */
      readonly links?: Readonly<Record<string, string>>;
    }[],
    { issue = true, currency = 'CAD', date = today() } = {},
  ) => {
    const recordId = randomUUID();
    const lineIds = lines.map(() => randomUUID());
    await succeeded(`${local}_create`, {
      recordId,
      legalEntityId: at,
      values: {
        [id('field', `${local}_name`)]: 'Typed here',
        [id('field', `${local}_currency`)]: currency,
        [id('field', `${local}_document_date`)]: date,
      },
      relations: Object.fromEntries(
        Object.entries(links).map(([k, v]) => [
          id('relation', `${local}_${k}`),
          v,
        ]),
      ),
    });
    for (const [n, line] of lines.entries())
      await succeeded(`${local}_lines_create`, {
        recordId: lineIds[n],
        legalEntityId: at,
        values: {
          [id('field', `${local}_lines_line_number`)]: String(n + 1),
          [id('field', `${local}_lines_item`)]: line.item,
          [id('field', `${local}_lines_amount`)]: line.amount,
        },
        relations: {
          [id('relation', `${local}_lines_parent`)]: recordId,
          ...(line.of && {
            [id('relation', `${local}_lines_invoice_line`)]: line.of,
          }),
          ...line.links,
        },
      });
    if (issue) await w.issue(local, recordId, undefined, at);
    return { recordId, lineIds };
  };
  /** One amount of money, issued from the bank and used on one paper. */
  const pays = async (
    local: string,
    party: Readonly<Record<string, string>>,
    at: string,
    amount: string,
    target: string,
  ) => {
    const recordId = randomUUID();
    await succeeded(`${local}_create`, {
      recordId,
      legalEntityId: at,
      values: {
        [id('field', `${local}_name`)]: 'Transfer',
        [id('field', `${local}_currency`)]: 'CAD',
        [id('field', `${local}_document_date`)]: today(),
        [id('field', `${local}_amount`)]: amount,
      },
      relations: Object.fromEntries(
        Object.entries(party).map(([k, v]) => [
          id('relation', `${local}_${k}`),
          v,
        ]),
      ),
    });
    await w.issue(
      local,
      recordId,
      local.includes('office') ? w.accounts.get(`${at} 1010`) : undefined,
      at,
    );
    await use(local, recordId, at, amount, target);
    return recordId;
  };
  /** Uses an issued payment or credit on one paper. */
  const use = (
    local: string,
    recordId: string,
    at: string,
    amount: string,
    target: string,
    /** The type of that paper, for a credit that may be used on several. */
    on?: string,
  ) =>
    app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      async (view) => {
        const operation = parsePinnedOperationCatalog(
          view.projections.operation.payload,
        ).find(
          (op) =>
            'openItem' in op &&
            op.openItem?.bindingVersion === 'openItem.apply/v1' &&
            op.openItem.source.entityId === id('entity', local) &&
            (!on || op.openItem.target.entityId === id('entity', on)),
        )!;
        const input = {
          recordId,
          expectedRevision: await revisionOf(local, recordId),
          arguments: {
            lines: [{ applicationId: randomUUID(), target, amount }],
          },
        };
        const done = await app.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: operation.operationId,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant:
              app.runtime.operationMediation.issueConfirmationGrant(
                view,
                operation.operationId,
                input,
              ),
          },
          app.runtime.operationMediation.issueInvocation(view, 'UI', at),
        );
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      },
    );
  /** A registration for sales tax, written past its own form. */
  const register = async (at: string) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role='replica'");
      await client.query(
        `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
           registration_number,effective_from,effective_to,receipt_id)
         VALUES ($1,$2,gen_random_uuid(),$3,'ca','RT-1',(now()-interval '90 days')::date,NULL,gen_random_uuid())`,
        [w.tenantId, w.environmentId, at],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    return () =>
      pool.query('DELETE FROM platform.tax_registrations WHERE company_id=$1', [
        at,
      ]);
  };
  const press = async (local: string, recordId: string, action: string) =>
    succeeded(`${local}_${action}`, {
      recordId,
      expectedRevision: await revisionOf(local, recordId),
      ...(action.startsWith('action') && { arguments: {} }),
    });

  /** A draft bill is removed after its lines, as its page has it. */
  const remove = async (bill: string) => {
    const line = w.table(id('entity', `${BILL}_lines`));
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id AS id FROM ${line.name} WHERE ${line.column(id('relation', `${BILL}_lines_parent`))}=$1 AND archived_at IS NULL`,
      [bill],
    );
    for (const one of rows) await press(`${BILL}_lines`, one.id, 'archive');
    await press(BILL, bill, 'archive');
  };
  const own = app.runtime.ownCompanyBills;
  const as = <T>(ask: (view: RequestRuntimeView) => Promise<T>): Promise<T> =>
    app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      ask,
    );
  const of = (type: string, recordId: string) => ({
    entityId: id('entity', type),
    recordId,
  });
  const offer = (recordId: string, at = shop, type = INVOICE) =>
    as((view) => own.offer(view, at, of(type, recordId)));
  /** What a person reads before the yes; the key is the one of their form. */
  const review = async (recordId: string, at = shop, type = INVOICE) => ({
    key: randomUUID(),
    press: await as((view) => own.review(view, at, of(type, recordId))),
  });
  type Read = Awaited<ReturnType<typeof review>>;
  const drafted = (press: OwnBillPress | null): OwnBillDraft => {
    assert.ok(
      press?.status === 'ready' || press?.status === 'made',
      JSON.stringify(press),
    );
    return press.draft;
  };
  /** The yes to what was read. */
  const confirm = (
    recordId: string,
    read: Read,
    at = shop,
    type = INVOICE,
    digest = drafted(read.press).digest,
  ) => as((view) => own.make(view, at, of(type, recordId), read.key, digest));
  /** Why it was refused, in the words a person reads. */
  const refusal = (press: OwnBillPress | null): string => {
    assert.equal(press?.status, 'stopped', JSON.stringify(press));
    const stopped = press as Extract<OwnBillPress, { status: 'stopped' }>;
    return ownBillStopWords(
      stopped.why,
      stopped.buyer === rental ? 'Quayside Rentals' : shopName,
      MOST_OWN_LINES,
    );
  };
  /** Both papers, asked with either of them. */
  const papers = (type: string, recordId: string, at: string) =>
    as((view) => own.papers(view, at, of(type, recordId)));
  /** What a person of this company is told: what does not match, in words. */
  const told = (read: Awaited<ReturnType<typeof papers>>): string[] | null => {
    const called = (company: string) =>
      company === rental ? 'Quayside Rentals' : shopName;
    return read
      ? paperDifferences(
          read.papers,
          called(read.invoice.company),
          called(read.bill.company),
        )
      : null;
  };
  /** The person's yes to who is who: null stands for nobody. */
  const nameThem = (
    at: string,
    customer: string | null,
    supplier: string | null,
    company = at === shop ? rental : shop,
  ) =>
    as(async (view) => {
      const now = await own.companies(view, at);
      return own.name(
        view,
        at,
        (
          [
            ['customer', customer],
            ['supplier', supplier],
          ] as const
        ).map(([side, record]) => ({
          company,
          side,
          entity: id('entity', 'party'),
          record,
          shown:
            now?.others
              .find((o) => o.company === company)
              ?.named.find((n) => n.side === side)?.record ?? null,
        })),
        randomUUID(),
      );
    });
  /** A company's own button, as a person presses it on its page. */
  const http = engineHttp(app.baseUrl, {
    cookie: 'northstar-demo-actor=manager',
  });
  const button = (
    action: StepEngineKind,
    type: string,
    recordId: string,
    at: string,
  ) => {
    const path = new URL(w.recordUrl(type, recordId, {}, at));
    const url = path.pathname + path.search;
    const actionId = placedButton(action, type, 'detail');
    return {
      /** Whether the page shows it. */
      there: async () =>
        (await w.visit(path.toString())).html.includes(actionId),
      open: () => http.open(url, actionId),
      review: (typed: Readonly<Record<string, string>>) =>
        http.review(url, actionId, typed),
      yes: (reviewed: { readonly html: string }) =>
        http.post(url, engineForm(reviewed.html, 'review')),
    };
  };
  /** Every bill made in the rental company, with its lines. */
  const bills = async (type = BILL) => {
    const head = w.table(id('entity', type));
    const line = w.table(id('entity', `${type}_lines`));
    const f = (t: typeof head, local: string) =>
      `x.${t.column(id('field', `${type}_${local}`))}`;
    const { rows } = await pool.query<{
      id: string;
      name: string;
      date: string;
      supplier: string;
      state: string;
      gone: boolean;
      lines: string[];
    }>(
      `SELECT x.record_id AS id, ${f(head, 'name')} AS name, ${f(head, 'document_date')}::text AS date,
              x.${head.column(id('relation', `${type}_supplier`))} AS supplier, x.archived_at IS NOT NULL AS gone,
              split_part(x.${head.column(id('derived_state_field', `machine.${type}`))}, '${type}_', 2) AS state,
              (SELECT array_agg(${f(line, 'lines_item')} || ' ' || ${f(line, 'lines_amount')}::numeric(18,2) ORDER BY ${f(line, 'lines_line_number')})
                 FROM ${line.name} x WHERE x.${line.column(id('relation', `${type}_lines_parent`))} = h.id) AS lines
         FROM (SELECT record_id AS id FROM ${head.name}) h JOIN ${head.name} x ON x.record_id = h.id
        LEFT JOIN platform.intercompany_bills k ON k.bill_record_id = h.id
        WHERE x.legal_entity_id = $1 ORDER BY k.made_at, 2`,
      [rental],
    );
    return rows;
  };
  const manager = async () =>
    (
      await pool.query<{ p: string }>(
        `SELECT m.principal_id::text AS p FROM platform.current_policy_memberships m
           JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
          WHERE m.tenant_id=$1 AND r.role_key='local-demo-manager' LIMIT 1`,
        [w.tenantId],
      )
    ).rows[0]!.p;
  /** What this person sees while they work in one company only. */
  const worksOnlyIn = async (at: string, check: () => Promise<void>) => {
    const who = await manager();
    const set = (to: string | null) =>
      pool.query(
        'UPDATE platform.current_policy_memberships SET legal_entity_id=$2 WHERE principal_id=$1',
        [who, to],
      );
    assert.ok((await set(at)).rowCount);
    try {
      await check();
    } finally {
      await set(null);
    }
  };
  /** The same for two companies of three. */
  const worksInBoth = (one: string, two: string, check: () => Promise<void>) =>
    worksOnlyIn(one, async () => {
      const { rows } = await pool.query<{ id: string }>(
        `INSERT INTO platform.current_policy_memberships
           SELECT (jsonb_populate_record(m, jsonb_build_object('membership_id', gen_random_uuid(), 'legal_entity_id', $2::text))).*
             FROM platform.current_policy_memberships m WHERE m.principal_id=$1
         RETURNING membership_id AS id`,
        [await manager(), two],
      );
      try {
        await check();
      } finally {
        await pool.query(
          'DELETE FROM platform.current_policy_memberships WHERE membership_id = ANY($1::uuid[])',
          [rows.map((row) => row.id)],
        );
      }
    });
  /** One right, taken from everybody meanwhile. */
  const without = async (permission: string, check: () => Promise<void>) => {
    const set = (to: string) =>
      pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=${to} WHERE permission_id=$1`,
        [permission],
      );
    assert.ok((await set('clock_timestamp()')).rowCount, permission);
    try {
      await check();
    } finally {
      await set('NULL');
    }
  };
  /** An invoice of the shop to the rental company: labour and parts, 314.00. */
  const invoiceTo = (
    customer: string,
    lines = [
      { item: 'Labour', amount: '200' },
      { item: 'Parts', amount: '114' },
    ],
    more: Parameters<typeof paper>[4] = {},
  ) => paper(INVOICE, shop, { customer }, lines, more);
  const creditOf = (
    customer: string,
    invoice: Awaited<ReturnType<typeof paper>>,
    amount: string,
  ) =>
    paper(CREDIT, shop, { customer, invoice: invoice.recordId }, [
      { item: 'Parts sent back', amount, of: invoice.lineIds[1]! },
    ]);
  return {
    ...w,
    shop,
    rental,
    shopName,
    rentalName: 'Quayside Rentals',
    id,
    paper,
    pays,
    use,
    press,
    remove,
    register,
    company,
    succeeded,
    as,
    offer,
    review,
    drafted,
    confirm,
    refusal,
    papers,
    told,
    pairs: (at: string, most?: number) =>
      as((view) => own.pairs(view, at, most)),
    did: (recordId: string, key: string) =>
      as((view) => own.did(view, shop, of(INVOICE, recordId), key)),
    owed: (seller: string, buyer: string, day = today()) =>
      as((view) =>
        own.owedOnDay(view, app.runtime.openAccounts, seller, buyer, day),
      ),
    companies: (at: string) => as((view) => own.companies(view, at)),
    nameThem,
    button,
    bills,
    worksOnlyIn,
    worksInBoth,
    without,
    invoiceTo,
    creditOf,
  };
}
