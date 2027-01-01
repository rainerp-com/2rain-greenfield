/**
 * INTERCO-BILL-1: an issued invoice to one of our own companies becomes a DRAFT
 * bill there, once. The bill and each of its lines are made by their own create,
 * with the person's own rights in the buying company; the link is written by the
 * database after it compared the draft with the invoice line by line (0385). All
 * of it is one transaction. The review a person reads is that very press, undone.
 *
 * Whoever may not read the invoice whole, or may not make and read such a bill in
 * the other company, gets `null` from every function here: whoever asks then says
 * nothing at all, and nobody learns that there is another company.
 *
 * RULE ZERO: no page and no block is known here. `review` and `make` are one
 * action (what is read before the yes, its digest, its refusals); `papers`,
 * `pairs` and `companies` are what is known, for the shared catalogues.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { NAME_OWN_COMPANY } from '../../canonical-model/src/part-doors.js';

import {
  boundOwnCompanyBills,
  type BoundOwnCompanyBill,
  type OwnBillStop,
  type OwnPaper,
  type ShownCell,
  type OwnPapers,
} from '../../canonical-model/src/own-company-bills.js';
import {
  isOpenItemIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { itemCostFieldIds } from '../../runtime/src/item-costs.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { fieldsHiddenFromRoles } from '../../runtime/src/role-reads.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { LineStockStorage } from './line-stock-guard.js';
import { fieldOf, queryOf } from './line-stock-position-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import type { LinkedPapers, ReadsBetween } from './companies-together.js';
import type { OpenAccountsGateway } from './open-accounts.js';
import { typeLabel } from './pick-list-read.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withConfirmedStepRequest,
  recordWriterAttempt,
  withRecordWrite,
} from './record-writer-transaction.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';
import {
  BusinessWriteFenceError,
  holdBusinessWriteFence,
} from './write-fence.js';

/** Links one read looks at, the last made first. */
export const MOST_OWN_PAIRS = 200;
/** Lines one press makes: each is a write of its own in one transaction. */
export const MOST_OWN_LINES = 100;
/** Money that came in or went out is no credit (as `open-item.ts` has it). */
const MONEY_ROLES: ReadonlySet<string> = new Set([
  'northstar.ledger:role.cash',
  'northstar.ledger:role.undeposited_funds',
]);

/** What the database answers of one invoice (0385 `intercompany_bill_facts`). */
interface Facts {
  readonly buyer: string;
  readonly billEntity: string;
  readonly supplierEntity: string;
  readonly supplier: string | null;
  readonly revision: number;
  readonly number: string;
  readonly currency: string;
  readonly total: string;
  readonly lines: number;
  readonly issued: boolean;
  readonly taxed: 'first' | 'second' | 'both' | 'document' | null;
  readonly otherCurrency: boolean;
  readonly bill: string | null;
  readonly requestKey: string | null;
  readonly standing: boolean;
}
const stopOf = (facts: Facts): OwnBillStop | null =>
  facts.standing
    ? 'billStands'
    : !facts.issued
      ? 'notIssued'
      : facts.taxed
        ? 'taxed'
        : facts.otherCurrency
          ? 'otherCurrency'
          : facts.lines === 0
            ? 'noLines'
            : facts.lines > MOST_OWN_LINES
              ? 'tooManyLines'
              : facts.supplier === null
                ? 'supplierMissing'
                : null;

/** Whether this invoice can become a bill now, and where. */
export interface OwnBillOffer {
  readonly buyer: string;
  readonly stands: boolean;
  readonly issued: boolean;
}
/** One cell as it stands on the draft, to be shown. */
export interface OwnBillCell {
  readonly label: string;
  /** Null: it is empty. A link: the record it names. */
  readonly value: string | null;
  /** The record type a link names. */
  readonly link: string | null;
}
export interface OwnBillLine {
  readonly amount: string;
  readonly cells: readonly OwnBillCell[];
}
/** The draft as it stood, read back from its own rows before it was undone. */
export interface OwnBillDraft {
  readonly billId: string;
  readonly billEntity: string;
  readonly buyer: string;
  readonly supplier: string;
  readonly supplierEntity: string;
  readonly reference: string;
  readonly date: string | null;
  readonly due: string | null;
  readonly currency: string;
  readonly total: string;
  /** What the design of the bill filled in on it by itself. */
  readonly more: readonly OwnBillCell[];
  readonly lines: readonly OwnBillLine[];
  /** What was done on the invoice already; the bill is made for all of it. */
  readonly invoice: {
    readonly credited: string | null;
    readonly owed: string | null;
  };
  /** Stands for all of it: the press compares it before it commits. */
  readonly digest: string;
}
/** What a form made before, however it stands now. */
export interface OwnBillDid {
  readonly bill: string;
  readonly billEntity: string;
  readonly buyer: string;
  /** Removed, voided or replaced since. */
  readonly over: boolean;
}
export type OwnBillPress =
  | { readonly status: 'ready' | 'made'; readonly draft: OwnBillDraft }
  | {
      readonly status: 'stopped';
      readonly why: OwnBillStop;
      readonly buyer: string;
      readonly bill: string | null;
      readonly billEntity: string;
    }
  /** This very form made it before: its answer was lost. Nothing is made. */
  | ({ readonly status: 'already' } & OwnBillDid)
  /** Something of it is no longer what the person read. Nothing was made. */
  | { readonly status: 'changed' }
  | {
      readonly status: 'refused';
      readonly buyer: string;
      readonly error: unknown;
    };

export interface OwnPapersRead {
  readonly invoice: {
    readonly entityId: string;
    readonly recordId: string;
    readonly company: string;
  };
  readonly bill: {
    readonly entityId: string;
    readonly recordId: string;
    readonly company: string;
  };
  readonly papers: OwnPapers;
}

/** One of our companies, and the records that stand for it here. */
export interface OwnCompanyNames {
  readonly company: string;
  readonly named: readonly {
    readonly side: 'customer' | 'supplier';
    readonly entity: string;
    readonly record: string;
  }[];
}
export interface OwnCompanies {
  /** The record types to name: whom the invoices, and the bills, are with. */
  readonly entities: Readonly<
    Record<'customer' | 'supplier', readonly string[]>
  >;
  readonly others: readonly OwnCompanyNames[];
}
export interface OwnCompanyChange {
  readonly company: string;
  readonly side: 'customer' | 'supplier';
  readonly entity: string;
  /** Null: no record stands for it any more. */
  readonly record: string | null;
  /** The record that stood for it when the person read it. */
  readonly shown: string | null;
}

/** Without zeros at its end, as a form gives an amount. */
const given = <T extends string | null>(value: T): T =>
  (value !== null && /^-?\d+\.\d+$/u.test(value)
    ? value.replace(/\.?0+$/u, '')
    : value) as T;

class Stopped extends Error {
  constructor(
    readonly why: OwnBillStop,
    readonly facts: Facts,
  ) {
    super('this invoice makes no bill now');
  }
}
class Changed extends Error {}
class Withheld extends Error {}
class Refused extends Error {
  constructor(
    readonly buyer: string,
    override readonly cause: unknown,
  ) {
    super('the bill was refused');
  }
}

/** The two papers of one link, as the database names them. */
interface Link {
  readonly invoiceEntity: string;
  readonly invoice: string;
  readonly seller: string;
  readonly billEntity: string;
  readonly bill: string;
  readonly buyer: string;
}
interface Shape {
  readonly part: BoundOwnCompanyBill;
  readonly invoice: OpenItemTypeBinding;
  readonly bill: OpenItemTypeBinding;
  readonly target: StorageTargetPayloadV1;
}

export function ownCompanyBills(
  pool: Pool,
  policy: CurrentPolicyGateway,
  queries: Pick<SemanticQueryGateway, 'authorizeWholeTypes'>,
  operations: Pick<SemanticOperationGateway, 'invoke'>,
  mediation: Pick<SemanticOperationMediationAuthority, 'issueInvocation'>,
) {
  type QueryView = Parameters<typeof queries.authorizeWholeTypes>[0];
  type OperationView = Parameters<typeof operations.invoke>[0];
  const itemsOf = (view: RequestRuntimeView) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      (op) =>
        op.lifecycle === 'active' &&
        'openItem' in op &&
        isOpenItemIssue(op.openItem)
          ? [op.openItem.item]
          : [],
    );
  const partsOf = (view: RequestRuntimeView) =>
    boundOwnCompanyBills(view.projections.surface.payload);
  const shapeOf = async (
    view: RequestRuntimeView,
    invoiceEntityId: string,
  ): Promise<Shape | null> => {
    const part = partsOf(view).find(
      (one) => one.invoiceEntityId === invoiceEntityId,
    );
    if (!part) return null;
    const items = itemsOf(view);
    const invoice = items.find((i) => i.entityId === part.invoiceEntityId);
    const bill = items.find((i) => i.entityId === part.billEntityId);
    return invoice?.lines && bill?.lines
      ? { part, invoice, bill, target: await storageOf(pool, view) }
      : null;
  };
  /** Every record of these types and every one of these cells, or nothing: who
   * is kept to a part is shown none of it. */
  const readsWhole = async (
    view: RequestRuntimeView,
    company: string,
    entityIds: readonly string[],
    cells: readonly (string | undefined)[],
  ) =>
    !!(await queries.authorizeWholeTypes(
      view as QueryView,
      entityIds.map((entityId) => ({ entityId, queryId: queryOf(entityId) })),
      company,
    )) &&
    !(
      await fieldsHiddenFromRoles(
        policy,
        view,
        cells.filter((id) => id !== undefined),
        [company],
      )
    ).length;
  const cellsOf = (item: OpenItemTypeBinding) => [
    item.counterpartyRelationId,
    item.currencyFieldId,
    item.numberFieldId,
    item.totalFieldId,
    item.balanceFieldId,
    item.stateFieldId,
    item.lines?.amountFieldId,
  ];
  const readsInvoice = (
    view: RequestRuntimeView,
    company: string,
    {
      part,
      invoice,
    }: Pick<Shape, 'invoice'> & { readonly part?: Shape['part'] | undefined },
  ) =>
    readsWhole(
      view,
      company,
      [invoice.entityId, invoice.lines!.entityId],
      [
        ...cellsOf(invoice),
        ...(part?.copies ?? []).map((c) => c.from),
        part?.invoiceDates.documentDateFieldId,
        part?.invoiceDates.dueDateFieldId,
      ],
    );
  const readsBill = (
    view: RequestRuntimeView,
    company: string,
    {
      part,
      bill,
    }: Pick<Shape, 'bill'> & { readonly part?: Shape['part'] | undefined },
  ) =>
    readsWhole(
      view,
      company,
      [bill.entityId, bill.lines!.entityId],
      [...cellsOf(bill), ...(part?.copies ?? []).map((c) => c.to)],
    );

  const factsOf = async (
    client: PoolClient,
    view: RequestRuntimeView,
    company: string,
    entityId: string,
    recordId: string,
    how: 'facts' | 'open',
  ) =>
    (
      await client.query<{ facts: Facts | null }>(
        `SELECT platform.intercompany_bill_${how}($1,$2,$3,$4) AS facts`,
        [view.release.releaseId, company, entityId, recordId],
      )
    ).rows[0]?.facts ?? null;

  /** The press itself, inside the one transaction of its caller. */
  const press = async (
    view: RequestRuntimeView,
    company: string,
    shape: Shape,
    recordId: string,
    key: string,
    done: OwnBillDraft['invoice'],
  ): Promise<OwnBillDraft> => {
    const { part, invoice, bill, target } = shape;
    const context = trustedContextForRequestRuntimeView(view);
    const { facts, head, lines } = await withRecordWrite(
      pool,
      context,
      async (client) => {
        // ADR-0094 point 9: what a publish holds first, then the companies, the
        // invoice and the bill. Taken later, each would wait for the other.
        if (
          !(await holdBusinessWriteFence(client, {
            pointerId: view.pointer.pointerId,
            releaseId: view.release.releaseId,
            fence: view.pointer.fence,
          }))
        )
          throw new BusinessWriteFenceError(recordId);
        await client.query('SELECT platform.lock_current_policy_epoch($1,$2)', [
          view.tenantId,
          view.environmentId,
        ]);
        const facts = await factsOf(
          client,
          view,
          company,
          invoice.entityId,
          recordId,
          'open',
        );
        if (!facts || !(await readsBill(view, facts.buyer, shape)))
          throw new Withheld();
        const why = stopOf(facts);
        if (why) throw new Stopped(why, facts);
        const storage = new LineStockStorage(target);
        const header = storage.entity(invoice.entityId);
        const line = storage.entity(invoice.lines!.entityId);
        const cell = (id: string) =>
          target.relations.some((r) => r.relationId === id)
            ? storage.relation(line, id)
            : storage.column(line, id);
        const day = (id: string | undefined) =>
          id === undefined
            ? 'NULL::text'
            : `${storage.column(header, id)}::text`;
        const number = fieldOf(line.entityId, 'line_number');
        const order = line.columns.some((c) => c.canonicalFieldId === number)
          ? `${storage.column(line, number)}, `
          : '';
        const read = await withModuleRuntimeRole(client, async () => ({
          head: (
            await client.query<{ date: string | null; due: string | null }>(
              `SELECT ${day(part.invoiceDates.documentDateFieldId)} AS date, ${day(part.invoiceDates.dueDateFieldId)} AS due
                 FROM ${storage.table(header)} WHERE tenant_id=$1 AND environment_id=$2 AND ${storage.id(header)}=$3`,
              [view.tenantId, view.environmentId, recordId],
            )
          ).rows[0]!,
          lines: (
            await client.query<{
              amount: string;
              cells: readonly (string | null)[];
            }>(
              `SELECT ${storage.column(line, invoice.lines!.amountFieldId)}::text AS amount,
                      ARRAY[${part.copies.map((c) => `${cell(c.from)}::text`).join(',')}]::text[] AS cells
                 FROM ${storage.table(line)}
                WHERE tenant_id=$1 AND environment_id=$2 AND ${storage.relation(line, invoice.lines!.relationId)}=$3
                  AND ${storage.archived(line)} IS NULL
                ORDER BY ${order}${storage.id(line)}`,
              [view.tenantId, view.environmentId, recordId],
            )
          ).rows,
        }));
        return { facts, ...read };
      },
    );
    const billId = openedRecordKey(key, 'own-company-bill');
    const create = (entityId: string, name: string, input: object) =>
      withConfirmedStepRequest(
        view,
        openedRecordKey(key, `${name}-request`),
        async (child) => {
          const done = await operations.invoke(
            child as OperationView,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: `${entityId.replace(':entity.', ':operation.')}_create`,
              input: input as ImmutableJsonValue,
              idempotencyKey: openedRecordKey(key, name),
              confirmationGrant: null,
            },
            mediation.issueInvocation(
              child as OperationView,
              'UI',
              facts.buyer,
            ),
          );
          if (done.outcome !== 'succeeded')
            throw Object.assign(new Error('You may not make this bill.'), {
              code: 'SEMANTIC_OPERATION_INPUT_INVALID',
            });
        },
      );
    const said = (
      entries: readonly (readonly [string | undefined, string | null])[],
    ) =>
      Object.fromEntries(
        entries.flatMap(([id, value]) =>
          id === undefined || value === null ? [] : [[id, value]],
        ),
      );
    const isLink = (id: string) =>
      target.relations.some((r) => r.relationId === id);
    const isNumber = (id: string) =>
      new LineStockStorage(target)
        .entity(bill.lines!.entityId)
        .columns.some(
          (c) =>
            c.canonicalFieldId === id && c.postgresqlType.startsWith('numeric'),
        );
    try {
      await create(bill.entityId, 'bill', {
        recordId: billId,
        legalEntityId: facts.buyer,
        values: said([
          [fieldOf(bill.entityId, 'name'), facts.number],
          [bill.currencyFieldId, facts.currency],
          [part.billDates.documentDateFieldId, head.date],
          [part.billDates.dueDateFieldId, head.due],
        ]),
        relations: { [bill.counterpartyRelationId]: facts.supplier! },
      });
      const lineEntity = bill.lines!.entityId;
      for (const [at, line] of lines.entries()) {
        const cells = part.copies.map(
          (c, i) =>
            [
              c.to,
              isNumber(c.to) ? given(line.cells[i]!) : line.cells[i]!,
            ] as const,
        );
        await create(lineEntity, `line-${String(at)}`, {
          recordId: openedRecordKey(key, `line-${String(at)}-record`),
          legalEntityId: facts.buyer,
          values: said([
            [fieldOf(lineEntity, 'line_number'), String(at + 1)],
            [bill.lines!.amountFieldId, given(line.amount)],
            ...cells.filter(([id]) => !isLink(id)),
          ]),
          relations: {
            [bill.lines!.relationId]: billId,
            ...said(cells.filter(([id]) => isLink(id))),
          },
        });
      }
      await withRecordWrite(pool, context, (client) =>
        client.query(
          'SELECT platform.intercompany_bill_link($1,$2,$3,$4,$5,$6)',
          [
            view.release.releaseId,
            company,
            invoice.entityId,
            recordId,
            billId,
            key,
          ],
        ),
      );
    } catch (error) {
      throw new Refused(facts.buyer, error);
    }
    const draft = {
      billEntity: bill.entityId,
      buyer: facts.buyer,
      supplierEntity: facts.supplierEntity,
      ...(await standsAs(view, facts.buyer, shape, billId)),
      invoice: done,
    };
    return {
      ...draft,
      billId,
      digest: createHash('sha256')
        .update(JSON.stringify([company, recordId, facts.revision, draft]))
        .digest('hex'),
    };
  };

  /** The draft as its rows say it, inside the press that made it: also what the
   * design filled in where the invoice says nothing. */
  const standsAs = async (
    view: RequestRuntimeView,
    buyer: string,
    { part, bill, target }: Shape,
    billId: string,
  ) => {
    const storage = new LineStockStorage(target);
    const head = storage.entity(bill.entityId);
    const line = storage.entity(bill.lines!.entityId);
    const cells = part.billCells;
    const hidden = new Set(
      await fieldsHiddenFromRoles(
        policy,
        view,
        [...cells.head, ...cells.line].map((c) => c.id),
        [buyer],
      ),
    );
    const text = (entity: typeof head, one: ShownCell) =>
      one.link
        ? `${storage.relation(entity, one.id)}::text`
        : `${storage.column(entity, one.id)}::text`;
    const list = (entity: typeof head, all: readonly ShownCell[]) =>
      `ARRAY[${all.map((one) => text(entity, one)).join(',')}]::text[] AS cells`;
    const shown = (
      all: readonly ShownCell[],
      values: readonly (string | null)[],
    ): OwnBillCell[] =>
      all.map((one, at) => {
        const value = values[at] ?? null;
        const secret = value !== null && hidden.has(one.id);
        return {
          label: one.label,
          value: secret
            ? 'Not shown to you'
            : value === null
              ? null
              : (one.options?.find((o) => o.id === value)?.label ??
                (value === 'true' || value === 'false'
                  ? value === 'true'
                    ? 'Yes'
                    : 'No'
                  : given(value))),
          link: secret ? null : (one.link ?? null),
        };
      });
    const day = (id: string | undefined) =>
      id === undefined ? 'NULL::text' : `${storage.column(head, id)}::text`;
    return withRecordWrite(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const own = (
            await client.query<{
              reference: string;
              supplier: string;
              currency: string;
              date: string | null;
              due: string | null;
              cells: (string | null)[];
            }>(
              `SELECT ${storage.column(head, fieldOf(bill.entityId, 'name'))}::text AS reference,
                      ${storage.relation(head, bill.counterpartyRelationId)}::text AS supplier,
                      ${storage.column(head, bill.currencyFieldId)}::text AS currency,
                      ${day(part.billDates.documentDateFieldId)} AS date, ${day(part.billDates.dueDateFieldId)} AS due,
                      ${list(head, cells.head)}
                 FROM ${storage.table(head)} WHERE tenant_id=$1 AND environment_id=$2 AND ${storage.id(head)}=$3`,
              [view.tenantId, view.environmentId, billId],
            )
          ).rows[0]!;
          const lines = (
            await client.query<{ amount: string; cells: (string | null)[] }>(
              `SELECT ${storage.column(line, bill.lines!.amountFieldId)}::text AS amount, ${list(line, cells.line)}
                 FROM ${storage.table(line)}
                WHERE tenant_id=$1 AND environment_id=$2 AND ${storage.relation(line, bill.lines!.relationId)}=$3
                  AND ${storage.archived(line)} IS NULL
                ORDER BY ${storage.column(line, fieldOf(line.entityId, 'line_number'))}`,
              [view.tenantId, view.environmentId, billId],
            )
          ).rows;
          const total = await client.query<{ total: string }>(
            'SELECT sum(x)::text AS total FROM unnest($1::numeric[]) x',
            [lines.map((l) => l.amount)],
          );
          return {
            reference: own.reference,
            supplier: own.supplier,
            currency: own.currency,
            date: own.date,
            due: own.due,
            total: total.rows[0]!.total,
            more: shown(cells.head, own.cells).filter((c) => c.value !== null),
            lines: lines.map((l) => ({
              amount: l.amount,
              cells: shown(cells.line, l.cells),
            })),
          };
        }),
    );
  };

  const answered = (error: unknown): OwnBillPress | null => {
    if (error instanceof Withheld) return null;
    if (error instanceof Changed) return { status: 'changed' };
    if (error instanceof Stopped)
      return {
        status: 'stopped',
        why: error.why,
        buyer: error.facts.buyer,
        bill: error.facts.standing ? error.facts.bill : null,
        billEntity: error.facts.billEntity,
      };
    if (error instanceof Refused)
      return { status: 'refused', buyer: error.buyer, error: error.cause };
    throw error;
  };

  const stateColumn = (
    storage: LineStockStorage,
    entityId: string,
    fieldId: string,
  ) => {
    const entity = storage.entity(entityId);
    const derived = entity.derivedStateFields?.find(
      (d) => d.fieldId === fieldId,
    )?.physicalName;
    return derived ? `"${derived}"` : storage.column(entity, fieldId);
  };
  /** What takes something off a paper of this type, and all that is read of it:
   * a credit that names the paper, and one that is used on it and is no money;
   * `uses`: all that says what the latter were used on. */
  const creditsOn = (view: RequestRuntimeView, item: OpenItemTypeBinding) => {
    const named = itemsOf(view).filter(
      (one) => one.credits?.invoice.entityId === item.entityId,
    );
    const every = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).flatMap((op) => {
      const binding = 'openItem' in op ? op.openItem : undefined;
      return op.lifecycle === 'active' &&
        binding?.bindingVersion === 'openItem.apply/v1'
        ? [binding]
        : [];
    });
    const used = every.filter(
      ({ source, target }) =>
        target.entityId === item.entityId &&
        !named.some((one) => one.entityId === source.entityId) &&
        !MONEY_ROLES.has(source.posting?.counterRole.defaultRoleId ?? ''),
    );
    const uses = every.filter(({ source }) =>
      used.some((one) => one.source.entityId === source.entityId),
    );
    return { named, used, uses };
  };
  /** Whether this person sees all that was credited of such papers, and what a
   * credit was used on. */
  const readsCredits = async (
    view: RequestRuntimeView,
    company: string,
    item: OpenItemTypeBinding,
  ) => {
    const { named, uses } = creditsOn(view, item);
    return (
      (!named.length && !uses.length) ||
      readsWhole(
        view,
        company,
        [
          ...new Set([
            ...named.map((one) => one.entityId),
            ...uses.flatMap((one) => [
              one.application.entityId,
              one.source.entityId,
            ]),
          ]),
        ],
        [
          ...named.flatMap((one) => [one.totalFieldId, one.stateFieldId]),
          ...uses.flatMap(({ application, source }) => [
            application.amountFieldId,
            source.counterpartyRelationId,
            source.totalFieldId,
          ]),
        ],
      )
    );
  };
  /** What credits took off each of these papers; null when this person may not
   * see all of them. */
  const creditedOf = async (
    view: RequestRuntimeView,
    company: string,
    item: OpenItemTypeBinding,
    recordIds: readonly string[],
    target: StorageTargetPayloadV1,
  ): Promise<ReadonlyMap<string, string> | null> => {
    const storage = new LineStockStorage(target);
    const { named, used } = creditsOn(view, item);
    if (!named.length && !used.length) return new Map();
    if (!(await readsCredits(view, company, item))) return null;
    const values: unknown[] = [recordIds, company];
    const sums = [
      // A credit note that names the invoice counts whole once it is issued,
      // whether it was used on it yet or not.
      ...named.map((one) => {
        const entity = storage.entity(one.entityId);
        const of = storage.relation(entity, one.credits!.invoiceRelationId);
        values.push([one.states.draft, one.states.void]);
        return `SELECT ${of} AS paper, ${storage.column(entity, one.totalFieldId)} AS amount FROM ${storage.table(entity)}
                 WHERE ${of} = ANY($1::uuid[]) AND ${storage.company(entity)} = $2::uuid AND ${storage.archived(entity)} IS NULL
                   AND ${stateColumn(storage, one.entityId, one.stateFieldId)}::text <> ALL($${String(values.length)}::text[])`;
      }),
      ...used.map(({ application }) => {
        const entity = storage.entity(application.entityId);
        const of = storage.relation(entity, application.targetRelationId);
        return `SELECT ${of} AS paper, ${storage.column(entity, application.amountFieldId)} AS amount FROM ${storage.table(entity)}
                 WHERE ${of} = ANY($1::uuid[]) AND ${storage.company(entity)} = $2::uuid AND ${storage.archived(entity)} IS NULL`;
      }),
    ];
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{ paper: string; amount: string }>(
        `SELECT x.paper::text AS paper, sum(x.amount)::text AS amount FROM (${sums.join(' UNION ALL ')}) x GROUP BY 1`,
        values,
      ),
    );
    return new Map(rows.map((row) => [row.paper, row.amount]));
  };

  /** Papers of one type in one company, as they stand now. */
  const papersOf = async (
    view: RequestRuntimeView,
    company: string,
    item: OpenItemTypeBinding,
    recordIds: readonly string[],
    target: StorageTargetPayloadV1,
  ): Promise<ReadonlyMap<string, OwnPaper>> => {
    const storage = new LineStockStorage(target);
    const head = storage.entity(item.entityId);
    const line = storage.entity(item.lines!.entityId);
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{
        id: string;
        state: string;
        gone: boolean;
        number: string;
        currency: string;
        total: string | null;
        balance: string | null;
        lines: string;
      }>(
        `SELECT h.${storage.id(head)}::text AS id, h.${stateColumn(storage, item.entityId, item.stateFieldId)}::text AS state,
                h.${storage.archived(head)} IS NOT NULL AS gone, coalesce(h.${storage.column(head, item.numberFieldId)}::text, '') AS number,
                h.${storage.column(head, item.currencyFieldId)}::text AS currency, h.${storage.column(head, item.totalFieldId)}::text AS total,
                h.${storage.column(head, item.balanceFieldId)}::text AS balance,
                (SELECT coalesce(sum(l.${storage.column(line, item.lines!.amountFieldId)}), 0)::text FROM ${storage.table(line)} l
                  WHERE l.${storage.relation(line, item.lines!.relationId)} = h.${storage.id(head)} AND l.${storage.archived(line)} IS NULL) AS lines
           FROM ${storage.table(head)} h
          WHERE h.${storage.id(head)} = ANY($1::uuid[]) AND h.${storage.company(head)} = $2::uuid`,
        [recordIds, company],
      ),
    );
    const credited = await creditedOf(view, company, item, recordIds, target);
    return new Map(
      rows.map((row) => {
        const state = row.gone
          ? 'removed'
          : row.state === item.states.void
            ? 'void'
            : row.state === item.states.draft
              ? 'draft'
              : 'issued';
        const issued = state === 'issued';
        return [
          row.id,
          {
            state,
            number: row.number,
            currency: row.currency,
            // Of a removed or voided one, what it was.
            total: state === 'draft' ? row.lines : (row.total ?? row.lines),
            owed: issued ? row.balance : null,
            credited: !issued
              ? '0'
              : credited === null
                ? null
                : (credited.get(row.id) ?? '0'),
          },
        ] as const;
      }),
    );
  };
  /** Both papers of each of these links, where this person reads both whole;
   * `more` when one of the links is left out. */
  const readPairs = async (
    view: RequestRuntimeView,
    links: readonly Link[],
  ): Promise<{ readonly pairs: OwnPapersRead[]; readonly more: boolean }> => {
    const found: OwnPapersRead[] = [];
    const groups = Map.groupBy(links, (l) =>
      [l.invoiceEntity, l.seller, l.buyer].join(' '),
    );
    for (const group of groups.values()) {
      const { invoiceEntity, seller, buyer } = group[0]!;
      const shape = await shapeOf(view, invoiceEntity);
      if (
        !shape ||
        !(await readsInvoice(view, seller, shape)) ||
        !(await readsBill(view, buyer, shape))
      )
        continue;
      const invoices = await papersOf(
        view,
        seller,
        shape.invoice,
        group.map((l) => l.invoice),
        shape.target,
      );
      const bills = await papersOf(
        view,
        buyer,
        shape.bill,
        group.map((l) => l.bill),
        shape.target,
      );
      for (const link of group) {
        const [invoice, bill] = [
          invoices.get(link.invoice),
          bills.get(link.bill),
        ];
        if (invoice && bill)
          found.push({
            invoice: {
              entityId: link.invoiceEntity,
              recordId: link.invoice,
              company: seller,
            },
            bill: {
              entityId: link.billEntity,
              recordId: link.bill,
              company: buyer,
            },
            papers: { invoice, bill },
          });
      }
    }
    return { pairs: found, more: found.length < links.length };
  };
  /** One answer of the database about links (0385), or null. */
  const answerOf = <T>(
    view: RequestRuntimeView,
    call:
      | 'links($1,$2,$3,$4)'
      | 'pairs($1,$2,$3)'
      | 'between($1,$2,$3)'
      | 'did($1,$2,$3,$4,$5)',
    ...values: readonly unknown[]
  ) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ answer: T | null }>(
            `SELECT platform.intercompany_bill_${call} AS answer`,
            [view.release.releaseId, ...values],
          )
        ).rows[0]?.answer ?? null,
    );
  const idsOf = (
    view: RequestRuntimeView,
    which: 'naming_companies' | 'bill_buyers',
  ) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ ids: readonly string[] }>(
            `SELECT platform.intercompany_${which}($1) AS ids`,
            [view.release.releaseId],
          )
        ).rows[0]!.ids,
    );
  /** What this person's form made of the invoice before; null when it made
   * nothing. */
  const didOf = async (
    view: RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
    key: string,
  ): Promise<OwnBillDid | null> => {
    const did = await answerOf<OwnBillDid>(
      view,
      'did($1,$2,$3,$4,$5)',
      company,
      record.entityId,
      record.recordId,
      key,
    );
    return (
      did && {
        bill: did.bill,
        billEntity: did.billEntity,
        buyer: did.buyer,
        over: did.over,
      }
    );
  };
  /** Inside a list that is written as a whole nothing of ours is undone alone. */
  const insideList = (view: RequestRuntimeView) =>
    recordWriterAttempt(pool, trustedContextForRequestRuntimeView(view))
      ?.whole === true;
  /** What was done on the invoice before the bill is made. */
  const doneOn = async (
    view: RequestRuntimeView,
    company: string,
    { invoice, target }: Shape,
    recordId: string,
  ): Promise<OwnBillDraft['invoice']> => {
    const paper = (
      await papersOf(view, company, invoice, [recordId], target)
    ).get(recordId);
    return { credited: paper?.credited ?? null, owed: paper?.owed ?? null };
  };

  return {
    /** Whether the invoices of this type can become a bill at all. */
    declared: (view: RequestRuntimeView, entityId: string): boolean =>
      partsOf(view).some((one) => one.invoiceEntityId === entityId),

    /** What may be offered on this invoice; null: nothing is said at all. */
    async offer(
      view: RequestRuntimeView,
      company: string,
      record: { readonly entityId: string; readonly recordId: string },
    ): Promise<OwnBillOffer | null> {
      const shape = await shapeOf(view, record.entityId);
      if (!shape || !(await readsInvoice(view, company, shape))) return null;
      const facts = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          factsOf(
            client,
            view,
            company,
            record.entityId,
            record.recordId,
            'facts',
          ),
      );
      return facts && (await readsBill(view, facts.buyer, shape))
        ? { buyer: facts.buyer, stands: facts.standing, issued: facts.issued }
        : null;
    },

    /** The press, carried out and undone: what the person reads. */
    async review(
      view: RequestRuntimeView,
      company: string,
      record: { readonly entityId: string; readonly recordId: string },
    ): Promise<OwnBillPress | null> {
      if (insideList(view))
        throw new Error('Inside an open list this review would not be undone');
      const shape = await shapeOf(view, record.entityId);
      if (!shape || !(await readsInvoice(view, company, shape))) return null;
      try {
        const done = await doneOn(view, company, shape, record.recordId);
        return {
          status: 'ready',
          draft: await rehearseConfirmedSteps(
            pool,
            trustedContextForRequestRuntimeView(view),
            randomUUID(),
            () =>
              press(view, company, shape, record.recordId, randomUUID(), done),
          ),
        };
      } catch (error) {
        return answered(error);
      }
    },

    /** What this person's form with this key did already, however things stand
     * now; null where it did nothing. */
    did: didOf,

    /**
     * The person's yes to the review with this digest. Inside a list that is
     * written as a whole a refusal that comes after the first row is thrown, so
     * that the list ends and keeps nothing.
     */
    async make(
      view: RequestRuntimeView,
      company: string,
      record: { readonly entityId: string; readonly recordId: string },
      key: string,
      digest: string,
    ): Promise<OwnBillPress | null> {
      // First of all: it is this person's own, however their rights stand now.
      const did = await didOf(view, company, record, key);
      if (did) return { status: 'already', ...did };
      const shape = await shapeOf(view, record.entityId);
      if (!shape || !(await readsInvoice(view, company, shape))) return null;
      try {
        const done = await doneOn(view, company, shape, record.recordId);
        return {
          status: 'made',
          draft: await commitConfirmedSteps(
            pool,
            trustedContextForRequestRuntimeView(view),
            key,
            async () => {
              const draft = await press(
                view,
                company,
                shape,
                record.recordId,
                key,
                done,
              );
              if (draft.digest !== digest) throw new Changed();
              return draft;
            },
          ),
        };
      } catch (error) {
        if (
          insideList(view) &&
          (error instanceof Changed || error instanceof Refused)
        )
          throw error;
        // The same form pressed twice at once: the other one made it while this
        // one waited. Only now is it known, so it is asked again.
        const other = await didOf(view, company, record, key);
        return other ? { status: 'already', ...other } : answered(error);
      }
    },

    /** Both papers of a link, asked with either; null: say nothing. */
    async papers(
      view: RequestRuntimeView,
      company: string,
      record: { readonly entityId: string; readonly recordId: string },
    ): Promise<OwnPapersRead | null> {
      if (
        !partsOf(view).some(
          (one) =>
            one.invoiceEntityId === record.entityId ||
            one.billEntityId === record.entityId,
        )
      )
        return null;
      const link = await answerOf<Link>(
        view,
        'links($1,$2,$3,$4)',
        company,
        record.entityId,
        record.recordId,
      );
      return link ? ((await readPairs(view, [link])).pairs[0] ?? null) : null;
    },

    /** The last links of this company, on either side, and `more` when these are
     * not all: too many for one read, or one that is not shown. To somebody who
     * holds none of the other companies it is as if there were none. */
    async pairs(
      view: RequestRuntimeView,
      company: string,
      most = MOST_OWN_PAIRS,
    ): Promise<{
      readonly pairs: readonly OwnPapersRead[];
      readonly more: boolean;
    }> {
      const found = await answerOf<{ links: readonly Link[]; more: boolean }>(
        view,
        'pairs($1,$2,$3)',
        company,
        most,
      );
      if (!found) return { pairs: [], more: false };
      const { pairs, more } = await readPairs(view, found.links);
      return { pairs, more: found.more || more };
    },

    /**
     * For whatever adds companies up: what the linked papers of one pair
     * still owe at the end of a day, by the open items of that very day (never
     * by what stands now). `owedToSeller` stands on the seller's receivables,
     * `owedByBuyer` on the buyer's payables: the smaller of the two is what one
     * may take out, the rest does not match. All of the links or nothing: null
     * when this person may not see them all, or a type of theirs is not in the
     * part any more. Whoever reads null says so, and never shows it as 0.00.
     */
    async owedOnDay(
      view: RequestRuntimeView,
      accounts: OpenAccountsGateway,
      seller: string,
      buyer: string,
      day: string,
    ): Promise<
      | readonly {
          readonly currency: string;
          readonly owedToSeller: string;
          readonly owedByBuyer: string;
          /** The ledger's receivable of the seller and payable of the buyer that
           * day; null where the company's papers and its books do not agree. */
          readonly sellerBooks: string | null;
          readonly buyerBooks: string | null;
          /** TOGETHER-1: the invoices and their bills that were not open for the
           * same that day. */
          readonly papers: readonly LinkedPapers[];
        }[]
      | null
    > {
      const own = await answerOf<
        readonly { readonly invoice: string; readonly bill: string }[]
      >(view, 'between($1,$2,$3)', seller, buyer);
      if (!own) return null;
      if (!own.length) return [];
      /** A report runs to the end of its period: a day that has not come yet
       * reads as the company's today. */
      const until = async (
        request: Omit<Parameters<OpenAccountsGateway['read']>[1], 'day'>,
      ) => {
        const answer = await accounts.read(view, { ...request, day });
        return answer.kind === 'futureDay'
          ? accounts.read(view, request)
          : answer;
      };
      const [receivable, payable] = await Promise.all([
        until({
          direction: 'receivable',
          company: seller,
          itemsOf: own.map((l) => l.invoice),
        }),
        until({
          direction: 'payable',
          company: buyer,
          itemsOf: own.map((l) => l.bill),
        }),
      ]);
      if (receivable.kind !== 'accounts' || payable.kind !== 'accounts')
        return null;
      const [to, by] = [receivable.open ?? [], payable.open ?? []];
      const amount = (rows: typeof to, currency: string) =>
        rows.find((r) => r.currency === currency)?.amount ?? '0';
      const books = ({ ledger }: typeof receivable, currency: string) => {
        const row =
          ledger?.kind === 'compared'
            ? ledger.rows.find((r) => r.currency === currency)
            : undefined;
        return row?.difference && Number(row.difference) === 0
          ? row.ledger
          : null;
      };
      const papersIn = (currency: string): LinkedPapers[] =>
        // One row for an invoice, with the bill of it that stands that day: one
        // that was voided and made again has two links.
        [...Map.groupBy(own, ({ invoice }) => invoice)].flatMap(
          ([invoice, links]) => {
            const bill = (
              links.find((l) => payable.openPapers?.has(l.bill)) ?? links[0]!
            ).bill;
            const [one, other] = [
              receivable.openPapers?.get(invoice),
              payable.openPapers?.get(bill),
            ].map((paper) =>
              paper?.currency === currency ? paper : undefined,
            );
            const open = [one, other].map((paper) => paper?.amount ?? '0');
            return Number(open[0]) === Number(open[1])
              ? []
              : [
                  {
                    invoice: { number: one?.number ?? null, open: open[0]! },
                    bill: { number: other?.number ?? null, open: open[1]! },
                  },
                ];
          },
        );
      return [...new Set([...to, ...by].map((r) => r.currency))]
        .sort()
        .map((currency) => ({
          currency,
          owedToSeller: amount(to, currency),
          owedByBuyer: amount(by, currency),
          sellerBooks: books(receivable, currency),
          buyerBooks: books(payable, currency),
          papers: papersIn(currency),
        }));
    },

    /**
     * TOGETHER-1: between which of these companies this person reads every
     * invoice, every bill and every credit of either, none of it hidden, and
     * where no cost of goods is hidden from them. Said by the rights alone,
     * whether there is a paper or not: `unread` names the pairs that are not. A
     * pair of which one kind of paper is not read is unread whole.
     *
     * A kind that was taken off in Customize is read on between two companies
     * that have links of it: its papers stay, and would count twice. Between
     * every other two of these it is asked for as well, so that an invoice of
     * it without a bill is still named; who may not read it there keeps what
     * else the two have. Only when a type of such links cannot be read by
     * anybody any more, it is left out alone: `gone`, for whoever may read both
     * types; for others it is unread.
     */
    async readBetween(
      view: RequestRuntimeView,
      companies: readonly string[],
      /** Of which types the links between them are (0443). */
      links: ReadsBetween['pairs'],
    ): Promise<ReadsBetween> {
      const pairs: ReadsBetween['pairs'][number][] = [];
      const unread = new Map<string, readonly [string, string]>();
      const gone = new Set<string>();
      const parts = partsOf(view);
      const items = itemsOf(view);
      // A kind that is declared now stands last, so it is the one that is kept.
      const kinds = new Map(
        [
          ...links.map((one) => ({
            invoiceType: one.invoice,
            billType: one.bill,
            part: undefined,
          })),
          ...parts.map((part) => ({
            invoiceType: part.invoiceEntityId,
            billType: part.billEntityId,
            part,
          })),
        ].map((kind) => [`${kind.invoiceType} ${kind.billType}`, kind]),
      );
      const everyPair = companies.flatMap((seller) =>
        companies.flatMap((buyer) =>
          seller === buyer ? [] : [{ seller, buyer }],
        ),
      );
      for (const { invoiceType, billType, part } of kinds.values()) {
        const [invoice, bill] = [invoiceType, billType].map((type) =>
          items.find((item) => item.entityId === type && item.lines),
        );
        const linked = links.filter(
          (one) => one.invoice === invoiceType && one.bill === billType,
        );
        const between = invoice && bill ? everyPair : linked;
        const sells = new Set<string>();
        const buys = new Set<string>();
        for (const company of new Set(between.map(({ seller }) => seller)))
          if (
            invoice && bill
              ? (await readsInvoice(view, company, { part, invoice })) &&
                (await readsCredits(view, company, invoice))
              : await readsWhole(view, company, [invoiceType], [])
          )
            sells.add(company);
        for (const company of new Set(between.map(({ buyer }) => buyer)))
          if (
            invoice && bill
              ? (await readsBill(view, company, { part, bill })) &&
                (await readsCredits(view, company, bill))
              : await readsWhole(view, company, [billType], [])
          )
            buys.add(company);
        for (const { seller, buyer } of between)
          if (!(sells.has(seller) && buys.has(buyer))) {
            if (
              part ||
              linked.some((one) => one.seller === seller && one.buyer === buyer)
            )
              unread.set(`${seller} ${buyer}`, [seller, buyer]);
          } else if (invoice && bill)
            pairs.push({ seller, invoice: invoiceType, buyer, bill: billType });
          else gone.add(typeLabel(view, invoiceType));
      }
      const costs = [
        ...itemCostFieldIds(view),
        ...parsePinnedOperationCatalog(
          view.projections.operation.payload,
        ).flatMap((op) => {
          const cost = (
            op as {
              documentPosting?: { roles?: { unitCost?: unknown } };
            }
          ).documentPosting?.roles?.unitCost;
          return typeof cost === 'string' ? [cost] : [];
        }),
      ];
      const costed: string[] = [];
      for (const company of companies)
        if (
          !(await fieldsHiddenFromRoles(policy, view, costs, [company])).length
        )
          costed.push(company);
      return {
        pairs: pairs.filter(
          ({ seller, buyer }) => !unread.has(`${seller} ${buyer}`),
        ),
        unread: [...unread.values()],
        gone: [...gone],
        noKind: kinds.size === 0,
        costed,
      };
    },

    /** Our other companies and the records that stand for them here. */
    async companies(
      view: RequestRuntimeView,
      company: string,
    ): Promise<OwnCompanies | null> {
      const parts = partsOf(view);
      if (!parts.length) return null;
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ others: OwnCompanyNames[] | null }>(
            'SELECT platform.intercompany_parties_read($1,$2) AS others',
            [view.release.releaseId, company],
          ),
      );
      const others = rows[0]?.others;
      if (!others) return null;
      const items = itemsOf(view);
      const target = await storageOf(pool, view);
      const partyOf = (entityId: string) =>
        target.relations.find(
          (r) =>
            r.relationId ===
            items.find((i) => i.entityId === entityId)?.counterpartyRelationId,
        )?.targetEntityId;
      const each = (ids: readonly string[]) => [
        ...new Set(ids.map(partyOf).filter((id) => id !== undefined)),
      ];
      return {
        entities: {
          customer: each(parts.map((one) => one.invoiceEntityId)),
          supplier: each(parts.map((one) => one.billEntityId)),
        },
        others,
      };
    },

    /** Companies in whose books this person may say who is who. */
    namingCompanies: (view: RequestRuntimeView) =>
      idsOf(view, 'naming_companies'),
    /** Companies this person may make such a bill in. */
    buyers: (view: RequestRuntimeView) => idsOf(view, 'bill_buyers'),
    /** Whether the form with this key said something of this record before. */
    named: (
      view: RequestRuntimeView,
      record: { readonly entityId: string; readonly recordId: string },
      key: string,
    ): Promise<boolean> =>
      withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ did: boolean }>(
              'SELECT platform.intercompany_party_did($1,$2,$3) AS did',
              [record.entityId, record.recordId, key],
            )
          ).rows[0]?.did === true,
      ),

    /** The person's yes: all of these changes, or none. */
    async name(
      view: RequestRuntimeView,
      company: string,
      changes: readonly OwnCompanyChange[],
      key: string,
    ): Promise<number> {
      return withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => {
          let changed = 0;
          // What is taken away first: a record may move from one to another.
          for (const one of [...changes].sort(
            (a, b) => Number(a.record !== null) - Number(b.record !== null),
          )) {
            const { rows } = await client.query<{ changed: boolean }>(
              `SELECT platform.${NAME_OWN_COMPANY}($1,$2,$3,$4,$5,$6,$7,$8) AS changed`,
              [
                view.release.releaseId,
                company,
                one.company,
                one.side,
                one.entity,
                one.record,
                one.shown,
                key,
              ],
            );
            if (rows[0]?.changed) changed += 1;
          }
          return changed;
        },
      );
    },
  };
}
export type OwnCompanyBills = ReturnType<typeof ownCompanyBills>;
