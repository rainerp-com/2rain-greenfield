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
  lineStockFigures,
  type LineStockBinding,
  type LineStockFigures,
  type LineStockSlipLine,
} from '../../canonical-model/src/line-stock.js';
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
const fieldOf = (entityId: string, suffix: string) =>
  `${entityId.replace(':entity.', ':field.')}_${suffix}`;

function cell(row: SemanticRecordDto, fieldId: string): string | null {
  if (row.withheldFieldIds?.includes(fieldId) || !(fieldId in row.values))
    return unavailable();
  const value = row.values[fieldId];
  return value === null || value === undefined ? null : String(value);
}
const required = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? unavailable() : value;
/** A stored decimal arrives at its column's scale; its value is kept exactly. */
const exact = (value: string | null) =>
  value !== null && value.includes('.') ? value.replace(/\.?0+$/u, '') : value;
const linked = (row: SemanticRecordDto, relationId: string) =>
  row.relationLabels?.[relationId];

/** A few reads at a time: a page never takes every pool connection at once. */
async function inBatches<T, R>(
  values: readonly T[],
  read: (value: T) => Promise<R>,
): Promise<R[]> {
  const found: R[] = [];
  for (let at = 0; at < values.length; at += 4)
    found.push(...(await Promise.all(values.slice(at, at + 4).map(read))));
  return found;
}

export function lineStockPositionRead(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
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
          return {
            ...base,
            status: 'ready' as const,
            ...(await figuresOf(
              queries,
              view,
              company,
              record.recordId,
              operationId,
              binding,
            )),
          };
        } catch {
          return { ...base, status: 'withheld' as const };
        }
      }),
    );
  };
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

  /** The items' own policy: a list label would give its words, not its value. */
  const stockedItems = async (itemIds: readonly string[]) => {
    const queryId = `${ns}:query.item_get`;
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
      return cell(row, `${ns}:field.item_inventory_policy`) ===
        `${ns}:option.item_inventory_policy_stocked`
        ? [recordId]
        : [];
    });
    return new Set(found.flat());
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
  const returned = new Set(
    returns
      .filter(
        (row) =>
          cell(row, machines.back.stateFieldId) === machines.back.returned,
      )
      .map((row) =>
        required(linked(row, machines.back.slipRelationId)?.recordId),
      ),
  );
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
        hostLineId: required(linked(row, binding.slip.hostLine)?.recordId),
        itemId: required(linked(row, issue.roles.item!)?.recordId),
        quantity: required(exact(cell(row, issue.roles.quantity!))),
      }));
    })
  ).flat();

  const linkOf = (row: SemanticRecordDto) =>
    linked(row, host.item) ?? unavailable();
  const stocked = await stockedItems([
    ...new Set(lines.flatMap((row) => linkOf(row).recordId ?? [])),
  ]);
  const hostLines = lines
    .map((row) => {
      const { recordId: itemId, label } = linkOf(row);
      return {
        lineId: row.recordId,
        lineNumber: Number(
          required(cell(row, fieldOf(host.lineEntity, 'line_number'))),
        ),
        itemId,
        item: label,
        stocked: itemId !== null && stocked.has(itemId),
        quantity: exact(cell(row, host.quantity)),
        limit: host.limitPerSlip ? exact(cell(row, host.limitPerSlip)) : null,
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
  return {
    lines: lineStockFigures(hostLines, slipLines),
    waiting: waiting.length ? (waiting[0] ?? '') : null,
    strays: slipLines.some(
      (line) => !line.returned && lineIds.get(line.hostLineId) !== line.itemId,
    ),
  };
}
