/**
 * LINE-OWED-1: what a record's stock lines ordered, took, got back and are
 * still owed, for the signed-in person. Every fact is read through that
 * person's own list queries, so their grants, company and withheld fields
 * decide; nothing here reads a table. The arithmetic is the Take step's own
 * (`lineStockPosition`). A read that is refused, withheld or incomplete makes
 * the whole table `withheld`: a figure is never guessed and never 0 instead.
 *
 * It decides nothing: Take reads and checks everything again under its lock.
 */
import {
  decimalUnits,
  lineStockFigures,
  unitsDecimal,
  type LineStockBinding,
  type LineStockFigures,
  type LineStockSlipLine,
} from '../../canonical-model/src/line-stock.js';
import {
  comparedAmounts,
  type ComparedAmounts,
  type LineCredits,
  handTypedSentences,
  notFromStockSentence,
  lineTotalSentences,
} from '../../canonical-model/src/taken-billing-words.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import type { Pool } from 'pg';
import {
  DOCGEN_CAPABILITY,
  type DocumentGenerationBillTarget,
} from '../../canonical-model/src/document-generation.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestRead } from './request-context.js';
import { storageOf } from './charge-so-far.js';
import { handTypedBills, issueOf } from './docgen-hand-typed.js';
import {
  amountsOf,
  creditNumbers,
  creditsByQuantity,
  creditTypesOf,
  draftedElsewhere,
  draftReads,
  invoiceTypesOf,
  type UnmeasuredCredit,
} from './docgen-open-drafts.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
} from './line-stock-guard.js';

/** More slips or lines than a page can read whole are not summed in part. */
const MAXIMUM_SLIPS = 100;
const MAXIMUM_ROWS = 1000;

const unavailable = (): never => {
  throw new Error('LINE_STOCK_FIGURES_UNAVAILABLE');
};
const queryOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_list`;
const getOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_get`;
const fieldOf = (entityId: string, suffix: string) =>
  `${entityId.replace(':entity.', ':field.')}_${suffix}`;

function cell(row: SemanticRecordDto, fieldId: string): string | null {
  if (row.withheldFieldIds?.includes(fieldId) || !(fieldId in row.values))
    return unavailable();
  const value = row.values[fieldId];
  return value === null || value === undefined ? null : String(value);
}
/** A fact that is only words beside a figure: null when it is not readable. */
const readable = (row: SemanticRecordDto, fieldId: string): string | null => {
  const value = row.withheldFieldIds?.includes(fieldId)
    ? null
    : row.values[fieldId];
  return typeof value === 'string' && value !== '' ? value : null;
};
const required = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? unavailable() : value;
/** A stored decimal arrives at its column's scale; its value is kept exactly. */
const exact = (value: string | null) =>
  value !== null && value.includes('.') ? value.replace(/\.?0+$/u, '') : value;
const linked = (row: SemanticRecordDto, relationId: string) =>
  row.relationLabels?.[relationId];

/** A few reads at a time: a page never takes every pool connection at once. */
export async function inBatches<T, R>(
  values: readonly T[],
  read: (value: T) => Promise<R>,
): Promise<R[]> {
  const found: R[] = [];
  for (let at = 0; at < values.length; at += 4)
    found.push(...(await Promise.all(values.slice(at, at + 4).map(read))));
  return found;
}

export function lineStockPositionRead(
  queries: Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>,
  pool?: Pool,
) {
  return async (
    view: RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
  ): Promise<readonly LineStockFigures[]> => {
    const catalog = view.projections.operation.payload;
    const bindings = frozenLineStockBindings(catalog).filter(
      ({ binding }) => binding.host.entity === record.entityId,
    );
    return Promise.all(
      bindings.map(async ({ operationId, binding }) => {
        const base = { takeOperationId: operationId, noun: binding.noun };
        try {
          const buttons = takenButtons(view, binding, operationId);
          const { cautions, ...figures } = await figuresOf(
            queries,
            view,
            company,
            record.recordId,
            operationId,
            binding,
          );
          // A figure that cannot be read is left out, never shown as 0.
          const billed =
            pool &&
            (await billedQuantities(
              queries,
              pool,
              view,
              company,
              record.recordId,
              operationId,
              binding,
              figures.lines.map((line) => line.lineId),
            ).catch(() => null));
          // Only when there is something to bill, as the press itself says it.
          const typed = new Map<string, readonly string[]>();
          if (
            pool &&
            billed &&
            figures.lines.some((line) => {
              const claimed = billed.get(line.lineId)?.quantity;
              return (
                claimed !== undefined &&
                decimalUnits(line.taken) - decimalUnits(line.putBack) >
                  decimalUnits(claimed)
              );
            })
          )
            for (const button of buttons)
              typed.set(
                button.operationId,
                await typedCautions(
                  queries,
                  pool,
                  view,
                  company,
                  record,
                  button,
                ).catch(() => [
                  'Bills typed by hand could not be checked; look for one that already charges for these goods.',
                ]),
              );
          return {
            ...base,
            status: 'ready' as const,
            ...figures,
            ...(buttons.length && {
              billing: await inBatches(buttons, async (button) => {
                const compared = comparedAmounts(
                  view.projections.surface.payload,
                  button.label,
                  button.lines,
                );
                return {
                  operationId: button.operationId,
                  unnamedTotal: compared.unnamed,
                  cautions: [
                    ...(compared.unnamed ? [compared.unnamed] : []),
                    ...(await cautions(button, compared.amounts)),
                    ...(typed.get(button.operationId) ?? []),
                  ],
                };
              }),
            }),
            ...(billed && {
              lines: figures.lines.map((line) => ({
                ...line,
                billed: billed.get(line.lineId)?.quantity ?? null,
                ...(billed.get(line.lineId)?.credit && {
                  credit: billed.get(line.lineId)!.credit,
                }),
              })),
            }),
          };
        } catch {
          return { ...base, status: 'withheld' as const };
        }
      }),
    );
  };
}

/**
 * BILL-TAKEN-1: bills with lines typed by hand that may charge for the same
 * goods. Asked only after `billedQuantities` found that the person may read
 * every bill type of these buttons; an amount adds up the bill's lines, so it
 * is told only to a person who may read those too.
 */
async function typedCautions(
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
  button: TakenButton,
): Promise<readonly string[]> {
  const issue = issueOf(
    view.projections.operation.payload,
    button.documentEntityId,
  );
  if (!issue?.item.lines) return unavailable();
  const amounts =
    (await queries.previewEligibility(
      view,
      getOf(issue.item.lines.entityId),
      company,
    )) === 'eligible';
  const storage = await storageOf(pool, view);
  return handTypedSentences(
    'this record',
    await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        handTypedBills(
          client,
          storage,
          issue,
          button,
          record.entityId,
          record.recordId,
          company,
        ),
    ),
    amounts,
  );
}

interface TakenButton {
  readonly operationId: string;
  readonly label: string;
  readonly documentEntityId: string;
  readonly counterpartyRelationId: string;
  readonly currency: DocumentGenerationBillTarget['currency'];
  readonly lines: {
    readonly priceFieldId: string;
    readonly totalFieldId?: string | undefined;
  };
}
/** The released buttons that bill what this Take took. */
function takenButtons(
  view: RequestRuntimeView,
  binding: LineStockBinding,
  takeOperationId: string,
): readonly TakenButton[] {
  return (
    (
      view.projections.surface.payload as {
        documentGenerations?: readonly {
          operationId: string;
          label: string;
          sourceEntityId: string;
          target: {
            documentEntityId?: string;
            counterpartyRelationId?: string;
            currency?: TakenButton['currency'];
            lines?: TakenButton['lines'] & {
              kind?: string;
              takeOperationId?: string;
            };
          };
        }[];
      }
    ).documentGenerations ?? []
  ).flatMap(({ operationId, label, sourceEntityId, target }) =>
    sourceEntityId === binding.host.entity &&
    target.documentEntityId &&
    target.counterpartyRelationId &&
    target.currency &&
    target.lines?.kind === 'taken' &&
    target.lines.takeOperationId === takeOperationId
      ? [
          {
            operationId,
            label,
            documentEntityId: target.documentEntityId,
            counterpartyRelationId: target.counterpartyRelationId,
            currency: target.currency,
            lines: target.lines,
          },
        ]
      : [],
  );
}

/**
 * What bills drafted by a button claim of each line, draft and issued, not
 * void. Only where a released button bills what this Take took (lane
 * BILL-TAKEN-1 declares it and stores the quantities) and only for a person
 * who may read every bill type it bills to; otherwise null and no column.
 */
async function billedQuantities(
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  hostId: string,
  takeOperationId: string,
  binding: LineStockBinding,
  lineIds: readonly string[],
): Promise<ReadonlyMap<
  string,
  { readonly quantity: string; readonly credit?: LineCredits }
> | null> {
  const targets = takenButtons(view, binding, takeOperationId).map(
    (button) => button.documentEntityId,
  );
  if (!targets.length) return null;
  for (const entityId of new Set(targets))
    if (
      (await queries.previewEligibility(view, getOf(entityId), company)) !==
      'eligible'
    )
      return null;
  // The key every such claim of this record starts with (`billKeyPrefix`).
  const prefix = `${JSON.stringify([
    '$taken',
    binding.host.entity,
    binding.host.lines,
    hostId,
  ]).slice(0, -1)},`;
  // Before the read opens: one request never holds two connections. A credit
  // note is told by number and amount only to a person who may read it.
  const toldCredits: ReturnType<typeof creditTypesOf>[number][] = [];
  for (const type of creditTypesOf(view.projections.operation.payload)) {
    const answers: string[] = [];
    for (const entityId of draftReads(type))
      answers.push(
        await queries.previewEligibility(view, getOf(entityId), company),
      );
    if (answers.every((answer) => answer === 'eligible'))
      toldCredits.push(type);
  }
  const storage = await storageOf(pool, view);
  const { claims, whole, numbers } = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => {
      const claims = (
        await client.query<{
          id: string;
          line: string | null;
          quantity: string | null;
          issued: boolean;
          credited: string;
          credited_minor: string;
          amount_minor: string | null;
          unmeasured: readonly UnmeasuredCredit[];
          out: string;
        }>(
          `SELECT s.line_id::text AS id, to_jsonb(s)->>'origin_line_id' AS line,
                  trim_scale((to_jsonb(s)->>'quantity')::numeric - s.credited)::text AS quantity, s.issued,
                  trim_scale(s.credited)::text AS credited, s.credited_unmeasured AS unmeasured,
                  s.credited_minor::text, s.amount_minor::text, trim_scale(coalesce(o.quantity_out, 0))::text AS out
             FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s
             LEFT JOIN LATERAL north_star_internal.stock_line_out($2, ARRAY[s.quantity_line_id]) o ON true
            WHERE NOT s.released`,
          [DOCGEN_CAPABILITY, company, prefix],
        )
      ).rows;
      // A live row of the line that claims no quantity bills all of it.
      const whole = await client.query<{ line: string }>(
        `SELECT DISTINCT l.id::text AS line FROM unnest($1::uuid[]) l(id)
          CROSS JOIN LATERAL platform.open_item_supplied_by_source($2, l.id) s
          WHERE s.line_id <> ALL ($3::uuid[])`,
        [lineIds, binding.host.lineEntity, claims.map((claim) => claim.id)],
      );
      // On a removed draft, or as a removed line, the goods are free again:
      // the next press bills them, so they are not shown as billed.
      const drafted = claims.filter((claim) => !claim.issued);
      const at = drafted.length
        ? await draftedElsewhere(
            client,
            storage,
            invoiceTypesOf(view.projections.operation.payload, ''),
            trustedContextForRequestRuntimeView(view),
            drafted.map((claim) => claim.id),
          )
        : undefined;
      return {
        claims: claims.filter((claim) => at?.get(claim.id)?.live !== false),
        whole: new Set(whole.rows.map((row) => row.line)),
        numbers: await creditNumbers(
          client,
          storage,
          toldCredits,
          trustedContextForRequestRuntimeView(view),
          claims.flatMap((claim) => claim.unmeasured),
        ),
      };
    },
  );
  const sums = new Map<string, bigint>();
  const credits = new Map<string, LineCredits>();
  const offered = targets.some((document) =>
    creditsByQuantity(view.projections.operation.payload, document),
  );
  // What credit notes took back by quantity is off `quantity` already.
  for (const claim of claims) {
    const { line, quantity, unmeasured } = claim;
    if (line === null || quantity === null) return null;
    sums.set(line, (sums.get(line) ?? 0n) + decimalUnits(quantity));
    const before = credits.get(line);
    const more = decimalUnits(quantity) - decimalUnits(claim.out);
    const amounts = amountsOf(unmeasured, numbers);
    // What came back, where a credit without a quantity stands on that bill.
    const back = more > 0n && amounts.length ? more : 0n;
    const left = unmeasured.reduce(
      (n, c) => n - BigInt(c.amountMinor),
      BigInt(claim.amount_minor ?? '0') - BigInt(claim.credited_minor),
    );
    credits.set(line, {
      credited:
        !!before?.credited || amounts.length > 0 || claim.credited !== '0',
      offered,
      // Those of bills whose goods came back; the rest only stand.
      amounts: [...(before?.amounts ?? []), ...(back ? amounts : [])],
      standing: [...(before?.standing ?? []), ...(back ? [] : amounts)],
      creditable: (before?.creditable ?? true) && (!back || left > 0n),
      back: unitsDecimal(decimalUnits(before?.back ?? '0') + back),
      // Credited by quantity, and never came back.
      stillOut: unitsDecimal(
        decimalUnits(before?.stillOut ?? '0') +
          (claim.credited !== '0' && more < 0n ? -more : 0n),
      ),
    });
  }
  return new Map(
    lineIds
      .filter((line) => !whole.has(line))
      .map((line) => {
        const credit = credits.get(line);
        return [
          line,
          {
            quantity: unitsDecimal(sums.get(line) ?? 0n),
            ...(credit && { credit }),
          },
        ];
      }),
  );
}

async function figuresOf(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
  hostId: string,
  takeOperationId: string,
  binding: LineStockBinding,
) {
  const catalog = view.projections.operation.payload;
  const machines = lineStockMachines(catalog, takeOperationId, binding);
  const issue = (
    catalog as {
      operations: readonly {
        operationId: string;
        documentPosting?: {
          lines: { relation: string };
          roles: Record<string, string>;
        };
      }[];
    }
  ).operations.find(
    (o) => o.operationId === binding.slip.issueOperation,
  )?.documentPosting;
  if (!issue) return unavailable();
  const { host } = binding;
  const ns = host.entity.split(':')[0]!;
  const item = `${ns}:entity.item`;
  const slipLineEntity = issue.lines.relation
    .replace(':relation.', ':entity.')
    .replace(/_parent$/u, '');

  /** Every live row of one list under one exact record, whole or not at all. */
  const rowsOf = async (
    entityId: string,
    scope: 'parentScope' | 'referenceScope',
    relationId: string,
    recordId: string,
    labels: readonly { relationId: string; of: string; fieldId: string }[],
  ): Promise<readonly SemanticRecordDto[]> => {
    const queryId = queryOf(entityId);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      definition?.queryType !== 'list' ||
      definition.sourceEntityId !== entityId ||
      definition.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      return unavailable();
    const rows: SemanticRecordDto[] = [];
    let cursor: string | null = null;
    do {
      const read: ReturnType<
        typeof requireSharedListResult<SemanticRecordDto>
      > = requireSharedListResult(
        await queries.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            [definition.legalEntityScope.operand.parameterId]: company,
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: definition.maximumResultCount,
              search: '',
              sort: [],
              relationLabels: labels.map((label) => ({
                relationId: label.relationId,
                queryId: queryOf(label.of),
                fieldId: label.fieldId,
              })),
              [scope]: { relationId, recordId },
            } as unknown as ImmutableJsonValue,
          },
        }),
      );
      const applied = read.listCoverage[scope];
      if (
        applied?.relationId !== relationId ||
        applied.recordId !== recordId ||
        read.records.some((row) => row.entityId !== entityId || row.archived)
      )
        return unavailable();
      rows.push(...read.records);
      const next = read.listCoverage.nextCursor;
      if (
        rows.length > MAXIMUM_ROWS ||
        (read.listCoverage.hasMore &&
          (!read.records.length || next === null || next === cursor))
      )
        return unavailable();
      cursor = next;
    } while (cursor !== null);
    return rows;
  };

  /** The items' own policy and base unit: a list label gives words, not values. */
  const itemFacts = async (itemIds: readonly string[]) => {
    const queryId = getOf(item);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      definition?.queryType !== 'get' ||
      definition.sourceEntityId !== item ||
      definition.legalEntityScope?.cardinality === 'nonEmptySet'
    )
      return unavailable();
    const found = await inBatches(itemIds, async (recordId) => {
      const read = await queries.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          recordId,
          includeArchived: true,
          ...(definition.legalEntityScope && {
            [definition.legalEntityScope.operand.parameterId]: company,
          }),
        },
      });
      const [row] = read.records;
      if (read.outcome !== 'exact' || row?.recordId !== recordId)
        return unavailable();
      const facts = {
        stocked:
          cell(row, `${ns}:field.item_inventory_policy`) ===
          `${ns}:option.item_inventory_policy_stocked`,
        baseUnit: readable(row, `${ns}:field.item_base_unit`),
      };
      return [recordId, facts] as const;
    });
    return new Map(found);
  };
  const slipEntity = machines.slip.entityId;
  const backEntity = machines.back.entityId;
  const itemName = (relationId: string) => ({
    relationId,
    of: item,
    fieldId: `${ns}:field.item_name`,
  });
  const [lines, slips, returns] = await Promise.all([
    rowsOf(host.lineEntity, 'parentScope', host.lines, hostId, [
      itemName(host.item),
    ]),
    rowsOf(slipEntity, 'referenceScope', binding.slip.host, hostId, []),
    rowsOf(backEntity, 'referenceScope', binding.return.host, hostId, [
      {
        relationId: machines.back.slipRelationId,
        of: slipEntity,
        fieldId: machines.slip.nameFieldId,
      },
    ]),
  ]);
  // RETURN-PART-1: a return with lines of its own put back what they state; one
  // without lines put back everything still out. As `slipLineBackSql` counts.
  const returned = new Set<string>();
  const partBack = new Map<string, bigint>();
  const confirmed = returns.filter(
    (row) => cell(row, machines.back.stateFieldId) === machines.back.returned,
  );
  if (confirmed.length > MAXIMUM_SLIPS) return unavailable();
  const own = machines.back.lines;
  await inBatches(confirmed, async (row) => {
    const parts = own
      ? await rowsOf(
          own.entityId,
          'parentScope',
          own.relationId,
          row.recordId,
          [
            {
              relationId: own.originalLineId,
              of: slipLineEntity,
              fieldId: fieldOf(slipLineEntity, 'line_number'),
            },
          ],
        )
      : [];
    if (!parts.length)
      returned.add(
        required(linked(row, machines.back.slipRelationId)?.recordId),
      );
    for (const part of parts) {
      const line = required(linked(part, own!.originalLineId)?.recordId);
      partBack.set(
        line,
        (partBack.get(line) ?? 0n) +
          decimalUnits(required(exact(cell(part, own!.quantityFieldId)))),
      );
    }
  });
  const taken = slips.filter(
    (row) => cell(row, machines.slip.stateFieldId) === machines.slip.taken,
  );
  if (taken.length > MAXIMUM_SLIPS) return unavailable();
  const slipLines = (
    await inBatches(taken, async (slip) => {
      const rows = await rowsOf(
        slipLineEntity,
        'parentScope',
        issue.lines.relation,
        slip.recordId,
        [
          {
            relationId: binding.slip.hostLine,
            of: host.lineEntity,
            fieldId: fieldOf(host.lineEntity, 'line_number'),
          },
          itemName(issue.roles.item!),
        ],
      );
      // A confirmed slip always has lines.
      if (!rows.length) return unavailable();
      return rows.map((row): LineStockSlipLine => ({
        slipId: slip.recordId,
        slipName: cell(slip, machines.slip.nameFieldId) ?? '',
        slipState: 'taken',
        returned: returned.has(slip.recordId),
        ...(partBack.has(row.recordId) && {
          returnedQuantity: unitsDecimal(partBack.get(row.recordId)!),
        }),
        hostLineId: required(linked(row, binding.slip.hostLine)?.recordId),
        itemId: required(linked(row, issue.roles.item!)?.recordId),
        quantity: required(exact(cell(row, issue.roles.quantity!))),
      }));
    })
  ).flat();

  const linkOf = (row: SemanticRecordDto) =>
    linked(row, host.item) ?? unavailable();
  const items = await itemFacts([
    ...new Set(lines.flatMap((row) => linkOf(row).recordId ?? [])),
  ]);
  const hostLines = lines
    .map((row) => {
      const { recordId: itemId, label } = linkOf(row);
      const facts = itemId === null ? undefined : items.get(itemId);
      return {
        lineId: row.recordId,
        lineNumber: Number(
          required(cell(row, fieldOf(host.lineEntity, 'line_number'))),
        ),
        itemId,
        item: label,
        baseUnit: facts?.baseUnit ?? null,
        lineUnit: host.unit ? readable(row, host.unit) : null,
        stocked: facts?.stocked === true,
        quantity: exact(cell(row, host.quantity)),
        limit: host.limitPerSlip ? exact(cell(row, host.limitPerSlip)) : null,
        row,
      };
    })
    .sort((a, b) => a.lineNumber - b.lineNumber);
  const lineIds = new Map(hostLines.map((line) => [line.lineId, line.itemId]));
  const waiting = [
    ...slips
      .filter(
        (row) => cell(row, machines.slip.stateFieldId) === machines.slip.ready,
      )
      .map((row) => cell(row, machines.slip.nameFieldId)),
    ...returns
      .filter(
        (row) => cell(row, machines.back.stateFieldId) === machines.back.ready,
      )
      .map((row) => cell(row, fieldOf(backEntity, 'name'))),
  ];
  const figures = lineStockFigures(hostLines, slipLines);
  const fromStock = new Set(figures.map((line) => line.lineId));
  /** The record's own cells, as this person may read them. */
  const hostRow = async (): Promise<SemanticRecordDto | undefined> => {
    const definition = registeredSemanticQueryFromPinnedView(
      view,
      getOf(host.entity),
    );
    if (definition?.queryType !== 'get') return undefined;
    const read = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: getOf(host.entity),
      arguments: {
        recordId: hostId,
        includeArchived: false,
        ...(definition.legalEntityScope && {
          [definition.legalEntityScope.operand.parameterId]: company,
        }),
      },
    });
    return read.outcome === 'exact' ? read.records[0] : undefined;
  };
  /** BILL-TAKEN-1: said before a press, from this person's own reads. */
  const cautions = async (
    { currency, lines: { priceFieldId } }: TakenButton,
    compared: ComparedAmounts['amounts'],
  ) => {
    // The record is read only when an amount may be in another currency.
    const record = compared.some((c) => c.currency)
      ? await hostRow().catch(() => undefined)
      : undefined;
    return hostLines.flatMap(
      ({ row, lineId, lineNumber, item: named, quantity }) => {
        const name = `Line ${String(lineNumber)}${named ? ` · ${named}` : ''}`;
        const cells = [
          ...[priceFieldId, ...compared.map((c) => c.fieldId)].map(
            (id) => [row, id] as const,
          ),
          ...compared.flatMap((c) => [
            ...(c.currency && 'fieldId' in c.currency
              ? [
                  [
                    c.currency.on === 'line' ? row : record,
                    c.currency.fieldId,
                  ] as const,
                ]
              : []),
            ...(c.currency && 'fieldId' in currency
              ? [[record, currency.fieldId] as const]
              : []),
          ]),
        ];
        const hidden = cells.some(
          ([from, id]) =>
            !from ||
            from.withheldFieldIds?.includes(id) ||
            !(id in from.values),
        );
        const words = {
          name,
          ordered: quantity,
          price: hidden ? null : cell(row, priceFieldId),
          currency:
            'code' in currency
              ? currency.code
              : record && !hidden
                ? cell(record, currency.fieldId)
                : null,
          totals: hidden
            ? []
            : compared.map(({ fieldId, label, currency: own }) => ({
                label,
                amount: cell(row, fieldId),
                ...(own && {
                  currency:
                    'code' in own
                      ? own.code
                      : cell(own.on === 'line' ? row : record!, own.fieldId),
                }),
              })),
        };
        if (!fromStock.has(lineId)) return [notFromStockSentence(words)];
        if (hidden)
          return [
            `${name}: its amounts are not shown to you, so its total was not compared.`,
          ];
        return lineTotalSentences(words);
      },
    );
  };
  return {
    cautions,
    lines: figures,
    waiting: waiting.length ? (waiting[0] ?? '') : null,
    strays: slipLines.some(
      (line) =>
        !line.returned &&
        decimalUnits(line.quantity) >
          decimalUnits(line.returnedQuantity ?? '0') &&
        lineIds.get(line.hostLineId) !== line.itemId,
    ),
  };
}
