/**
 * SMART-LIST-1: what is done and still to bill (SMALL-GAPS-275), as rows a
 * company lists: one row for each record in the stages its owner calls done of
 * which a button that bills lines has not billed everything, in each currency.
 * It only shows; a record is billed on its own page.
 */
import { documentGenerationsOf } from './document-generation.js';
import type {
  DocumentGenerationBillTarget,
  DocumentGenerationDeclaration,
} from './document-generation.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
} from './engine-sources.js';
import { companyListOf } from './step-deadline.js';

const P = 'northstar.ready';
export const READY_PROVIDER = P;
export const READY_SOURCE = `${P}:source.to_bill`;
/** Each is worked out as its button would bill it now, so more records with
 * something open than this are not told. */
export const READY_LIMIT = 1_000;
export const READY = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  type: `${P}:column.type`,
  customer: `${P}:column.customer`,
  button: `${P}:column.button`,
  amount: `${P}:column.amount`,
  currency: `${P}:column.currency`,
  since: `${P}:column.done_since`,
  note: `${P}:column.note`,
} as const;
const local = (id: string) => id.split(':')[1]!.replaceAll('.', '_');
export const readyPartId = (operationId: string) =>
  `${P}:part.${local(operationId)}`;
export const readyButtonOption = (operationId: string) =>
  `${P}:button.${local(operationId)}`;

/** A button whose owner said which stages mean that the work is done. */
export type ReadyButtonOf = DocumentGenerationDeclaration & {
  readonly target: DocumentGenerationBillTarget;
};
export const readyButtonsIn = (
  generations: readonly DocumentGenerationDeclaration[],
): readonly ReadyButtonOf[] =>
  generations.filter(
    (one): one is ReadyButtonOf =>
      !!one.readyStateIds?.length &&
      one.target.kind === 'bill' &&
      one.target.lines.kind !== 'time',
  );
/** The line table a button bills. */
export const readyLinesOf = ({ target }: ReadyButtonOf): string =>
  (target.lines as { readonly relationId: string }).relationId
    .replace(':relation.', ':entity.')
    .replace(/_parent$/u, '');
const query = (entityId: string, kind: 'get' | 'list') =>
  `${entityId.replace(':entity.', ':query.')}_${kind}`;

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const buttons = readyButtonsIn(
      documentGenerationsOf(revision as never),
    ).flatMap((button) => {
      const listId = companyListOf(revision, button.sourceEntityId);
      return listId ? [{ button, listId }] : [];
    });
    if (buttons.length === 0) return [];
    const labels = new Map(
      (
        (
          revision as {
            entities: readonly { entityId: string; label: string }[];
          }
        ).entities ?? []
      ).map(({ entityId, label }) => [entityId, label]),
    );
    const types = new Map(
      buttons.map(({ button: { sourceEntityId } }) => [
        sourceEntityId,
        labels.get(sourceEntityId) ?? sourceEntityId,
      ]),
    );
    const options = (of: ReadonlyMap<string, string>) =>
      [...of].map(([optionId, label]) => ({ optionId, label }));
    const columns: EngineColumnDeclaration[] = [
      {
        columnId: READY.record,
        label: 'Opens',
        value: {
          kind: 'record',
          typeIds: [...types.keys()],
          title: { columnId: READY.title },
        },
        empty: true,
      },
      {
        columnId: READY.title,
        label: 'Record',
        value: { kind: 'text' },
        empty: true,
      },
      {
        columnId: READY.type,
        label: 'Kind',
        value: { kind: 'choice', options: options(types) },
      },
      {
        columnId: READY.customer,
        label: 'Customer',
        value: { kind: 'text' },
        empty: true,
      },
      {
        columnId: READY.button,
        label: 'Billed by',
        value: {
          kind: 'choice',
          options: buttons.map(({ button }) => ({
            optionId: readyButtonOption(button.operationId),
            label: button.label,
          })),
        },
      },
      {
        columnId: READY.amount,
        label: 'Still to bill, before tax',
        value: { kind: 'money', currency: { columnId: READY.currency } },
        empty: true,
        adds: true,
      },
      {
        columnId: READY.currency,
        label: 'Currency',
        value: { kind: 'text' },
        empty: true,
      },
      {
        columnId: READY.since,
        label: 'Done since',
        value: { kind: 'instant' },
        empty: true,
      },
      {
        columnId: READY.note,
        label: 'Note',
        value: { kind: 'text' },
        empty: true,
      },
    ];
    return [
      {
        sourceId: READY_SOURCE,
        label: 'Ready to bill',
        row: 'One record that is done, and not billed or billed only in part. A draft invoice counts as billed while it stands.',
        columns,
        standsFor: { columnId: READY.record },
        parts: buttons.map(({ button, listId }) => ({
          partId: readyPartId(button.operationId),
          label: `${types.get(button.sourceEntityId)!}: ${button.label}`,
          rests: {
            queryIds: [listId],
            // Its lines, and the invoices they go on: without either nothing is
            // told, not even which records are done.
            readQueryIds: [
              query(button.sourceEntityId, 'get'),
              query(readyLinesOf(button), 'list'),
              query(button.target.documentEntityId, 'get'),
            ],
            fieldIds: [],
          },
        })),
        speaksOf: 'now',
        companies: 'one',
        judged: true,
        order: [
          { columnId: READY.since, direction: 'ascending' },
          { columnId: READY.title, direction: 'ascending' },
        ],
        limits: { rows: READY_LIMIT },
        ready: [
          {
            label: 'Ready to bill',
            views: [
              {
                label: 'Still to bill',
                columns: [
                  READY.title,
                  READY.customer,
                  READY.amount,
                  READY.since,
                  ...(buttons.length > 1 ? [READY.button] : []),
                  READY.note,
                ],
                // The one that was done first on top.
                sort: [
                  { column: READY.since, direction: 'ascending' },
                  { column: READY.title, direction: 'ascending' },
                ],
                totals: [READY.amount],
              },
            ],
          },
        ],
      },
    ];
  },
});
