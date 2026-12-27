/**
 * INTERCO-BILL-1: an issued invoice to one of our own companies becomes a DRAFT
 * bill there, once. The bill and each of its lines are made by their own create,
 * with the person's own rights in the buying company; the link is written by the
 * database after it compared the draft with the invoice line by line (0362). All
 * of it is one transaction. The review a person reads is that very press, undone.
 *
 * Whoever may not read the invoice whole, or may not make and read such a bill in
 * the other company, gets `null` from every function here: the pages then show
 * nothing at all, and nobody learns that there is another company.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  boundOwnCompanyBills,
  type BoundOwnCompanyBill,
  type OwnPaper,
  type OwnPapers,
} from '../../canonical-model/src/own-company-bills.js';
import {
  isOpenItemIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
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
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';

/** Lines one press makes: each is a write of its own in one transaction. */
export const MOST_OWN_LINES = 100;
/** Money that came in or went out is no credit (as `open-item.ts` has it). */
const MONEY_ROLES: ReadonlySet<string> = new Set([
  'northstar.ledger:role.cash',
  'northstar.ledger:role.undeposited_funds',
]);

/** What the database answers of one invoice (0362 `intercompany_bill_facts`). */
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
  readonly taxed: boolean;
  readonly otherCurrency: boolean;
  readonly bill: string | null;
  readonly requestKey: string | null;
  readonly standing: boolean;
}
export type OwnBillStop =
  | 'billStands'
  | 'notIssued'
  | 'taxed'
  | 'otherCurrency'
  | 'noLines'
  | 'tooManyLines'
  | 'supplierMissing';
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

/** What the button of an invoice's page needs. */
export interface OwnBillOffer {
  readonly buyer: string;
  readonly stands: boolean;
  readonly issued: boolean;
}
export interface OwnBillLine {
  readonly amount: string;
  /** The copied cells, in the order of the design: text as it is stored. */
  readonly cells: readonly (string | null)[];
}
/** The draft as the engine made it, and undid it again. */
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
  /** For each copied cell, the cell of the bill's line it goes into. */
  readonly copied: readonly string[];
  /** The labels of those cells, as the bill's own page names them. */
  readonly heads: readonly string[];
  /** Of them, each link and the record type it names. */
  readonly links: readonly (readonly [cell: string, entityId: string])[];
  readonly lines: readonly OwnBillLine[];
  /** Stands for all of it: the press compares it before it commits. */
  readonly digest: string;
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
  readonly customerEntities: readonly string[];
  readonly supplierEntities: readonly string[];
  readonly others: readonly OwnCompanyNames[];
}
export interface OwnCompanyChange {
  readonly company: string;
  readonly side: 'customer' | 'supplier';
  readonly entity: string;
  /** Null: no record stands for it any more. */
  readonly record: string | null;
}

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
    { part, invoice }: Shape,
  ) =>
    readsWhole(
      view,
      company,
      [invoice.entityId, invoice.lines!.entityId],
      [
        ...cellsOf(invoice),
        ...part.copies.map((c) => c.from),
        part.invoiceDates.documentDateFieldId,
        part.invoiceDates.dueDateFieldId,
      ],
    );
  const readsBill = (
    view: RequestRuntimeView,
    company: string,
    { part, bill }: Shape,
  ) =>
    readsWhole(
      view,
      company,
      [bill.entityId, bill.lines!.entityId],
      [...cellsOf(bill), ...part.copies.map((c) => c.to)],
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
  ): Promise<OwnBillDraft> => {
    const { part, invoice, bill, target } = shape;
    const context = trustedContextForRequestRuntimeView(view);
    const { facts, head, lines } = await withRecordWrite(
      pool,
      context,
      async (client) => {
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
            await client.query<OwnBillLine>(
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
    /** Without zeros at its end, as a form gives an amount. */
    const given = (value: string | null) =>
      value !== null && /^-?\d+\.\d+$/u.test(value)
        ? value.replace(/\.?0+$/u, '')
        : value;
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
      supplier: facts.supplier!,
      supplierEntity: facts.supplierEntity,
      reference: facts.number,
      date: head.date,
      due: part.billDates.dueDateFieldId === undefined ? null : head.due,
      currency: facts.currency,
      total: facts.total,
      copied: part.copies.map((c) => c.to),
      lines,
    };
    return {
      ...draft,
      billId,
      heads: part.heads,
      links: part.copies.flatMap(({ to }) => {
        const link = target.relations.find((r) => r.relationId === to);
        return link ? [[to, link.targetEntityId] as const] : [];
      }),
      digest: createHash('sha256')
        .update(JSON.stringify([company, recordId, facts.revision, draft]))
        .digest('hex'),
    };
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

  /** What credits took off a paper; null when this person may not see them. */
  const creditedOf = async (
    view: RequestRuntimeView,
    company: string,
    item: OpenItemTypeBinding,
    recordId: string,
    target: StorageTargetPayloadV1,
  ): Promise<string | null> => {
    const storage = new LineStockStorage(target);
    const named = itemsOf(view).filter(
      (one) => one.credits?.invoice.entityId === item.entityId,
    );
    const used = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).flatMap((op) => {
      const binding = 'openItem' in op ? op.openItem : undefined;
      return op.lifecycle === 'active' &&
        binding?.bindingVersion === 'openItem.apply/v1' &&
        binding.target.entityId === item.entityId &&
        !named.some((one) => one.entityId === binding.source.entityId) &&
        !MONEY_ROLES.has(
          binding.source.posting?.counterRole.defaultRoleId ?? '',
        )
        ? [{ application: binding.application, source: binding.source }]
        : [];
    });
    const types = [
      ...named.map((one) => one.entityId),
      ...used.flatMap((one) => [one.application.entityId, one.source.entityId]),
    ];
    if (!types.length) return '0';
    if (
      !(await readsWhole(
        view,
        company,
        [...new Set(types)],
        [
          ...named.flatMap((one) => [one.totalFieldId, one.stateFieldId]),
          ...used.map((one) => one.application.amountFieldId),
        ],
      ))
    )
      return null;
    const values: unknown[] = [recordId, company];
    const state = (entityId: string, fieldId: string) => {
      const entity = storage.entity(entityId);
      const derived = entity.derivedStateFields?.find(
        (d) => d.fieldId === fieldId,
      )?.physicalName;
      return derived ? `"${derived}"` : storage.column(entity, fieldId);
    };
    const sums = [
      // A credit note that names the invoice counts whole once it is issued,
      // whether it was used on it yet or not.
      ...named.map((one) => {
        const entity = storage.entity(one.entityId);
        values.push([one.states.draft, one.states.void]);
        return `SELECT ${storage.column(entity, one.totalFieldId)} AS amount FROM ${storage.table(entity)}
                 WHERE ${storage.relation(entity, one.credits!.invoiceRelationId)} = $1::uuid AND ${storage.company(entity)} = $2::uuid
                   AND ${storage.archived(entity)} IS NULL AND ${state(one.entityId, one.stateFieldId)}::text <> ALL($${String(values.length)}::text[])`;
      }),
      ...used.map(({ application }) => {
        const entity = storage.entity(application.entityId);
        return `SELECT ${storage.column(entity, application.amountFieldId)} AS amount FROM ${storage.table(entity)}
                 WHERE ${storage.relation(entity, application.targetRelationId)} = $1::uuid AND ${storage.company(entity)} = $2::uuid
                   AND ${storage.archived(entity)} IS NULL`;
      }),
    ];
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{ amount: string }>(
        `SELECT coalesce(sum(x.amount), 0)::text AS amount FROM (${sums.join(' UNION ALL ')}) x`,
        values,
      ),
    );
    return rows[0]!.amount;
  };

  const paperOf = async (
    view: RequestRuntimeView,
    company: string,
    item: OpenItemTypeBinding,
    recordId: string,
    target: StorageTargetPayloadV1,
  ): Promise<OwnPaper | null> => {
    const storage = new LineStockStorage(target);
    const head = storage.entity(item.entityId);
    const line = storage.entity(item.lines!.entityId);
    const derived = head.derivedStateFields?.find(
      (d) => d.fieldId === item.stateFieldId,
    )?.physicalName;
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{
        state: string;
        gone: boolean;
        number: string;
        currency: string;
        total: string | null;
        balance: string | null;
        lines: string;
      }>(
        `SELECT h.${derived ? `"${derived}"` : storage.column(head, item.stateFieldId)}::text AS state,
                h.${storage.archived(head)} IS NOT NULL AS gone, coalesce(h.${storage.column(head, item.numberFieldId)}::text, '') AS number,
                h.${storage.column(head, item.currencyFieldId)}::text AS currency, h.${storage.column(head, item.totalFieldId)}::text AS total,
                h.${storage.column(head, item.balanceFieldId)}::text AS balance,
                (SELECT coalesce(sum(l.${storage.column(line, item.lines!.amountFieldId)}), 0)::text FROM ${storage.table(line)} l
                  WHERE l.${storage.relation(line, item.lines!.relationId)} = h.${storage.id(head)} AND l.${storage.archived(line)} IS NULL) AS lines
           FROM ${storage.table(head)} h
          WHERE h.${storage.id(head)} = $1::uuid AND h.${storage.company(head)} = $2::uuid`,
        [recordId, company],
      ),
    );
    const row = rows[0];
    if (!row) return null;
    const state = row.gone
      ? 'removed'
      : row.state === item.states.void
        ? 'void'
        : row.state === item.states.draft
          ? 'draft'
          : 'issued';
    return {
      state,
      number: row.number,
      currency: row.currency,
      total: state === 'issued' ? (row.total ?? row.lines) : row.lines,
      owed: state === 'issued' ? row.balance : null,
      credited:
        state === 'issued'
          ? await creditedOf(view, company, item, recordId, target)
          : '0',
    };
  };

  return {
    /** Whether the invoices of this type can become a bill at all. */
    declared: (view: RequestRuntimeView, entityId: string): boolean =>
      partsOf(view).some((one) => one.invoiceEntityId === entityId),

    /** What the invoice's page may offer; null: nothing is said at all. */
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
      const shape = await shapeOf(view, record.entityId);
      if (!shape || !(await readsInvoice(view, company, shape))) return null;
      try {
        return {
          status: 'ready',
          draft: await rehearseConfirmedSteps(
            pool,
            trustedContextForRequestRuntimeView(view),
            randomUUID(),
            () => press(view, company, shape, record.recordId, randomUUID()),
          ),
        };
      } catch (error) {
        return answered(error);
      }
    },

    /** The person's yes to the review with this digest. */
    async make(
      view: RequestRuntimeView,
      company: string,
      record: { readonly entityId: string; readonly recordId: string },
      key: string,
      digest: string,
    ): Promise<OwnBillPress | null> {
      const shape = await shapeOf(view, record.entityId);
      if (!shape || !(await readsInvoice(view, company, shape))) return null;
      try {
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
              );
              if (draft.digest !== digest) throw new Changed();
              return draft;
            },
          ),
        };
      } catch (error) {
        return answered(error);
      }
    },

    /** Both papers of a link, from the page of either; null: say nothing. */
    async papers(
      view: RequestRuntimeView,
      company: string,
      record: { readonly entityId: string; readonly recordId: string },
    ): Promise<OwnPapersRead | null> {
      const parts = partsOf(view).filter(
        (one) =>
          one.invoiceEntityId === record.entityId ||
          one.billEntityId === record.entityId,
      );
      if (!parts.length) return null;
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{
            link: null | {
              invoiceEntity: string;
              invoice: string;
              seller: string;
              billEntity: string;
              bill: string;
              buyer: string;
            };
          }>('SELECT platform.intercompany_bill_links($1,$2,$3,$4) AS link', [
            view.release.releaseId,
            company,
            record.entityId,
            record.recordId,
          ]),
      );
      const link = rows[0]?.link;
      const shape = link ? await shapeOf(view, link.invoiceEntity) : null;
      if (
        !link ||
        !shape ||
        !(await readsInvoice(view, link.seller, shape)) ||
        !(await readsBill(view, link.buyer, shape))
      )
        return null;
      const [invoice, bill] = [
        await paperOf(
          view,
          link.seller,
          shape.invoice,
          link.invoice,
          shape.target,
        ),
        await paperOf(view, link.buyer, shape.bill, link.bill, shape.target),
      ];
      return invoice && bill
        ? {
            invoice: {
              entityId: link.invoiceEntity,
              recordId: link.invoice,
              company: link.seller,
            },
            bill: {
              entityId: link.billEntity,
              recordId: link.bill,
              company: link.buyer,
            },
            papers: { invoice, bill },
          }
        : null;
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
        customerEntities: each(parts.map((one) => one.invoiceEntityId)),
        supplierEntities: each(parts.map((one) => one.billEntityId)),
        others,
      };
    },

    /** The person's yes: all of these changes, or none. */
    async name(
      view: RequestRuntimeView,
      company: string,
      changes: readonly OwnCompanyChange[],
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
              'SELECT platform.intercompany_party_name($1,$2,$3,$4,$5,$6) AS changed',
              [
                view.release.releaseId,
                company,
                one.company,
                one.side,
                one.entity,
                one.record,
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
