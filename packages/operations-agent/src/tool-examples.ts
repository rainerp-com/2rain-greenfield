/**
 * BOOKS-READ-1: a right example of what a tool takes, made from the operation or
 * the query itself. It stands in the contract, and with every refusal of a wrong
 * shape. What only the person or a lookup can say stands in <angle brackets>.
 */
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { RegisteredOperationDefinition } from '../../runtime/src/semantic-operation-gateway.js';
import {
  findQueryFor,
  isAvailabilityQuery,
  localName,
  type PinnedCatalog,
  type QueryCatalogEntry,
} from './catalog.js';

type Bag = Record<string, ImmutableJsonValue>;

function exampleValue(field: {
  readonly fieldId: string;
  readonly fieldKind: string;
  readonly enumOptionIds: readonly string[];
}): ImmutableJsonValue {
  if (field.enumOptionIds.length) return field.enumOptionIds[0]!;
  const name = localName(field.fieldId);
  switch (field.fieldKind) {
    case 'exactDecimalFieldType':
    case 'quantityFieldType':
    case 'moneyFieldType':
      return '12.5';
    case 'integerFieldType':
      return '1';
    case 'booleanFieldType':
      return true;
    case 'dateFieldType':
      return '2026-05-31';
    case 'dateTimeFieldType':
      return '2026-05-31T00:00:00Z';
    default:
      return name.endsWith('_currency') ? '<currency code>' : `<${name}>`;
  }
}

/** One step of a plan for this operation, with what it cannot do without. */
export function exampleIntent(
  catalog: PinnedCatalog,
  operation: RegisteredOperationDefinition,
): Bag {
  const input = operation.inputContract;
  const keys = new Set(input?.closedArgumentKeys ?? []);
  const set = new Set(input?.assignedFields?.map(({ fieldId }) => fieldId));
  const fields = (input?.fields ?? []).filter(
    ({ writable, fieldId }) => writable && !set.has(fieldId),
  );
  const needed = fields.filter(({ required }) => required);
  const bag = (some: typeof fields) =>
    Object.fromEntries(some.map((one) => [one.fieldId, exampleValue(one)]));
  const record = (entityId: string | null | undefined) => {
    const found = entityId ? findQueryFor(catalog, entityId) : null;
    return `<recordId of a ${entityId ? localName(entityId) : 'record'}${found ? `, from ${localName(found)}` : ''}>`;
  };
  const links = (input?.relationInputs ?? []).filter((one) => one.required);
  return {
    operationId: operation.operationId,
    ...(keys.has('expectedRevision') && {
      target: record(catalog.operationEntity(operation)),
    }),
    ...(keys.has('values') && { values: bag(needed) }),
    ...(keys.has('patch') && { patch: bag(fields.slice(0, 1)) }),
    ...(links.length && {
      relations: Object.fromEntries(
        links.map((one) => [one.relationId, record(one.targetEntityId)]),
      ),
    }),
  };
}

export function exampleQuery(query: QueryCatalogEntry): Bag {
  const type = localName(query.sourceEntityId);
  const recordId = `<recordId of a ${type}>`;
  const day = { from: '2026-05-01', asOf: '2026-05-31' };
  const { queryId, selections } = query;
  return {
    queryId,
    ...(query.readModel?.queries?.inquiryOwner !== undefined
      ? { arguments: { inquiry: day } }
      : isAvailabilityQuery(query)
        ? {
            arguments: {
              recordId,
              availability: {
                from: '2026-05-01T08:00:00Z',
                until: '2026-05-01T17:00:00Z',
              },
            },
          }
        : query.queryType === 'get'
          ? { arguments: { recordId } }
          : query.queryType === 'list'
            ? {
                arguments: {
                  search: '<words>',
                  ...(selections[0] && {
                    filters: [
                      {
                        fieldId: selections[0].fieldId,
                        value: '<exact value>',
                      },
                    ],
                  }),
                },
                limit: 25,
              }
            : query.queryType === 'search' || query.queryType === 'resolve'
              ? { arguments: { text: '<number or name>' } }
              : { arguments: {} }),
  };
}

/** What each mode of the finder takes. */
const DISCOVER: Readonly<Record<string, Bag>> = {
  context: { mode: 'context' },
  search: { mode: 'search', search: 'issue invoice' },
  contracts: { mode: 'contracts', canonicalIds: ['<operation or query id>'] },
  resolve: {
    mode: 'resolve',
    search: '<number or name>',
    canonicalIds: ['<record type>'],
  },
};
/** The shape of a tool in one line, where no operation or query was named. */
export function exampleOf(tool: string, input: unknown): string {
  const mode =
    typeof input === 'object' && input !== null && 'mode' in input
      ? DISCOVER[String(input.mode)]
      : undefined;
  const right: readonly Bag[] =
    tool === 'erp_discover'
      ? mode
        ? [mode]
        : Object.values(DISCOVER)
      : tool === 'erp_query'
        ? [
            {
              queryId: '<query id>',
              arguments: { recordId: '<of a get>' },
            },
            {
              queryId: '<query id>',
              arguments: { search: '<of a list>' },
              limit: 25,
            },
          ]
        : tool === 'erp_plan'
          ? [
              {
                intents: [
                  {
                    operationId: '<operation id>',
                    target: '<recordId>',
                    patch: { '<field id>': '<value>' },
                  },
                ],
              },
            ]
          : tool === 'erp_execute'
            ? [
                {
                  planId: '<of erp_plan>',
                  executionIdempotencyKey: '<any new text>',
                },
              ]
            : [{ operationSessionId: '<the planId>' }];
  return rightExample(...right);
}
export const rightExample = (...right: readonly unknown[]): string =>
  ` A right example: ${right.map((one) => JSON.stringify(one)).join(' or ')}`;
