import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import type {
  CompanyMoveAnswer,
  CompanyMoveSubject,
} from '../../packages/postgres-provider/src/company-moves.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { salesOrder } from '../agent/arrange.js';
import type { BillPriceWorld } from './bill-price-world.js';
import { openStockDifferences } from './count-books-world.js';
import type { withStockDocuments } from './document-stock-world.js';
import type { partReturns } from './part-return-world.js';
import { stockReceipts, type ReceiptLine } from './stock-books-fixture.js';
import {
  operatorDesignatesCostOfSales,
  operatorDesignatesStockAccounts,
} from './stock-operator-fixture.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';

type World = Parameters<Parameters<typeof withStockDocuments>[1]>[0];
type Parts = Awaited<ReturnType<typeof partReturns>>;
type Preview = Extract<CompanyMoveAnswer, { kind: 'preview' }> & {
  readonly token: string;
  readonly requestKey: string;
};
type Moved = Extract<CompanyMoveAnswer, { kind: 'moved' }>;

/** One has a lower ID than the shop, one a higher: each way round is tried. */
export const RENTAL = '10000000-0000-4000-8000-000000000001';
export const FABRICATION = 'e0000000-0000-4000-8000-000000000001';
export const ISLAND = 'c0000000-0000-4000-8000-000000000001';
/** Two that keep no stock in their books. */
export const VAN = '20000000-0000-4000-8000-000000000001';
export const HUT = 'd0000000-0000-4000-8000-000000000001';

/**
 * INTERCO-STOCK-1: the shop (`COMPANY`) beside other companies of the same
 * owner, each with books, stock accounts and the accounts of each pair. Every
 * name and figure is invented.
 */
export async function companyMoves(
  w: Pick<
    World,
    'world' | 'runtime' | 'manager' | 'ns' | 'pool' | 'scope' | 'location'
  > & { readonly f: Pick<World['f'], 'storage'> },
  p: Pick<Parts, 'scoped' | 'supplier'>,
) {
  const { world, runtime, manager, ns, pool, scope } = w;
  const open = (opened = true) =>
    openStockDifferences(pool, opened, 'companyMoves');
  const ledger = (
    company: string,
    id: string,
    code: string,
    role: string,
    active = true,
    label = code,
  ) =>
    p.scoped((db) =>
      db.query(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,$6)',
        [company, id, code, `northstar.ledger:role.${role}`, label, active],
      ),
    );
  const company = async (
    id: string,
    code: string,
    books: boolean,
    /** A calendar of its own, there before the company is: it is made with its
     * stock, and from then on a calendar begins on a coming day only. */
    zone?: string,
  ) => {
    if (zone)
      await pool.query(
        "SELECT north_star_internal.business_calendar_put($1,$2,$3,'-infinity',$4,'00:00',1::smallint,1::smallint)",
        [scope.t, scope.e, id, zone],
      );
    const made = await world.invoke('legal_entity_create', {
      recordId: id,
      relations: {},
      values: {
        [ns + 'field.legal_entity_name']: code,
        [ns + 'field.legal_entity_code']: code.toUpperCase().slice(0, 12),
        [ns + 'field.legal_entity_is_default']: false,
        [ns + 'field.legal_entity_status']:
          ns + 'option.legal_entity_status_active',
      },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    const s = COMPOSED_APPLICATION_INVENTORY_SCOPE;
    await pool.query(
      `SELECT platform.provision_inventory_scope($1,$2,$3,$4,$5,$6,$7,
         (SELECT contract_release_root FROM platform.inventory_posting_configurations WHERE legal_entity_id=$8),
         $9::smallint,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
      [
        scope.t,
        scope.e,
        id,
        code.toUpperCase(),
        code,
        s.timeZone,
        s.businessDayBoundary,
        COMPANY,
        s.configurationVersion,
        s.negativeStock,
        s.maximumBackdateDays,
        s.adjustmentReasonRequirement,
        s.transferReasonRequirement,
        s.countReasonRequirement,
        s.correctionReasonRequirement,
        s.rebaselineReasonRequirement,
        s.adjustmentApprovalThreshold,
        s.transferApprovalThreshold,
        s.countApprovalThreshold,
        s.correctionApprovalThreshold,
        s.rebaselineApprovalThreshold,
      ],
    );
    if (!books) return;
    const accounts = {
      asset: randomUUID(),
      clearing: randomUUID(),
      cost: randomUUID(),
    };
    await p.scoped(async (db) => {
      await db.query(
        'SELECT north_star_internal.ledger_provision_company($1)',
        [id],
      );
      await db.query(
        "SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')",
        [id],
      );
    });
    await ledger(id, accounts.asset, '1200', 'inventory_asset');
    await ledger(id, accounts.clearing, '2100', 'accrued_liability');
    await ledger(id, accounts.cost, '5000', 'cost_of_sales');
    await p.scoped(async (db) => {
      await operatorDesignatesStockAccounts(
        db,
        id,
        accounts.asset,
        accounts.clearing,
      );
      await operatorDesignatesCostOfSales(db, id, accounts.cost);
    });
  };
  const pairs = new Map<string, { from: string; to: string }>();
  let codes = 0;
  /** What each owes the other: two accounts in both, as the owner sets them. */
  const pair = async (a: string, b: string) => {
    for (const [own, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const ids = { from: randomUUID(), to: randomUUID() };
      codes += 1;
      await ledger(own, ids.from, String(1900 + codes), 'other_current_asset');
      await ledger(
        own,
        ids.to,
        String(2900 + codes),
        'other_current_liability',
      );
      await p.scoped((db) =>
        db.query(
          'SELECT north_star_internal.ledger_intercompany_designate($1,$2,$3,$4,gen_random_uuid())',
          [own, other, ids.from, ids.to],
        ),
      );
      pairs.set(own + other, ids);
    }
  };
  const receiveIn = async (
    company: string,
    item: string,
    lines: readonly ReceiptLine[],
  ) => {
    const received = await stockReceipts(
      { ...w, item } as World,
      p.supplier,
    ).receive(lines, company);
    assert.equal(
      received.result.outcome,
      'succeeded',
      JSON.stringify(received.result),
    );
  };
  /** Pieces put in or taken out by hand, in a company without stock in its books. */
  const adjust = async (
    legalEntityId: string,
    item: string,
    quantity: string,
    number?: string,
    place = w.location,
  ) => {
    const id = randomUUID();
    const at = new Date().toISOString();
    const values = (kind: string, of: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(of).map(([k, v]) => [`${ns}field.${kind}_${k}`, v]),
      );
    for (const [kind, recordId, of, relations] of [
      [
        'inventory_transaction',
        id,
        {
          actor_id: 'fixture',
          effective_at: at,
          recorded_at: at,
          reason_code: 'FOUND',
          reason_narrative: 'Counted in',
          source_id: id,
          source_type: 'inventoryTransaction',
          state: `${ns}option.inventory_transaction_state_draft`,
          type: `${ns}option.inventory_transaction_type_adjustment`,
        },
        {},
      ],
      [
        'inventory_transaction_line',
        randomUUID(),
        {
          item_id: item,
          [quantity.startsWith('-') ? 'from_location_id' : 'to_location_id']:
            place,
          line_number: '1',
          quantity,
          unit_id: 'EA',
          ...(number !== undefined && { tracking_number: number }),
        },
        { [`${ns}relation.inventory_transaction_line_transaction`]: id },
      ],
    ] as const) {
      const made = await world.invoke(`${kind}_create`, {
        recordId,
        legalEntityId,
        relations,
        values: values(kind, of as Record<string, string>),
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    }
    const posted = await world.invoke('inventory_transaction_post', {
      recordId: id,
      expectedRevision: 1,
    });
    assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
  };
  const numbered = async (
    mode: 'unit' | 'batch',
    companies: readonly string[],
  ) => {
    const at = { tenantId: scope.t, environmentId: scope.e };
    const owner = await seatStaffAccount(pool, at, 'staff-owner');
    for (const one of companies)
      await switchStockTracking(pool, at, owner, one);
    const id = randomUUID();
    const made = await world.invoke('item_create', {
      recordId: id,
      relations: {},
      values: {
        [ns + 'field.item_sku']: 'NO-' + id.slice(0, 6),
        [ns + 'field.item_name']: 'Pump ' + mode,
        [ns + 'field.item_base_unit']: 'EA',
        [ns + 'field.item_tracking']: `${ns}option.item_tracking_${mode}`,
      },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return id;
  };
  const goods = (
    from: string,
    to: string,
    lines: readonly {
      item: string;
      quantity: string;
      number?: string;
      arrives?: string;
    }[],
    places: { from?: string; to?: string } = {},
  ): CompanyMoveSubject => ({
    ask: {
      from,
      to,
      fromPlace: places.from ?? w.location,
      toPlace: places.to ?? w.location,
      lines,
    },
  });
  /** What is read, with what the form carries to the yes. */
  const preview = (subject: CompanyMoveSubject, key: string = randomUUID()) =>
    runtime.entry.run(manager, async (view) => {
      const shown = await runtime.companyMoves.preview(view, subject);
      return shown.kind === 'preview'
        ? { ...shown, token: shown.grant(), requestKey: key }
        : shown;
    });
  const confirm = (subject: CompanyMoveSubject, shown: Preview) =>
    runtime.entry.run(manager, (view) =>
      runtime.companyMoves.confirm(view, subject, shown),
    );
  const said = (shown: CompanyMoveAnswer): Preview => {
    assert.equal(shown.kind, 'preview', JSON.stringify(shown));
    return shown as Preview;
  };
  const done = (answer: CompanyMoveAnswer): Moved => {
    assert.equal(answer.kind, 'moved', JSON.stringify(answer));
    return answer as Moved;
  };
  /** Read, then the yes. */
  const move = async (subject: CompanyMoveSubject) => {
    const shown = said(await preview(subject));
    return { shown, moved: done(await confirm(subject, shown)) };
  };
  const refused = async (subject: CompanyMoveSubject, words: RegExp) => {
    const before = await everything();
    const shown = await preview(subject);
    assert.equal(shown.kind, 'refused', JSON.stringify(shown));
    assert.match((shown as { sentence: string }).sentence, words);
    assert.deepEqual(await everything(), before, 'a refusal wrote something');
  };
  /** Rows that any part of a move writes: a refusal leaves every count alone. */
  const everything = async () =>
    (
      await pool.query<Record<string, string>>(
        `SELECT (SELECT count(*) FROM platform.inventory_movement_facts) AS facts,
            (SELECT count(*) FROM platform.stock_company_moves) AS moves,
            (SELECT count(*) FROM platform.ledger_entries) AS entries,
            (SELECT count(*) FROM platform.stock_accounting_outcomes) AS outcomes,
            (SELECT count(*) FROM platform.semantic_operation_receipts) AS receipts,
            (SELECT count(*) FROM platform.trust_action_invocations WHERE outcome='SUCCEEDED') AS done`,
      )
    ).rows[0]!;
  /** Net cents of a company on one kind of account. */
  const cents = async (id: string, role: string, account?: string) =>
    Number(
      (
        await pool.query<{ n: string }>(
          `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS n
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE l.company_id=$1 AND a.kind_role_id=$2 AND ($3::uuid IS NULL OR a.account_id=$3)`,
          [id, `northstar.ledger:role.${role}`, account ?? null],
        )
      ).rows[0]!.n,
    );
  const stock = (id: string) => cents(id, 'inventory_asset');
  /** What `other` owes `own` on the pair's own account, and the reverse. */
  const owed = (own: string, other: string) =>
    cents(own, 'other_current_asset', pairs.get(own + other)!.from);
  const owes = async (own: string, other: string) =>
    0 -
    (await cents(own, 'other_current_liability', pairs.get(own + other)!.to));
  /** [pieces, cents] of one item in one company, from its own stock book. */
  const book = async (id: string, item: string) => {
    const { rows } = await pool.query<{ n: string; m: string | null }>(
      `SELECT coalesce(sum(f.quantity_delta),0)::float8::text AS n,coalesce(sum(k.minor_delta),0)::text AS m
         FROM platform.inventory_movement_facts f LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE f.company_id=$1 AND f.item_id=$2`,
      [id, item],
    );
    return [Number(rows[0]!.n), Number(rows[0]!.m)];
  };
  /** Pieces on hand as the stock itself has them, by company. */
  const onHand = async (id: string, item: string) => {
    const table = (name: string) =>
      w.f.storage.entities.find((e) => e.entityId === ns + 'entity.' + name)!;
    const balance = table('posted_stock_balance');
    const column = (name: string) =>
      balance.columns.find(
        (c) => c.canonicalFieldId === ns + 'field.posted_stock_balance_' + name,
      )!.physicalName;
    const { rows } = await pool.query<{ n: string }>(
      `SELECT coalesce(sum("${column('posted_quantity')}"),0)::float8::text AS n FROM north_star_module."${balance.physicalTableName}"
        WHERE "${balance.legalEntity!.column}"=$1 AND "${column('item_id')}"::text=$2`,
      [id, item],
    );
    return Number(rows[0]!.n);
  };
  /** The stock books of a company agree with its ledger, movement by movement. */
  const agrees = async (id: string, when: string) => {
    const rows = await p.scoped(
      async (db) =>
        (
          await db.query<{
            first_movement: string | null;
            difference: string;
            fact_minor: string;
          }>('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [
            id,
          ])
        ).rows,
    );
    for (const row of rows)
      assert.deepEqual(
        [row.first_movement, row.difference],
        [null, '0'],
        `the stock books of ${id} disagree ${when}`,
      );
    assert.equal(
      rows.reduce((sum, row) => sum + Number(row.fact_minor), 0),
      await stock(id),
      when,
    );
  };
  /** The combined report's own lines for what companies owe each other. */
  const together = async (companies: readonly string[]) =>
    p.scoped(async (db) => {
      const pin = await runtime.entry.run(manager, async (view) => ({
        r: view.release.releaseId,
        f: view.pointer.fence,
        e: view.entryPolicyVersion,
      }));
      const month = (
        await db.query<{ m: string }>(
          "SELECT to_char(now()+interval '1 day','YYYY-MM-01') AS m",
        )
      ).rows[0]!.m;
      const { rows } = await db.query<{
        row_kind: string;
        role_id: string | null;
        n: string;
      }>(
        `SELECT row_kind,role_id,sum(debit-credit)::text AS n
           FROM platform.ledger_read_consolidated_trial_balance($1::uuid[],'CAD',$2::date,$3,$4,$5) GROUP BY 1,2`,
        [companies, month, pin.r, pin.f, pin.e],
      );
      const of = (role: string) =>
        rows
          .filter((r) => r.role_id === `northstar.ledger:role.${role}`)
          .reduce((sum, r) => sum + Number(r.n), 0);
      return {
        stock: of('inventory_asset'),
        between: of('other_current_asset') + of('other_current_liability'),
        differences: rows.filter((r) => r.row_kind === 'difference').length,
      };
    });
  /** The signed-in person holds only this company while `check` runs. */
  const onlyIn = async (id: string, check: () => Promise<void>) => {
    const { rows } = await pool.query<{ id: string }>(
      `UPDATE platform.current_policy_memberships m SET legal_entity_id=$1
         WHERE m.legal_entity_id IS NULL AND m.revoked_at IS NULL AND m.principal_id=$2 RETURNING m.membership_id AS id`,
      [id, await runtime.entry.run(manager, async (view) => view.principalId)],
    );
    assert.ok(rows.length);
    try {
      await check();
    } finally {
      await pool.query(
        'UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE membership_id=ANY($1::uuid[])',
        [rows.map((r) => r.id)],
      );
    }
  };
  let customer = false;
  /** Pieces of an item in the shop held for a customer's order. */
  const hold = async (item: string, quantity: string, number?: string) => {
    if (!customer) {
      const made = await world.invoke('party_role_create', {
        recordId: randomUUID(),
        values: {
          [ns + 'field.party_role_kind']: ns + 'option.customer',
          [ns + 'field.party_role_status']: ns + 'option.active',
        },
        relations: { [ns + 'relation.party_role_party']: p.supplier },
      });
      assert.equal(made.outcome, 'succeeded');
      customer = true;
    }
    const order = await salesOrder(world, p.supplier, [
      { item, quantity, price: '25' },
    ]);
    const { recordId } = await world.create(
      'reservation',
      {
        item_id: item,
        location_id: w.location,
        number: `RSV-${randomUUID().slice(0, 8)}`,
        quantity,
        reason: 'Promised',
        state: `${ns}option.reservation_state_draft`,
        unit_id: 'EA',
        ...(number !== undefined && { tracking_number: number }),
      },
      { order_line: order.lines[0]! },
    );
    const press = async (name: string) => {
      const done = await world.invoke(name, {
        recordId,
        expectedRevision: (await world.read('reservation', recordId)).revision,
      });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    await press('reservation_reserve');
    return () => press('reservation_release');
  };
  await open();
  return {
    open,
    hold,
    ledger,
    company,
    pair,
    pairs,
    receiveIn,
    adjust,
    numbered,
    goods,
    preview,
    confirm,
    said,
    done,
    move,
    refused,
    everything,
    cents,
    stock,
    owed,
    owes,
    book,
    onHand,
    agrees,
    together,
    onlyIn,
  };
}

/** The same on the application as it ships, with a company's own arrivals and
 * bills (`withBillPrice`): the shop is the company they come to. */
export async function shippedMoves(w: BillPriceWorld) {
  const [t, e] = w.keys;
  const scope = { t: t!, e: e! };
  const who = await w.runtime.entry.run(
    w.manager,
    async (view) => view.principalId,
  );
  const scoped = async <R>(run: (db: PoolClient) => Promise<R>) => {
    const db = await w.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [scope.t, scope.e, who],
      );
      const answer = await run(db);
      await db.query('COMMIT');
      return answer;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  const storage = await scoped(
    async (db) =>
      (
        await db.query<{ s: StorageTargetPayloadV1 }>(
          "SELECT north_star_internal.ledger_release_projection(release_id,'northstar.compiler:projection-family.storage-target') AS s FROM platform.active_release_pointers",
        )
      ).rows[0]!.s,
  );
  const m = await companyMoves(
    { ...w, ns: 'northstar.app:', scope, f: { storage } } as never,
    { scoped, supplier: await w.supplier('Mover') } as never,
  );
  return { m, scope, storage };
}
