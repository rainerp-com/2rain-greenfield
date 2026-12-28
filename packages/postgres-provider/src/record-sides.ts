/**
 * BUTTON-ACTS-2: two records of a type field by field, for whoever has to say
 * which of the two stays (the part `sides` of any act). Each is read as this
 * person reads it. A field, or a linked record, that is not shown to them on one
 * side is not shown on either: that the two differ there is told to nobody.
 */
import type { RecordChange } from '../../canonical-model/src/change-history.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  MAXIMUM_RELATION_TARGETS,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  readRecordLabels,
  typeReadQuery,
  UNOPENABLE_RECORD,
} from './record-labels.js';

const NOT_SHOWN = { text: 'not shown to you' } as const;

export async function recordSides(
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  ask: {
    readonly entityId: string;
    readonly records: readonly [string, string];
    readonly company: string | null;
    /** The links of the type with the type each leads to, and what a field or a
     * link is called. */
    readonly links: ReadonlyMap<string, string>;
    readonly label: (id: string) => string;
  },
): Promise<readonly RecordChange[] | null> {
  const query = typeReadQuery(view, ask.entityId);
  const scope = query?.legalEntityScope;
  if (!query || (scope && !ask.company)) return null;
  type Side = {
    readonly record: SemanticRecordDto;
    /** What a link names, as this person reads it; null: not theirs to open. */
    readonly names: ReadonlyMap<string, string | null>;
  };
  const read = async (recordId: string): Promise<Side | null> => {
    let record: SemanticRecordDto | undefined;
    const names = new Map<string, string | null>();
    const links = [...ask.links.keys()];
    for (
      let at = 0;
      at === 0 || at < links.length;
      at += MAXIMUM_RELATION_TARGETS
    ) {
      const targets = links.slice(at, at + MAXIMUM_RELATION_TARGETS);
      record = (
        await gateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId,
            ...(targets.length && { relationTargets: targets }),
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne'
                  ? ask.company
                  : [ask.company],
            }),
          },
        } as never)
      ).records.find((one) => one.recordId === recordId);
      if (!record) return null;
      for (const [id, one] of Object.entries(record.relationLabels ?? {}))
        if (one?.recordId) {
          // The read of the record says which one, never what it is called.
          const name = (
            await readRecordLabels(
              gateway,
              view,
              ask.links.get(id)!,
              [one.recordId],
              ask.company ?? '',
              true,
            )
          ).get(one.recordId);
          names.set(
            id,
            name === undefined || name === UNOPENABLE_RECORD ? null : name,
          );
        }
    }
    return record ? { record, names } : null;
  };
  const [first, second] = [
    await read(ask.records[0]),
    await read(ask.records[1]),
  ];
  if (!first || !second) return null;
  const row = (
    id: string,
    of: (side: Side) => unknown,
    /** A value that is there and that they may not see. */
    hidden: (side: Side) => boolean,
    text: boolean,
  ): RecordChange[] => {
    const [from, to] = [of(first), of(second)];
    const kept = hidden(first) || hidden(second);
    if (!kept && from === null && to === null) return [];
    const told = (value: unknown) =>
      kept
        ? NOT_SHOWN
        : value === null
          ? null
          : text
            ? { text: String(value) }
            : { value };
    return [
      {
        at: '',
        who: { kind: 'unrecorded' },
        entityId: ask.entityId,
        what: {
          kind: 'value',
          fieldId: id,
          label: ask.label(id),
          from: told(from),
          to: told(to),
          fromValues: first.record.values,
          toValues: second.record.values,
        },
      },
    ];
  };
  return [
    ...query.selections.flatMap(({ fieldId }) =>
      row(
        fieldId,
        ({ record }) => {
          const value = record.values[fieldId];
          return value === undefined || value === '' ? null : value;
        },
        ({ record }) => record.withheldFieldIds?.includes(fieldId) === true,
        false,
      ),
    ),
    ...[...ask.links.keys()].flatMap((link) =>
      row(
        link,
        ({ names }) => names.get(link) ?? null,
        ({ names }) => names.get(link) === null,
        true,
      ),
    ),
  ];
}
