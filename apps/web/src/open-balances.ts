import { distinctStaffReferences } from '../../../packages/canonical-model/src/record-members.js';
import {
  isOpenItemTargetIssue,
  type OpenItemTypeBinding,
  type OpenItemOperationBinding,
} from '../../../packages/canonical-model/src/open-item.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticRecordDto,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  type SharedListCoverage,
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../../packages/runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  pickerEnumerationQuery,
  type CompiledSurfaceDataBinding,
  type CompiledSurfaceDefinition,
} from './surface-contract.js';
import type { SurfaceRelationPickerOption } from './component-registry.js';
import { escapeHtml } from './html.js';
/** OPEN-ITEM-TARGET-CHOICE-1: credits the picker can tell apart. */
export interface TargetIssueSourceChoices {
  readonly options: readonly SurfaceRelationPickerOption[];
  /** Credits left out because nothing visible tells them apart. */
  readonly withheld: number;
}

/**
 * One distinct visible reference per credit, from the list's own visible
 * values only: its name with its issued number when the list shows the
 * number, else the name alone. Two credits whose references still match
 * cannot be told apart, so neither is offered; a credit with no visible
 * name or number is not offered either (no record ID stands in).
 */
export function targetIssueSourceChoices(
  records: readonly Pick<
    SemanticRecordDto,
    'recordId' | 'values' | 'displayValues'
  >[],
  displayFieldId: string | null,
  numberFieldId: string,
): TargetIssueSourceChoices {
  const visible = (
    record: (typeof records)[number],
    fieldId: string | null,
  ) => {
    if (!fieldId) return null;
    const value =
      record.displayValues?.[fieldId] ?? record.values[fieldId] ?? null;
    // Treat an invisible field as absent. Keep joiners in displayed names
    // where they shape text, but never rely on them to distinguish choices.
    if (
      typeof value !== 'string' ||
      !value.replace(/\p{Default_Ignorable_Code_Point}/gu, '').trim()
    )
      return null;
    return value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  };
  const named = records.flatMap((record) => {
    const name = visible(record, displayFieldId);
    const number = visible(record, numberFieldId);
    const label =
      name && number && name !== number
        ? `${name} · ${number}`
        : (number ?? name);
    return label ? [{ target: record.recordId, label }] : [];
  });
  // The shared guard needs the whole list to withhold both a reordered
  // name and the ordinary reference it could mimic.
  const options = distinctStaffReferences(named)
    .map(({ target, label }) => Object.freeze({ recordId: target, label }))
    .sort((left, right) => left.label.localeCompare(right.label));
  return Object.freeze({
    options: Object.freeze(options),
    withheld: records.length - options.length,
  });
}

// No amount arithmetic or currency conversion. The issuer's own state and
// exact, visible residual determine whether a row belongs in this view.
function outstanding(
  item: OpenItemTypeBinding,
  row: SemanticRecordDto,
  currency: string,
) {
  const v = row.values;
  const state = v[item.stateFieldId];
  const balance = v[item.balanceFieldId];
  if (
    row.entityId !== item.entityId ||
    row.archived ||
    (state !== item.states.open && state !== item.states.partiallySettled) ||
    v[item.currencyFieldId] !== currency ||
    typeof balance !== 'string' ||
    !/^[0-9]+(?:\.[0-9]+)?$/u.test(balance) ||
    !/[1-9]/u.test(balance) ||
    (balance.split('.')[1]?.length ?? 0) > item.scale
  )
    return null;
  return balance;
}

export function openBalanceRows(
  item: OpenItemTypeBinding,
  currency: string,
  display: string | null,
  records: readonly SemanticRecordDto[],
) {
  const allowed = new Map<string, string>();
  for (const r of records) {
    const amount = outstanding(item, r, currency);
    if (amount) allowed.set(r.recordId, amount);
  }
  // Check ambiguity against every document on the list, including settled ones.
  return targetIssueSourceChoices(
    records,
    display,
    item.numberFieldId,
  ).options.flatMap(({ recordId, label }) => {
    const balance = allowed.get(recordId);
    return balance ? [{ label, balance }] : [];
  });
}

type ListSurface = {
  binding: CompiledSurfaceDataBinding;
  surface: CompiledSurfaceDefinition;
};
const unavailable =
  '<p role="status">Open balances could not be shown. Check the document list.</p>';

// Read only. Recheck this exact payment and ask its target List to narrow
// by the stored counterparty, never by a party supplied in a link.
export async function openBalances(
  view: RequestRuntimeView,
  gateways: {
    operationGateway: SemanticOperationGateway;
    queryGateway: SemanticQueryGateway;
  },
  record: SemanticRecordDto,
  company: string,
  detail: CompiledSurfaceDataBinding,
  surfaceId: string,
  listFor: (entity: string) => ListSurface | null,
  show: boolean,
): Promise<string> {
  const get = detail.query;
  if (
    get.queryType !== 'get' ||
    get.readModel ||
    get.sourceEntityId !== record.entityId ||
    get.legalEntityScope?.cardinality !== 'exactlyOne'
  )
    return '';
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const paired = new Set<string>();
  const candidates = catalog.flatMap((op) => {
    if (op.lifecycle !== 'active' || !('openItem' in op)) return [];
    const item = op.openItem as OpenItemOperationBinding | undefined;
    if (isOpenItemTargetIssue(item)) paired.add(item.applyOperationId);
    return item?.bindingVersion === 'openItem.apply/v1' &&
      item.source.entityId === record.entityId
      ? [{ item, operationId: op.operationId }]
      : [];
  });
  // A payout that consumes credit during issue is not an unpaid charge.
  const ordinary = candidates.filter(
    ({ operationId }) => !paired.has(operationId),
  );
  if (ordinary.length !== 1) return '';
  const {
    item: { source, target },
    operationId,
  } = ordinary[0]!;
  const currency = record.values[source.currencyFieldId];
  if (
    typeof currency !== 'string' ||
    !currency.trim() ||
    !outstanding(source, record, currency)
  )
    return '';
  try {
    const list = listFor(target.entityId);
    if (!list || list.binding.query.queryType !== 'list') return '';
    const query = pickerEnumerationQuery(
      view,
      list.surface,
      list.binding.query,
    );
    if (
      query.queryType !== 'list' ||
      query.readModel ||
      query.sourceEntityId !== target.entityId ||
      !query.legalEntityScope
    )
      return '';
    if (
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [operationId],
        company,
      )) !== 'eligible'
    )
      return '';
    const scope = get.legalEntityScope.operand.parameterId;
    if (!show) {
      const params = new URLSearchParams({
        surface: surfaceId,
        record: record.recordId,
        [scope]: company,
        openBalances: '1',
      });
      return (
        '<a href="/?' +
        escapeHtml(params.toString()) +
        '">Show open balances</a>'
      );
    }
    const result = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: get.queryId,
      arguments: {
        [scope]: company,
        recordId: record.recordId,
        relationTargets: [source.counterpartyRelationId],
      },
    });
    const current = result.records[0];
    if (
      result.outcome !== 'exact' ||
      result.records.length !== 1 ||
      current?.recordId !== record.recordId ||
      current.revision !== record.revision ||
      !outstanding(source, current, currency)
    )
      return unavailable;
    const party =
      current.relationLabels?.[source.counterpartyRelationId]?.recordId;
    if (!party) return unavailable;
    const referenceScope = {
      relationId: target.counterpartyRelationId,
      recordId: party,
    };
    const page = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        [query.legalEntityScope.operand.parameterId]:
          query.legalEntityScope.cardinality === 'exactlyOne'
            ? company
            : [company],
        includeArchived: false,
        list: {
          cursor: null,
          matchMode: 'substring',
          pageSize: query.maximumResultCount,
          relationLabels: [],
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          search: '',
          sort: [],
          referenceScope,
        },
      },
    });
    if (page.outcome !== 'exact') return unavailable;
    const { records, listCoverage } = requireSharedListResult(page);
    if (!coversParty(listCoverage, referenceScope)) return unavailable;
    const rows = openBalanceRows(
      target,
      currency,
      list.binding.displayFieldId,
      records,
    );
    const body = rows.length
      ? '<ul>' +
        rows
          .map(
            (row) =>
              '<li>' +
              escapeHtml(row.label) +
              ' · ' +
              escapeHtml(currency) +
              ' ' +
              escapeHtml(row.balance) +
              '</li>',
          )
          .join('') +
        '</ul>'
      : '<p>No distinct open documents to show in ' +
        escapeHtml(currency) +
        '.</p>';
    return (
      '<section class="panel" aria-label="Open balances"><h2>Open balances</h2>' +
      body +
      '<p>Only matching documents with distinct references are shown. Viewing balances leaves payments unchanged.</p></section>'
    );
  } catch {
    return show ? unavailable : '';
  }
}

export function coversParty(
  coverage: Pick<
    SharedListCoverage,
    | 'hasMore'
    | 'pageOffset'
    | 'includeArchived'
    | 'referenceScope'
    | 'nextCursor'
  >,
  expected: { relationId: string; recordId: string },
) {
  return (
    coverage.hasMore === false &&
    coverage.nextCursor === null &&
    coverage.pageOffset === 0 &&
    coverage.includeArchived === false &&
    coverage.referenceScope?.relationId === expected.relationId &&
    coverage.referenceScope.recordId === expected.recordId
  );
}
