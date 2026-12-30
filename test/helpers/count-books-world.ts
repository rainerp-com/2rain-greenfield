import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import type { TaskStepPreview } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import type { withStockDocuments } from './document-stock-world.js';
import type { partReturns } from './part-return-world.js';

type World = Parameters<Parameters<typeof withStockDocuments>[1]>[0];
type Parts = Awaited<ReturnType<typeof partReturns>>;
export interface Counted {
  readonly item: string;
  readonly physical: string;
  readonly number?: string;
  /** The item's own base unit, when that is not a piece. */
  readonly unit?: string;
}
export type Step = {
  readonly operation: string;
  readonly recordId: string;
  readonly expectedRevision: number;
};

/** Opened or closed by name with a ruling, as the installer's command does it. */
export async function openStockDifferences(
  pool: World['pool'],
  opened = true,
  kind = 'stockDifferences',
): Promise<void> {
  const { rows } = await pool.query<{ t: string; e: string }>(
    'SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1',
  );
  const { t, e } = rows[0]!;
  await pool.query(
    "INSERT INTO platform.staff_relying_parties VALUES($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING",
    [t, e],
  );
  await recordStaffKinds(
    pool,
    { tenantId: t, environmentId: e } as never,
    opened,
    {
      kinds: [kind],
      ruling: 'test ruling: the owner on counts in the books',
    },
  );
}

/** A yes to figures nobody was shown: well formed, and not theirs. */
const GUESSED = {
  kind: 'preview',
  summary: '',
  columns: [],
  rows: [],
  carries: { stockDifference: { digest: 'a'.repeat(64) } },
} as const;

/** COUNT-BOOKS-1: counts and stock documents posted as the page posts them:
 * the preview first, then the yes with exactly what the preview carries. */
export async function countBooks(
  w: Pick<World, 'world' | 'runtime' | 'manager' | 'ns' | 'location' | 'pool'>,
  p: Pick<Parts, 'scoped' | 'account' | 'agrees'>,
  company: string = COMPANY,
) {
  const { world, runtime, manager, ns, pool } = w;
  await openStockDifferences(pool);
  const differences = randomUUID();
  const account = (active = true, id = differences, code = '5200') =>
    p.scoped((db) => p.account(db, id, code, 'stock_differences', active));
  const revisionOf = async (entity: string, record: string) =>
    (await world.read(entity, record)).revision;
  const command = async (
    action: string,
    recordId: string,
    expectedRevision: number,
  ) => {
    const result = await world.invoke('stock_count_' + action, {
      recordId,
      expectedRevision,
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.readBack!.revision;
  };
  /** A count of these items alone, started and counted. */
  const counting = async (
    lines: readonly Counted[],
    options: {
      kind?: string;
      supersedes?: string;
      location?: string;
      id?: string;
      /** `opening`: opening stock, where a company has that open. Neither it nor
       * a `cycle` or `correction` lists anything by itself. */
      type?: string;
    } = {},
  ) => {
    const id = options.id ?? randomUUID();
    await world.create(
      'stock_count',
      {
        kind: `${ns}option.stock_count_kind_${options.kind ?? 'initial'}`,
        state: `${ns}option.stock_count_state_draft`,
        location_id: options.location ?? w.location,
        counted_at: new Date().toISOString(),
        reason_code: 'PHYSICAL_COUNT',
        reason_narrative: 'Monthly count',
        // Lists nothing by itself: only what this count names.
        count_type: `${ns}option.stock_count_count_type_${options.type ?? 'opening'}`,
        counting_mode: `${ns}option.stock_count_counting_mode_open`,
      },
      options.supersedes ? { supersedes: options.supersedes } : {},
      id,
    );
    const entered: string[] = [];
    for (const [index, line] of lines.entries()) {
      const made = await world.create(
        'stock_count_line',
        {
          line_number: String(index + 1),
          item_id: line.item,
          unit_id: line.unit ?? 'EA',
          physical_quantity: line.physical,
          expected_quantity: '0',
          counted_quantity: '0',
          variance_quantity: '0',
          ...(line.number === undefined
            ? {}
            : { tracking_number: line.number }),
        },
        { session: id },
      );
      entered.push(made.recordId);
    }
    // A correction lists what the corrected count named by itself.
    return {
      recordId: id,
      lines: entered,
      revision: await command('start', id, 1),
    };
  };
  const review = async (count: {
    readonly recordId: string;
    readonly revision: number;
  }): Promise<Step> => ({
    operation: 'stock_count_post',
    recordId: count.recordId,
    expectedRevision: await command('review', count.recordId, count.revision),
  });
  /** The same, reviewed. */
  const reviewed = async (...count: Parameters<typeof counting>) =>
    review(await counting(...count));
  /** The physical count of one line, entered again. */
  const enterAgain = async (recordId: string, physical: string) => {
    for (const value of [null, physical])
      await world.invoke('stock_count_line_update', {
        recordId,
        expectedRevision: await revisionOf('stock_count_line', recordId),
        patch: { [ns + 'field.stock_count_line_physical_quantity']: value },
      });
  };
  const archive = async (entity: string, recordId: string) =>
    world.invoke(`${entity}_archive`, {
      recordId,
      expectedRevision: await revisionOf(entity, recordId),
    });
  /** Undo one posted count whole, up to its review. */
  const reversal = async (
    count: string,
    location: string = w.location,
  ): Promise<Step> => {
    const id = randomUUID();
    await world.create(
      'stock_count',
      {
        kind: `${ns}option.stock_count_kind_reversal`,
        state: `${ns}option.stock_count_state_counting`,
        location_id: location,
        counted_at: new Date().toISOString(),
        reason_code: 'REVERSE',
        reason_narrative: 'Counted in the wrong bay',
      },
      { supersedes: count },
      id,
    );
    return {
      operation: 'stock_count_post',
      recordId: id,
      expectedRevision: await command('review', id, 1),
    };
  };
  /** A stock document with a reason: scrap and damage are negative. */
  const adjustment = async (
    lines: readonly {
      item: string;
      quantity: string;
      number?: string;
      location?: string;
      /** What a person got wrong: the place stands on the other side. */
      otherSide?: true;
      unit?: string;
      /** The line's own id: what orders the lines of one document. */
      id?: string;
    }[],
    reason = 'SCRAP',
    at = new Date().toISOString(),
    id: string = randomUUID(),
  ): Promise<Step> => {
    await world.create(
      'inventory_transaction',
      {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: at,
        reason_code: reason,
        reason_narrative: 'Fell off the shelf',
        source_id: id,
        source_type: 'inventoryTransaction',
        state: `${ns}option.inventory_transaction_state_draft`,
        type: `${ns}option.inventory_transaction_type_adjustment`,
      },
      {},
      id,
    );
    for (const [index, line] of lines.entries())
      await world.create(
        'inventory_transaction_line',
        {
          item_id: line.item,
          [line.quantity.startsWith('-') !== (line.otherSide ?? false)
            ? 'from_location_id'
            : 'to_location_id']: line.location ?? w.location,
          line_number: String(index + 1),
          quantity: line.quantity,
          unit_id: line.unit ?? 'EA',
          ...(line.number === undefined
            ? {}
            : { tracking_number: line.number }),
        },
        { transaction: id },
        line.id,
      );
    return {
      operation: 'inventory_transaction_post',
      recordId: id,
      expectedRevision: 1,
    };
  };
  const preview = (
    step: Step,
    answers?: Readonly<Record<string, string>>,
  ): Promise<TaskStepPreview | null> =>
    runtime.entry.run(manager, (view) =>
      runtime.operationGateway.previewTaskStep(
        view,
        `${ns}operation.${step.operation}`,
        {
          recordId: step.recordId,
          expectedRevision: step.expectedRevision,
          company,
          ...(answers && { answers }),
        },
      ),
    );
  const said = (shown: TaskStepPreview | null) => {
    assert.ok(shown?.kind === 'preview', JSON.stringify(shown));
    return shown;
  };
  /** Any action of the count by its whole id, as a button presses it. */
  const press = (
    operationId: string,
    input: Readonly<Record<string, ImmutableJsonValue>>,
    key: string = randomUUID(),
  ) =>
    world.invoke(operationId.slice(`${ns}operation.`.length), input, {
      idempotencyKey: key,
    });
  /** The yes to what `shown` said. */
  const confirm = (
    step: Step,
    shown: TaskStepPreview | null,
    key: string = randomUUID(),
  ) =>
    world.invoke(
      step.operation,
      {
        recordId: step.recordId,
        expectedRevision: step.expectedRevision,
        ...(shown?.kind === 'preview'
          ? (shown.carries as Record<string, ImmutableJsonValue>)
          : {}),
      },
      { idempotencyKey: key },
    );
  /** Read, then post. */
  const post = async (
    step: Step,
    answers?: Readonly<Record<string, string>>,
  ) => {
    const shown = said(await preview(step, answers));
    const result = await confirm(step, shown);
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return shown;
  };
  /** Every line of the entries a document booked. */
  const entry = async (record: string) =>
    (
      await pool.query<{ line: string }>(
        `SELECT x.reason_code||' '||l.side||' '||a.kind_role_id||' '||l.amount AS line
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
           JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
          WHERE x.record_id IN (SELECT DISTINCT m.transaction_id FROM platform.inventory_movement_facts m WHERE m.source_record_id=$1)
          ORDER BY x.entry_number,l.line_number`,
        [record],
      )
    ).rows.map((row) => row.line.replace('northstar.ledger:role.', ''));
  /** Cents on Inventory and on Stock differences, debits less credits. */
  const balances = async () => {
    const { rows } = await pool.query<{ role: string; net: string }>(
      `SELECT a.kind_role_id AS role,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 GROUP BY 1`,
      [COMPANY],
    );
    const of = (role: string) =>
      Number(
        rows.find((r) => r.role === 'northstar.ledger:role.' + role)?.net ?? 0,
      );
    return {
      stock: of('inventory_asset'),
      differences: of('stock_differences'),
    };
  };
  /** The value page's own answer for one item. */
  const value = async (item: string) => {
    const read = await runtime.entry.run(manager, (view) => {
      const query = registeredSemanticQueryFromPinnedView(
        view,
        `${ns}query.inventory_value_get`,
      )!;
      return runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId: item,
          includeArchived: false,
          [query.legalEntityScope!.operand.parameterId]: COMPANY,
        },
      });
    });
    return ['on_hand', 'inventory_value', 'unvalued_quantity'].map(
      (name) => read.records[0]!.values[`${ns}metric.${name}`],
    );
  };
  /** The ledger, the stock books and the figures a test worked out are one. */
  const agree = async (when: string, stock: number, gone: number) => {
    assert.deepEqual(await balances(), { stock, differences: gone }, when);
    const row = await p.agrees(when);
    assert.deepEqual(
      [row.fact_minor, row.asset_minor, row.held_minor],
      [String(stock), String(stock), '0'],
      when,
    );
  };
  /** Refused before the yes and again past the page, in the same words. */
  const refused = async (step: Step, words: RegExp) => {
    const shown = await preview(step);
    assert.ok(shown?.kind === 'refused', JSON.stringify(shown));
    assert.match(shown.message, words);
    await assert.rejects(confirm(step, GUESSED), words);
  };
  const place = async (code: string) => {
    const recordId = randomUUID();
    const made = await world.invoke('location_create', {
      recordId,
      relations: {},
      values: {
        [ns + 'field.location_code']: code,
        [ns + 'field.location_name']: code + ' yard',
        [ns + 'field.location_type']: ns + 'option.warehouse',
      },
    });
    assert.equal(made.outcome, 'succeeded');
    return recordId;
  };
  const countedDaysAgo = (step: Step, days: number) =>
    pool.query(
      `UPDATE north_star_module.${physicalNameFor('table', ns + 'entity.stock_count')}
          SET ${physicalNameFor('column', ns + 'field.stock_count_counted_at')}=date_trunc('milliseconds',now()-$2*interval '1 day')
        WHERE record_id=$1`,
      [step.recordId, days],
    );
  /** What the page of a posted document says of the books. */
  const booked = (step: Step) =>
    runtime.entry.run(manager, (view) =>
      runtime.stockDifferences(
        view,
        COMPANY,
        step.operation === 'stock_count_post'
          ? `${ns}entity.stock_count`
          : `${ns}entity.inventory_transaction`,
        step.recordId,
      ),
    );
  /** One permission taken from everybody while `check` runs. */
  const without = async (permission: string, check: () => Promise<void>) => {
    const { rowCount } = await pool.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
        WHERE permission_id=$1 AND revoked_at IS NULL`,
      [ns + 'permission.' + permission],
    );
    assert.ok(rowCount, 'nobody held ' + permission);
    try {
      await check();
    } finally {
      await pool.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
        [ns + 'permission.' + permission],
      );
    }
  };
  return {
    agree,
    archive,
    refused,
    place,
    booked,
    countedDaysAgo,
    without,
    differences,
    account,
    revisionOf,
    command,
    counting,
    review,
    enterAgain,
    reviewed,
    reversal,
    adjustment,
    press,
    preview,
    said,
    confirm,
    guess: (step: Step) => confirm(step, GUESSED),
    post,
    entry,
    balances,
    value,
  };
}
