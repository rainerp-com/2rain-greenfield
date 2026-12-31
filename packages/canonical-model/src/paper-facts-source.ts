import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { fileImportsOf } from './file-import.js';
import { active, rows, target, type Json } from './record-fact.js';

/** Where a paper came from, and why it is taxed as it is, as others may list
 * it (REPAIR-EDGES-1, IMPORT-FILE-1, SALES-TAX-T4A and T5). */
export const RAISED_FROM_SOURCE = 'northstar.origin:source.raised_from';
export const FILE_SOURCE = 'northstar.origin:source.file';
export const TAX_CODES_SOURCE = 'northstar.tax:source.codes';
export const NOT_CHARGED_SOURCE = 'northstar.tax:source.not_charged';
export const RAISED_FROM_COLUMNS = toldColumns('northstar.origin', [
  ['type', 'Kind of record'],
  ['record', 'Record'],
]);
export const FILE_COLUMNS = toldColumns('northstar.origin', [
  ['said', 'In words'],
  ['file', 'File'],
  ['row', 'Row'],
  ['by', 'Brought in by'],
  ['when', 'When', 'instant'],
]);
export const TAX_CODES_COLUMNS = toldColumns('northstar.tax', [
  ['line', 'Line'],
  ['code', 'Tax code'],
  ['why', 'Why'],
]);
export const NOT_CHARGED_COLUMNS = toldColumns('northstar.tax', [
  ['tax', 'Tax'],
  ['proof', 'Proof'],
]);
/** The saved price of a line beside the one it was received at. */
export const SAVED_PRICES_SOURCE = 'northstar.origin:source.saved_prices';
export const SAVED_PRICES_COLUMNS = toldColumns('northstar.origin', [
  ['source', 'Source'],
  ['quantity', 'Quantity'],
  ['price', 'Unit price'],
]);

/** The types whose own lines name a delivered line. */
function charged(revision: unknown): readonly string[] {
  const delivered = new Set(
    rows(revision, 'progressLinks').map((one) => String(one.targetLineType)),
  );
  const links = rows(revision, 'relations').filter(active);
  const lines = new Set(
    links.flatMap((one) =>
      delivered.has(target(one.targetEntity)) ? [target(one.sourceEntity)] : [],
    ),
  );
  return links.flatMap((one) =>
    one.ownership === 'parentScopedChild' && lines.has(target(one.sourceEntity))
      ? [target(one.targetEntity)]
      : [],
  );
}

registerEngineSourceProvider({
  provider: 'northstar.origin',
  sources: (revision) => [
    ...sourceOfOneRecord(revision, {
      sourceId: SAVED_PRICES_SOURCE,
      label: 'Compare saved prices',
      row: 'The chosen line of this record, and the line it was received on.',
      columns: SAVED_PRICES_COLUMNS,
      typeIds: charged(revision),
    }),
    ...sourceOfOneRecord(revision, {
      sourceId: RAISED_FROM_SOURCE,
      label: 'Raised from',
      row: 'One record this one was raised from.',
      columns: RAISED_FROM_COLUMNS,
      typeIds: rows(revision, 'documentGenerations').flatMap((button) => {
        const made = (button.target as Json | undefined)?.documentEntityId;
        return typeof made === 'string' ? [made] : [];
      }),
    }),
    ...sourceOfOneRecord(revision, {
      sourceId: FILE_SOURCE,
      label: 'Brought in from a file',
      row: 'The file and the row this record came from.',
      columns: FILE_COLUMNS,
      typeIds: fileImportsOf(revision),
    }),
  ],
});
registerEngineSourceProvider({
  provider: 'northstar.tax',
  sources: (revision) => {
    const typeIds = rows(revision, 'documentTaxes')
      .filter(active)
      .map((one) => String(one.entityId));
    return [
      ...sourceOfOneRecord(revision, {
        sourceId: TAX_CODES_SOURCE,
        label: 'Tax code of each line',
        row: 'One line of this record.',
        columns: TAX_CODES_COLUMNS,
        typeIds,
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: NOT_CHARGED_SOURCE,
        label: 'Tax this customer is not charged',
        row: 'One tax, with the proof that it is not charged.',
        columns: NOT_CHARGED_COLUMNS,
        typeIds,
      }),
    ];
  },
});
