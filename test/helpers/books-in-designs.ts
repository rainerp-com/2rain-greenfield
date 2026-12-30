/**
 * BOOKS-IN-1: the page that takes a list of entries, as the Customize form offers
 * it. No database is needed, so a unit test may use it too.
 */
import assert from 'node:assert/strict';

import {
  fileImportOffers,
  type FileImportOffer,
} from '../../packages/customization/src/change-kinds/declare-file-import.js';
import { asDrafted } from './as-drafted.js';
import { booksAuthored, DRAFT, type Json } from './monthly-books-designs.js';

export const JOURNAL = 'bookkeeping_draft';

/** The page an offer starts with, as the form of Customize sends it back. */
export function pageFrom(
  offer: FileImportOffer,
  more: Json = {},
  /** Columns after those it starts with. */
  beside: readonly string[] = [],
): Json {
  const { starts, entityId, step, columns } = offer;
  assert.ok(starts, `${entityId} starts with no page`);
  const label = (id: string) => columns.find((c) => c.column === id)!;
  return {
    kind: 'declareFileImport',
    entity: entityId,
    take: true,
    ...(step && {
      step: step.operationId,
      ...(step.kind && { stepKind: step.kind }),
    }),
    title: starts.title,
    buttonText: starts.button,
    columns: [...starts.columns!.map(({ column }) => column), ...beside],
    names: starts
      .columns!.flatMap(({ column, label: own }) =>
        own ? [`${label(column).label} = ${own}`] : [],
      )
      .join('\n'),
    ...(starts.columns!.some(({ month }) => month) && {
      months: starts.columns!.flatMap(({ column, month }) =>
        month ? [column] : [],
      ),
    }),
    same: starts.same!.columns,
    ifSame: starts.same!.then,
    ...(starts.lines && { lineType: starts.lines.entityId }),
    ...(starts.sides && {
      sideAmount: starts.sides.amount,
      side: starts.sides.side,
    }),
    ...(starts.fixed && {
      every: starts.fixed
        .map(
          ({ column, value }) =>
            `${label(column).label} = ${label(column).options!.find(({ optionId }) => optionId === value)!.label}`,
        )
        .join('\n'),
    }),
    ...more,
  };
}
export function entriesPage(
  chain: readonly Json[] = [],
  more: Json = {},
  beside: readonly string[] = [],
): Json {
  const authored = booksAuthored(chain);
  const offer = fileImportOffers(authored).find(
    (one) => one.entityId === DRAFT && one.step && !one.page,
  );
  assert.ok(offer, 'journals take no list');
  return asDrafted(authored, pageFrom(offer, more, beside));
}
