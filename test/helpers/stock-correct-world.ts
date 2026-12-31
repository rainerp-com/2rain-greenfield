/**
 * STOCK-ADD-1: a made-up company that corrects its stock by its own two buttons,
 * and by the page of before. Its buttons stand on a product and on a record
 * type that no code names ("Seed walks"). Every name is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Pool } from 'pg';

import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import {
  acquireStockIdentityLocks,
  planStockIdentityLocks,
  type ScopedStockIdentityV1,
} from '../../packages/postgres-provider/src/stock-serializer.js';
import type {
  StepAnswer,
  StepPress,
} from '../../packages/postgres-provider/src/step-engines.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { asSaved, placeButtons } from './as-saved.js';
import { governedStorageTarget } from './governed-storage-target.js';
import { engineGateway, N, placedButton } from './engine-press.js';
import { rentalApplication } from './line-totals-fixture.js';
import type { withOrderEntryFixture } from './order-entry-fixture.js';

export const WALKS = 'custom_seed_walks';
export type Way = 'addStock' | 'takeOffStock';
type Answers = Readonly<Record<string, string>>;
type Actor = 'buyer' | 'manager';

const LINE = 'inventory_transaction_line';
const v = 'v6';
/** A check of the company's own on the lines of its stock documents. */
const MOST = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: v,
    ruleId: `${N}rule.custom_most_of_one`,
    targetId: `${N}entity.${LINE}`,
    boundOperationIds: ['create', 'update'].map(
      (does) => `${N}operation.${LINE}_${does}`,
    ),
    trigger: { schemaVersion: v, kind: 'afterDefaultsOrChangedFields' },
    absence: { schemaVersion: v, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'Never more than 500 of one thing',
    fieldAnchors: [`${N}field.${LINE}_quantity`],
    predicate: {
      schemaVersion: v,
      kind: 'comparison',
      operator: 'lessThanOrEqual',
      left: {
        schemaVersion: v,
        kind: 'field',
        fieldId: `${N}field.${LINE}_quantity`,
        select: 'value',
      },
      right: {
        schemaVersion: v,
        kind: 'literal',
        scalar: {
          kind: 'decimal',
          value: '500',
          precision: 38,
          scale: 18,
          currency: null,
          unit: null,
        },
      },
    },
  },
};

/** The shipped design, a record type of the company's own, and the buttons. */
export function correctingDesign() {
  const typed = asSaved(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    {
      kind: 'addRecordType',
      label: 'Seed walks',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
  );
  const authored = asSaved(typed, MOST);
  placeButtons(
    ['item', 'addStock'],
    ['item', 'takeOffStock'],
    [WALKS, 'addStock'],
    [WALKS, 'takeOffStock'],
  )(authored);
  return authored;
}
export const correctingApplication = () => {
  const authored = correctingDesign();
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
};

export type StockFixture = Parameters<
  Parameters<typeof withOrderEntryFixture>[0]
>[0];

/** The button on a product, or with no product on the page of another type. */
export const pressOn = (
  way: Way,
  company: string | null,
  on: { readonly type: string; readonly recordId: string },
): StepPress => ({
  surfaceId: `${N}surface.${on.type}_detail`,
  actionId: placedButton(way, on.type, 'detail'),
  company,
  recordId: on.recordId,
  rowId: null,
});

export function correcting(
  runtime: StockFixture['app']['runtime'],
  company: string,
) {
  const gateway = engineGateway(runtime);
  const as = <T>(
    actor: Actor,
    work: Parameters<typeof runtime.entry.run<T>>[1],
  ) =>
    runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      work,
    );
  /** What the form shows; with answers, what follows from them. */
  const read = (
    way: Way,
    on: string | { readonly type: string; readonly recordId: string },
    answers: Answers | null = null,
    actor: Actor = 'buyer',
    at: string | null = company,
  ) => {
    const press = pressOn(
      way,
      at,
      typeof on === 'string' ? { type: 'item', recordId: on } : on,
    );
    return as(actor, (view) => gateway.read(view, press, answers));
  };
  /** The review and, when it is asked for, the yes to exactly that. */
  const look = async (
    way: Way,
    on: string | { readonly type: string; readonly recordId: string },
    answers: Answers,
    actor: Actor = 'buyer',
    at: string | null = company,
  ) => {
    const seen = await read(way, on, answers, actor, at);
    const press = pressOn(
      way,
      at,
      typeof on === 'string' ? { type: 'item', recordId: on } : on,
    );
    return {
      seen,
      yes: (key: string = randomUUID()): Promise<StepAnswer | null> => {
        assert.equal(seen?.kind, 'review', JSON.stringify(seen));
        return as(actor, (view) =>
          gateway.agree(view, press, answers, seen as never, key),
        );
      },
    };
  };
  const done = async (...of: Parameters<typeof look>) => {
    const answer = await (await look(...of)).yes();
    assert.equal(answer?.kind, 'done', JSON.stringify(answer));
    return answer as Extract<StepAnswer, { kind: 'done' }>;
  };
  return { read, look, done };
}

/**
 * A press that has read everything and now waits for the stock of a product at a
 * place, which somebody else holds; what happens `meanwhile` it finds behind the
 * lock. The answer is that of the press.
 */
export async function whileItWaits<T>(
  pool: Pool,
  identity: ScopedStockIdentityV1,
  press: () => Promise<T>,
  meanwhile: () => Promise<unknown>,
): Promise<T> {
  const other = await pool.connect();
  const [target] = planStockIdentityLocks([identity]);
  let pressed: Promise<T>;
  try {
    await other.query('BEGIN');
    await acquireStockIdentityLocks(other, [identity]);
    pressed = press();
    for (let tried = 0; ; tried += 1) {
      const { rows } = await pool.query(
        "SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted AND objid=($1::int8 & 4294967295)::oid",
        [target!.identityKey],
      );
      if (rows.length) break;
      assert.ok(tried < 400, 'the press never came to the lock');
      await new Promise((again) => setTimeout(again, 25));
    }
    await meanwhile();
  } finally {
    await other.query('COMMIT');
    other.release();
  }
  return pressed;
}

/** The asks of a form by ID; each has to be marked as a must. */
export const boxes = (seen: StepAnswer | null): readonly string[] => {
  assert.equal(seen?.kind, 'ask', JSON.stringify(seen));
  const { asks } = seen as Extract<StepAnswer, { kind: 'ask' }>;
  for (const ask of asks)
    assert.equal(
      'required' in ask && ask.required,
      true,
      `“${ask.label}” is drawn and is not marked as a must`,
    );
  return asks.map(({ id }) => id);
};
export const sentence = (seen: StepAnswer | null): string => {
  assert.equal(seen?.kind, 'refused', JSON.stringify(seen));
  return (seen as { readonly sentence: string }).sentence;
};

/** That company in PostgreSQL: its settings, its places, what was written. */
export async function correctedStock(fixture: StockFixture) {
  const { pool } = fixture;
  const { tenantId, environmentId } = fixture.app.runtime.identity;
  const scope = [tenantId, environmentId];
  const target = await governedStorageTarget();
  const entity = (local: string) =>
    target.entities.find(({ entityId }) => entityId === `${N}entity.${local}`)!;
  const of = (local: string, name: string) =>
    fulfillmentColumn(entity(local), `${local}_${name}`);
  /** What the installer sets for the company; nobody else can today. */
  const settings = (
    reason: 'codeOnly' | 'codeAndNarrative',
    threshold: string | null = null,
    company = fixture.scope,
  ) =>
    pool.query(
      `UPDATE platform.inventory_posting_configurations SET adjustment_reason_requirement=$4,adjustment_approval_threshold=$5,revision=revision+1
        WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)`,
      [...scope, company, reason, threshold],
    );
  let sku = 0;
  const product = async (
    name: string,
    mode: 'none' | 'batch' | 'unit' = 'none',
    unit = 'EA',
  ) =>
    (
      await fixture.create(
        'item',
        {
          sku: `SEED-${String(++sku)}`,
          name,
          base_unit: unit,
          tracking: `${N}option.item_tracking_${mode}`,
        },
        {},
        false,
      )
    ).recordId;
  const place = async (name: string) =>
    (
      await fixture.create(
        'location',
        {
          code: name.toUpperCase().replaceAll(' ', '-'),
          name,
          type: `${N}option.location_type_storage`,
          status: `${N}option.location_status_usable`,
        },
        {},
        false,
      )
    ).recordId;
  /** Puts every place away but this one, by its own action. */
  const onlyPlace = async (kept: string) => {
    const { rows } = await pool.query<{ id: string; revision: number }>(
      `SELECT record_id::text AS id,${entity('location').optimisticRevision.column}::int AS revision FROM ${fulfillmentTable(entity('location'))}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${entity('location').archive.archivedAtColumn} IS NULL AND record_id<>$3`,
      [...scope, kept],
    );
    for (const { id, revision } of rows)
      await fixture.invoke('location_archive', {
        recordId: id,
        expectedRevision: revision,
      });
  };
  /** The document as its page saves it, then Post: what a person does today. */
  const byThePage = async (one: {
    readonly item: string;
    readonly quantity: string;
    readonly place: string;
    readonly reason: string;
    readonly words: string | null;
    readonly number?: string;
    readonly unit?: string;
  }) => {
    const recordId = randomUUID();
    const now = new Date().toISOString();
    const header = await fixture.create(
      'inventory_transaction',
      {
        actor_id: await fixture.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          (view) => Promise.resolve(view.principalId),
        ),
        effective_at: now,
        recorded_at: now,
        reason_code: one.reason,
        reason_narrative: one.words,
        source_type: 'inventoryTransaction',
        source_id: recordId,
        state: `${N}option.inventory_transaction_state_draft`,
        type: `${N}option.inventory_transaction_type_adjustment`,
      },
      {},
      true,
      recordId,
    );
    await fixture.create(
      'inventory_transaction_line',
      {
        [one.quantity.startsWith('-') ? 'from_location_id' : 'to_location_id']:
          one.place,
        item_id: one.item,
        line_number: '1',
        quantity: one.quantity,
        unit_id: one.unit ?? 'EA',
        ...(one.number && { tracking_number: one.number }),
      },
      { transaction: recordId },
    );
    const posted = await fixture.invoke('inventory_transaction_post', {
      recordId,
      expectedRevision: header.revision,
    });
    assert.equal(posted.outcome, 'succeeded');
    return recordId;
  };
  /** All that is stored about a product, without what is new each time: the
   * papers, their lines, the movements and what is there. */
  const written = async (item: string) => {
    const all = async (local: string, where: string, more: unknown[] = []) => {
      const { rows } = await pool.query<{ row: Record<string, unknown> }>(
        `SELECT to_jsonb(x) AS row FROM ${fulfillmentTable(entity(local))} x WHERE tenant_id=$1 AND environment_id=$2 AND ${where}`,
        [...scope, ...more],
      );
      return rows.map(({ row }) => row);
    };
    const lines = await all(
      'inventory_transaction_line',
      `${of('inventory_transaction_line', 'item_id')}::text=$3`,
      [item],
    );
    const movements = await all(
      'inventory_movement',
      `${of('inventory_movement', 'item_id')}::text=$3`,
      [item],
    );
    const papers = await all(
      'inventory_transaction',
      `record_id::text=ANY($3::text[])`,
      [
        movements.map(
          (row) => row[of('inventory_movement', 'source_id')] as string,
        ),
      ],
    );
    const balances = await all(
      'posted_stock_balance',
      `${of('posted_stock_balance', 'item_id')}::text=$3`,
      [item],
    );
    // An ID, a moment, a number of a series: new for every paper there is.
    const plain = (rows: readonly Record<string, unknown>[]) =>
      rows
        .map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([name, value]) => [
              name,
              typeof value === 'string' && value !== '' && value !== null
                ? value
                    .replaceAll(item, 'the product')
                    .replace(/^STK-\d+$/iu, 'a number')
                    .replace(/^\d{4}-\d{2}-\d{2}T.*$/u, 'a moment')
                    .replace(
                      new RegExp(
                        `^(?!${[...scope, fixture.scope].join('|')})[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$`,
                        'u',
                      ),
                      'an ID',
                    )
                : value,
            ]),
          ),
        )
        .toSorted((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    return {
      papers: plain(papers),
      lines: plain(lines),
      movements: plain(movements),
      balances: plain(balances),
    };
  };
  const onHand = async (item: string) =>
    Number(
      (
        await pool.query<{ n: string }>(
          `SELECT coalesce(sum(${of('posted_stock_balance', 'posted_quantity')}),0)::text AS n FROM ${fulfillmentTable(entity('posted_stock_balance'))}
            WHERE tenant_id=$1 AND environment_id=$2 AND ${of('posted_stock_balance', 'item_id')}::text=$3`,
          [...scope, item],
        )
      ).rows[0]!.n,
    );
  /** Every row that a press can leave: a refusal leaves all of it alone. */
  const everything = async () =>
    (
      await pool.query<Record<string, string>>(
        `SELECT (SELECT count(*) FROM ${fulfillmentTable(entity('inventory_transaction'))}) AS papers,
                (SELECT count(*) FROM ${fulfillmentTable(entity('inventory_transaction_line'))}) AS lines,
                (SELECT count(*) FROM ${fulfillmentTable(entity('inventory_movement'))}) AS movements,
                (SELECT count(*) FROM platform.semantic_operation_receipts) AS receipts,
                (SELECT count(*) FROM platform.trust_action_invocations WHERE outcome='SUCCEEDED') AS done`,
      )
    ).rows[0]!;
  /** The stock row of another company, as the installer writes it. */
  const setUp = (company: string) =>
    pool.query(
      `INSERT INTO platform.inventory_posting_configurations
         SELECT (jsonb_populate_record(NULL::platform.inventory_posting_configurations,to_jsonb(c)||jsonb_build_object('legal_entity_id',$4::text))).*
           FROM platform.inventory_posting_configurations c WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)`,
      [...scope, fixture.scope, company],
    );
  return {
    byThePage,
    everything,
    onHand,
    onlyPlace,
    place,
    product,
    setUp,
    settings,
    written,
  };
}
