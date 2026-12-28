/**
 * The reading half of `ready-source.ts`. What is left to bill is worked out as
 * the button itself would bill it, each record under the person's own rights,
 * so this is a step before the list's snapshot (`prepare`).
 */
import { NAME_KEPT } from './engine-read-common.js';
import { chooseItems } from '../../canonical-model/src/bill-stages.js';
import type { DocumentGenerationDeclaration } from '../../canonical-model/src/document-generation.js';
import {
  READY,
  READY_LIMIT,
  READY_PROVIDER,
  readyButtonOption,
  readyButtonsIn,
  readyPartId,
} from '../../canonical-model/src/ready-source.js';
import type { SurfaceList } from '../../canonical-model/src/schemas.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { unbilledLinesRead, type ReadyLine } from './unbilled-lines-read.js';

type Rows = Extract<EngineRelation, { readonly kind: 'rows' }>['rows'];

/** `CAD 1,250.00 and USD 10.00`, as `UnbilledLines` says it, taken apart: a
 * currency is a row of its own, so that no total mixes two. */
const sumsOf = (amount: string | null) =>
  [...(amount ?? '').matchAll(/([A-Z]{3}) (\d[\d,]*(?:\.\d+)?)/gu)].map(
    ([, currency, value]) => ({
      currency: currency!,
      value: value!.replaceAll(',', ''),
    }),
  );

const noteOf = ({ record, untold, open, unchosen, waits, says }: ReadyLine) =>
  [
    ...(record === null ? ['It could not be read now.'] : []),
    ...(record && untold
      ? [
          open
            ? 'There is something to bill, and how much cannot be told to you here.'
            : 'It is done, but what is left to bill cannot be told to you here.',
        ]
      : []),
    ...(unchosen?.length ? [chooseItems(unchosen)] : []),
    ...(waits ?? []),
    ...(says ?? []),
  ].join(' ') || null;

registerEngineSourceReader({
  provider: READY_PROVIDER,
  prepare: async ({
    view,
    company,
    pool,
    queryGateway,
    partIds,
    remaining,
  }) => {
    const { documentGenerations = [], surfaces = [] } = view.projections.surface
      .payload as unknown as {
      readonly documentGenerations?: readonly DocumentGenerationDeclaration[];
      readonly surfaces?: readonly {
        readonly dataSourceQueryId?: string;
        readonly list?: SurfaceList;
      }[];
    };
    /** What the type's own list calls its records by. */
    const titleOf = (entityId: string) =>
      surfaces
        .find(
          ({ dataSourceQueryId, list }) =>
            list &&
            !list.source &&
            dataSourceQueryId ===
              `${entityId.replace(':entity.', ':query.')}_list`,
        )
        ?.list?.columns.find(({ role }) => role === 'title')?.field;
    const reader = unbilledLinesRead(pool, queryGateway);
    const rows: Rows[number][] = [];
    for (const button of readyButtonsIn(documentGenerations)) {
      const { operationId, sourceEntityId } = button;
      if (!partIds.includes(readyPartId(operationId))) continue;
      const read = await reader.ready(view as never, company, button, {
        most: READY_LIMIT - rows.length,
        remaining,
      });
      if (read.status === 'tooMany') return { kind: 'tooMany' };
      // Its right ended since it was asked: the part is left out.
      if (read.status === 'withheld') continue;
      const title = titleOf(sourceEntityId);
      for (const one of read.rows) {
        const name = title === undefined ? null : one.record?.values[title];
        const sums = sumsOf(one.amount);
        for (const sum of sums.length ? sums : [null])
          rows.push({
            rowId: `${readyPartId(operationId)} ${one.recordId}${sum ? ` ${sum.currency}` : ''}`,
            values: {
              [READY.record]: one.record && `${sourceEntityId} ${one.recordId}`,
              [READY.title]:
                typeof name === 'string'
                  ? name
                  : title !== undefined &&
                      one.record?.withheldFieldIds?.includes(title)
                    ? NAME_KEPT
                    : null,
              [READY.type]: sourceEntityId,
              [READY.customer]: one.customer,
              [READY.button]: readyButtonOption(operationId),
              [READY.amount]: sum?.value ?? null,
              [READY.currency]: sum?.currency ?? null,
              [READY.since]: one.since,
              [READY.note]: noteOf(one),
            },
          });
      }
    }
    return { kind: 'rows', rows };
  },
});
