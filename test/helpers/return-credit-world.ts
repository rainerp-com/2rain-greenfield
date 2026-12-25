/**
 * RETURN-CREDIT-1: a company whose owner-built orders take stock, let part of a
 * slip come back, are billed by "Bill lines", and offer a filled-in credit when
 * billed goods come back. Everything is pressed through the released
 * operations as the signed-in owner; stored rows are only read, except where a
 * case says that it sets fixture state.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { linePositionWords } from '../../apps/web/src/line-position.js';
import { lineStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
import { returnCreditRead } from '../../packages/postgres-provider/src/docgen-credit.js';
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { deriveLineStockIds } from '../../packages/customization/src/line-stock.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { billInitialWith, creditBench } from './staff-credit-lines.js';
import { staffDocumentGateway } from './staff-document-stock.js';
import { BILL, CREDIT, ORDER } from './staff-held-money.js';
import type { planningSession } from './staff-planning-session.js';
import type { composeSteps } from './three-in-one-setup.js';

const ns = 'northstar.app:';
export const LINES = ORDER + '_lines';
export const STOCK = deriveLineStockIds(ns + 'entity.' + LINES);
const SLIP = STOCK.slipEntityId;
const BACK = STOCK.returnEntityId;
export const PRESS = `${ns}operation.${ORDER}_bill_credit_generate`;
const BILL_LINES = `${ns}operation.${ORDER}_customer_bill_generate`;

/** The design, installed as the company's own application. */
export const returnCreditInitial = (
  order: NonNullable<Parameters<typeof billInitialWith>[0]['order']> = {},
  /** The bill is added to the order afterwards, by "Add to". */
  billLater = false,
  /** Made on the order before the bill reads its lines. */
  first: readonly Parameters<typeof composeSteps>[0][number][] = [],
  /** With customer payments as well. */
  paid = false,
  /** Made last, once the button is there. */
  last: readonly Parameters<typeof composeSteps>[0][number][] = [],
) =>
  billInitialWith(
    {
      order: { stock: 'demandAndTake', partReturns: true, ...order },
      ...(billLater && {
        bill: [
          ...first,
          {
            name: 'Customer bill',
            draft: (authored: unknown) =>
              draftRecordAdditions(authored, `${ns}entity.${ORDER}`, {
                invoice: {
                  label: 'Customer bill',
                  prefix: 'CB',
                  amount: `${ns}field.${LINES}_charge`,
                  customer: `${ns}relation.${ORDER}_customer`,
                },
              }),
          },
        ],
      }),
      after: [
        {
          name: 'A credit for what came back',
          draft: (authored: unknown) =>
            draftRecordAdditions(authored, `${ns}entity.${ORDER}`, {
              returnCredit: true,
            }),
        },
        ...last,
      ],
    },
    ...(paid ? (['payment'] as const) : []),
    'lineCredit',
    'typedCredit',
  );

type Gateway = Awaited<ReturnType<typeof staffDocumentGateway>>;
/** Who presses, and in which company. */
export interface MovesOver {
  readonly operationGateway: Pick<
    Gateway['operationGateway'],
    'invoke' | 'prepareIssueConfirmation' | 'previewTaskStep'
  >;
  readonly operationMediation: Gateway['operationMediation'];
  readonly run: <T>(
    press: (view: RequestRuntimeView) => Promise<T>,
  ) => Promise<T>;
  readonly pool: BrowserStaffFixture['pool'];
  readonly company: string;
  readonly locationId: string;
  readonly customer: string;
  /** The day the invoices are dated. */
  readonly day: string;
  readonly create: (
    type: string,
    values: Record<string, string>,
    relations?: Record<string, string>,
  ) => Promise<string>;
  readonly issue: (type: string, id: string) => Promise<unknown>;
  /** An order with no stock plan has no Open step. */
  readonly opens: boolean;
}

/** The signed-in owner's company, with books started and two customers. */
export async function returnCreditBench(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
) {
  const { permissions } = await session.active();
  return benchOver(f, session, await creditBench(f, session, permissions));
}
export async function benchOver(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  c: Awaited<ReturnType<typeof creditBench>>,
) {
  const g = await staffDocumentGateway(f, session.handle);
  const { b, customer } = c;
  const moves = returnCreditMoves({
    operationGateway: g.operationGateway,
    operationMediation: g.operationMediation,
    run: (press) => g.entry.run({}, press),
    pool: f.pool,
    company: f.company,
    locationId: f.locationId,
    customer,
    day: b.terms.document_date,
    create: b.create,
    issue: b.issue,
    opens: true,
  });
  return {
    ...c,
    /**
     * Fixture state: a second bill of the same whole line, as two could be made
     * before MANY-MAKERS-1 (0275) and still stand. The first bill's claim is
     * another button's, and is out of sight only while the second is made.
     */
    billedAgain: async (host: string, first: string) => {
      const claim = (set: string) =>
        c.tamper(
          `UPDATE platform.open_item_supplied_lines SET ${set} WHERE item_id=$1`,
          [first],
        );
      await claim(
        "supply_key = 'fixture ' || supply_key, consume_once = false",
      );
      const second = await moves.billed(host);
      await claim('consume_once = true');
      return second;
    },
    /** What the order's or the return's page offers this person. */
    offers: (record: { entityId: string; recordId: string }) =>
      g.entry.run({}, (view) =>
        returnCreditRead(
          f.review!.runtime,
          g.queryGateway,
          async (shown, operationId, company) =>
            (await g.operationGateway.previewTaskEligibility(
              shown,
              [operationId],
              company,
            )) === 'eligible',
        )(view, f.company, record),
      ),
    /** What the order's page says beside its stock lines. */
    pageNotes: (recordId: string) =>
      g.entry.run({}, async (view) => {
        const record = { entityId: `${ns}entity.${ORDER}`, recordId };
        const [table] = await lineStockPositionRead(
          g.queryGateway,
          f.review!.runtime,
        )(view, f.company, record);
        return linePositionWords(table!)?.notes ?? [];
      }),
    ...moves,
  };
}

export function returnCreditMoves(g: MovesOver) {
  const { company, customer } = g;
  const table = (entity: string) =>
    `north_star_module.${physicalNameFor('table', entity)}`;
  const link = (local: string) =>
    physicalNameFor('column', `${ns}relation.${local}/target-record-id`);
  const column = (local: string) =>
    physicalNameFor('column', `${ns}field.${local}`);
  const rows = async <T extends Record<string, unknown>>(
    sql: string,
    values: readonly unknown[] = [],
  ) => (await g.pool.query<T>(sql, [...values])).rows;

  /** Any released operation, confirmed as a person confirms it. */
  const press = (
    operationId: string,
    input: Record<string, unknown>,
    idempotencyKey: string = randomUUID(),
  ) =>
    g.run((view) =>
      g.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: input as ImmutableJsonValue,
          idempotencyKey,
          confirmationGrant:
            parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).find((op) => op.operationId === operationId)?.confirmation ===
            'humanRequired'
              ? g.operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input as ImmutableJsonValue,
                )
              : null,
        },
        g.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  const done = async (result: ReturnType<typeof press>) => {
    const answer = await result;
    assert.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
    return answer;
  };
  /** A reviewed stock posting: read, then confirmed. */
  const post = async (operationId: string, recordId: string) => {
    const { review, grant } = await g.run((view) =>
      g.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        company,
      ),
    );
    const answer = await g.run((view) =>
      g.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: review.input,
          idempotencyKey: randomUUID(),
          confirmationGrant: grant,
        },
        g.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
  };

  /** A stocked item with `quantity` on hand; with `serials`, one of each. */
  const item = async (
    sku: string,
    quantity: string,
    serials?: readonly string[],
  ) => {
    const id = randomUUID();
    await done(
      press(`${ns}operation.item_create`, {
        recordId: id,
        values: {
          [`${ns}field.item_sku`]: sku,
          [`${ns}field.item_name`]: 'Item ' + sku,
          [`${ns}field.item_base_unit`]: 'EA',
          [`${ns}field.item_inventory_policy`]: `${ns}option.item_inventory_policy_stocked`,
          ...(serials && {
            [`${ns}field.item_tracking`]: `${ns}option.item_tracking_unit`,
          }),
        },
        relations: {},
      }),
    );
    const opening = randomUUID();
    const at = new Date().toISOString();
    const own = 'inventory_transaction';
    await done(
      press(`${ns}operation.${own}_create`, {
        recordId: opening,
        legalEntityId: company,
        values: Object.fromEntries(
          Object.entries({
            actor_id: 'fixture',
            effective_at: at,
            recorded_at: at,
            reason_code: 'SETUP',
            reason_narrative: 'Opening balance',
            source_id: opening,
            source_type: 'inventoryTransaction',
            state: `${ns}option.${own}_state_draft`,
            type: `${ns}option.${own}_type_adjustment`,
          }).map(([key, value]) => [`${ns}field.${own}_${key}`, value]),
        ),
        relations: {},
      }),
    );
    for (const [at, serial] of (serials ?? [undefined]).entries())
      await done(
        press(`${ns}operation.${own}_line_create`, {
          recordId: randomUUID(),
          legalEntityId: company,
          values: Object.fromEntries(
            Object.entries({
              item_id: id,
              to_location_id: g.locationId,
              line_number: String(at + 1),
              quantity: serial === undefined ? quantity : '1',
              unit_id: 'EA',
              ...(serial !== undefined && { tracking_number: serial }),
            }).map(([key, value]) => [`${ns}field.${own}_line_${key}`, value]),
          ),
          relations: { [`${ns}relation.${own}_line_transaction`]: opening },
        }),
      );
    const posting = `${ns}operation.${own}_post`;
    if (await g.run(async (view) => requiresIssueReview(view, posting)))
      await post(posting, opening);
    else await done(press(posting, { recordId: opening, expectedRevision: 1 }));
    return id;
  };
  const revision = async (entity: string, id: string) =>
    Number(
      (
        await rows<{ revision: string }>(
          `SELECT revision::text FROM ${table(entity)} WHERE record_id=$1`,
          [id],
        )
      )[0]!.revision,
    );

  /** An open order; each line is [item, quantity, amount], and the unit the
   * quantity is entered in where the design asks for one. In place of an
   * amount, the values the design works it out from. */
  const order = async (
    name: string,
    ...lines: readonly (readonly [
      string,
      string,
      string | Readonly<Record<string, string>>,
      string?,
    ])[]
  ) => {
    const id = await g.create(
      ORDER,
      { name, currency: 'CAD' },
      { customer, location: g.locationId },
    );
    const lineIds: string[] = [];
    for (const [at, [product, quantity, charge, unit]] of lines.entries()) {
      const recordId = randomUUID();
      lineIds.push(recordId);
      await done(
        press(`${ns}operation.${LINES}_create`, {
          recordId,
          legalEntityId: company,
          values: {
            [`${ns}field.${LINES}_line_number`]: String(at + 1),
            [`${ns}field.${LINES}_description`]: 'Goods',
            ...(unit === undefined
              ? { [`${ns}field.${LINES}_requested`]: quantity }
              : {
                  [`${ns}field.${LINES}_entered_quantity`]: quantity,
                  [`${ns}field.${LINES}_entered_unit`]: unit,
                }),
            ...(typeof charge === 'string'
              ? { [`${ns}field.${LINES}_charge`]: charge }
              : Object.fromEntries(
                  Object.entries(charge).map(([key, value]) => [
                    `${ns}field.${LINES}_${key}`,
                    value,
                  ]),
                )),
          },
          relations: {
            [`${ns}relation.${LINES}_parent`]: id,
            [`${ns}relation.${LINES}_product`]: product,
          },
        }),
      );
    }
    if (g.opens)
      await done(
        press(`${ns}operation.${ORDER}_action_open`, {
          recordId: id,
          expectedRevision: await revision(`${ns}entity.${ORDER}`, id),
        }),
      );
    return { id, lines: lineIds };
  };
  const waiting = async (entity: string, host: string) =>
    (
      await rows<{ id: string }>(
        `SELECT record_id::text AS id FROM ${table(entity)}
          WHERE ${link(`${entity.split('entity.')[1]!}_dispatch_orders`)}=$1
            AND ${physicalNameFor('column', `${ns}derived_state_field.machine.${entity.split('entity.')[1]!}`)} LIKE '%_ready'`,
        [host],
      )
    )[0]!.id;
  /** Everything still owed leaves on one slip. */
  const ship = async (host: string, input: Record<string, unknown> = {}) => {
    await done(press(STOCK.takeOperationId, { recordId: host, ...input }));
    const slip = await waiting(SLIP, host);
    await post(STOCK.issueOperationId, slip);
    return slip;
  };
  const slipLines = (slip: string) =>
    rows<{ id: string; host: string }>(
      `SELECT record_id::text AS id,
              ${link(`custom_${STOCK.stem}_slip_lines_dispatch_orders_line`)}::text AS host
         FROM ${table(STOCK.slipLineEntityId)}
        WHERE ${link(`custom_${STOCK.stem}_slip_lines_parent`)}=$1 ORDER BY 1`,
      [slip],
    );
  /** Parts of a slip come back, by the slip's lines; confirmed. */
  const backLines = async (
    host: string,
    slip: string,
    parts: readonly (readonly [slipLine: string, quantity: string])[],
    sendAgain = false,
  ) => {
    await done(
      press(STOCK.putBackOperationId, {
        recordId: slip,
        quantities: parts.map(([lineId, quantity]) => ({ lineId, quantity })),
        sendAgain,
      }),
    );
    await post(STOCK.returnOperationId, await waiting(BACK, host));
  };
  /** The same, by the order's lines. */
  const back = async (
    host: string,
    slip: string,
    parts: readonly (readonly [line: string, quantity: string])[],
    sendAgain = false,
  ) => {
    const own = await slipLines(slip);
    await backLines(
      host,
      slip,
      parts.map(([line, quantity]) => [
        own.find((one) => one.host === line)!.id,
        quantity,
      ]),
      sendAgain,
    );
  };
  /** "Bill lines", dated and issued; the invoice and its lines. */
  const billed = async (host: string, issue = true) => {
    const before = new Set(
      (
        await rows<{ id: string }>(
          `SELECT record_id::text AS id FROM ${table(`${ns}entity.${BILL}`)}`,
        )
      ).map((r) => r.id),
    );
    await done(
      press(BILL_LINES, {
        recordId: host,
        expectedRevision: await revision(`${ns}entity.${ORDER}`, host),
      }),
    );
    const [made] = (
      await rows<{ id: string; revision: string }>(
        `SELECT record_id::text AS id, revision::text FROM ${table(`${ns}entity.${BILL}`)}`,
      )
    ).filter((r) => !before.has(r.id));
    assert.ok(made, 'no invoice was drafted');
    if (issue) {
      await done(
        press(`${ns}operation.${BILL}_update`, {
          recordId: made.id,
          expectedRevision: Number(made.revision),
          patch: {
            [`${ns}field.${BILL}_document_date`]: g.day,
          },
        }),
      );
      await g.issue(BILL, made.id);
    }
    const lines = await rows<{ id: string; amount: string }>(
      `SELECT record_id::text AS id, trim_scale(${column(`${BILL}_lines_amount`)})::text AS amount
         FROM ${table(`${ns}entity.${BILL}_lines`)}
        WHERE ${link(`${BILL}_lines_parent`)}=$1 AND archived_at IS NULL ORDER BY 2 DESC`,
      [made.id],
    );
    return { id: made.id, lines: lines.map((l) => l.id) };
  };
  /** The press, and what its draft credits say. */
  const draftCredit = async (host: string, key?: string) =>
    press(
      PRESS,
      {
        recordId: host,
        expectedRevision: await revision(`${ns}entity.${ORDER}`, host),
      },
      key,
    );
  const notesOf = (answer: { capabilityResult?: unknown }) =>
    (
      (answer.capabilityResult as { notes?: readonly string[] } | undefined)
        ?.notes ?? []
    ).join('\n');
  /** What the Task's review shows before Confirm. */
  const preview = async (host: string) => {
    const expectedRevision = await revision(`${ns}entity.${ORDER}`, host);
    return g.run((view) =>
      g.operationGateway.previewTaskStep(view, PRESS, {
        recordId: host,
        expectedRevision,
        company: company,
      }),
    );
  };
  /** Refused in words, before Confirm and at Confirm; nothing is made. */
  const refusedCredit = async (host: string, words: RegExp, what: string) => {
    const before = (await credits()).length;
    const shown = await preview(host);
    assert.equal(shown?.kind, 'refused', what + ': ' + JSON.stringify(shown));
    assert.match((shown as { message: string }).message, words, what);
    await assert.rejects(draftCredit(host), words, what);
    assert.equal((await credits()).length, before, what + ': a draft was made');
    return (shown as { message: string }).message;
  };
  /** Every live credit note with its lines, the oldest first. */
  const credits = async () => {
    const own = `${ns}entity.${CREDIT}`;
    return rows<{
      id: string;
      state: string;
      invoice: string;
      day: string | null;
      lines: {
        line: string;
        amount: string;
        quantity: string | null;
        words: string | null;
      }[];
    }>(
      `SELECT h.record_id::text AS id,
              replace(h.${physicalNameFor('column', `${ns}derived_state_field.machine.${CREDIT}`)}, '${ns}state.${CREDIT}_', '') AS state,
              h.${link(CREDIT + '_invoice')}::text AS invoice,
              h.${column(CREDIT + '_document_date')}::text AS day,
              coalesce((SELECT jsonb_agg(jsonb_build_object('line', l.${link(CREDIT + '_lines_invoice_line')},
                  'amount', trim_scale(l.${column(CREDIT + '_lines_amount')})::text,
                  'quantity', trim_scale(l.${column(CREDIT + '_lines_quantity')})::text,
                  'words', l.${column(CREDIT + '_lines_what_came_back')}) ORDER BY l.${column(CREDIT + '_lines_line_number')})
                FROM ${table(own + '_lines')} l
               WHERE l.${link(CREDIT + '_lines_parent')}=h.record_id AND l.archived_at IS NULL), '[]') AS lines
         FROM ${table(own)} h WHERE h.archived_at IS NULL ORDER BY h.record_id`,
    );
  };
  const creditLines = (id: string, archived = false) =>
    rows<{ id: string; revision: number }>(
      `SELECT record_id::text AS id, revision::int
         FROM ${table(`${ns}entity.${CREDIT}_lines`)}
        WHERE ${link(CREDIT + '_lines_parent')}=$1 AND (archived_at IS NOT NULL)=$2`,
      [id, archived],
    );
  /** A person changes the one line of a draft credit. */
  const changeCredit = async (
    id: string,
    to: { quantity: string | null; amount: string },
  ) => {
    const [line, ...more] = await creditLines(id);
    assert.ok(line && !more.length);
    await done(
      press(`${ns}operation.${CREDIT}_lines_update`, {
        recordId: line.id,
        expectedRevision: line.revision,
        patch: {
          [`${ns}field.${CREDIT}_lines_quantity`]: to.quantity,
          [`${ns}field.${CREDIT}_lines_amount`]: to.amount,
        },
      }),
    );
  };
  const move = async (local: string, id: string, how: 'archive' | 'restore') =>
    done(
      press(`${ns}operation.${local}_${how}`, {
        recordId: id,
        expectedRevision: await revision(`${ns}entity.${local}`, id),
      }),
    );
  /** A draft credit is removed, its lines first; and put back. */
  const discard = async ({ id }: { id: string }) => {
    for (const line of await creditLines(id))
      await move(CREDIT + '_lines', line.id, 'archive');
    await move(CREDIT, id, 'archive');
  };
  const restore = async ({ id }: { id: string }) => {
    await move(CREDIT, id, 'restore');
    for (const line of await creditLines(id, true))
      await move(CREDIT + '_lines', line.id, 'restore');
  };
  return {
    changeCredit,
    discard,
    restore,
    table,
    link,
    column,
    rows,
    press,
    done,
    post,
    item,
    revision,
    order,
    ship,
    slipLines,
    back,
    backLines,
    billed,
    draftCredit,
    notesOf,
    preview,
    refusedCredit,
    credits,
  };
}
