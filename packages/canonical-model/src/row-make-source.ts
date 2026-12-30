/**
 * BANK-RULES-1: what was made from the rows of any source, as rows others may
 * list. The row stands for the record that was made; who may not read its type
 * is not told of it, which the reader itself asks.
 */
import { listsOf } from './books-sources.js';
import { registerEngineSourceProvider, wholeLists } from './engine-sources.js';
import { active, rows, type Json } from './record-fact.js';
import { ROW_MAKES_PROVIDER, ROW_MAKES_SOURCE } from './row-make-ids.js';
import {
  archiveOf,
  createOf,
  declaresRowRules,
  rowActsIn,
} from './row-rule.js';

export { ROW_MAKES_PROVIDER, ROW_MAKES_SOURCE };
const column = (name: string) => `${ROW_MAKES_PROVIDER}:column.${name}`;
export const ROW_MAKES = {
  record: column('record'),
  kind: column('kind'),
  rule: column('rule'),
  books: column('books'),
  alone: column('by_itself'),
  made: column('made_on'),
  by: column('made_by'),
  stands: column('stands'),
  undone: column('undone_on'),
  undoneBy: column('undone_by'),
} as const;
export const ROW_MAKE_STANDS = { stands: 'Stands', undone: 'Undone' } as const;

/** The part of the list that is of one type. */
export const rowMakesPart = (entityId: string) =>
  `${ROW_MAKES_PROVIDER}:part.${entityId.split(':')[1]!.replaceAll('.', '_')}`;

const choice = (options: Readonly<Record<string, string>>) => ({
  kind: 'choice' as const,
  options: Object.entries(options).map(([optionId, label]) => ({
    optionId,
    label,
  })),
});
const YES_NO = choice({ yes: 'Yes', no: 'No' });

registerEngineSourceProvider({
  provider: ROW_MAKES_PROVIDER,
  sources: (definition) => {
    // Its history stays on a list that is there, also when every rule went.
    const listed = rows(definition, 'surfaces').some(
      (one) =>
        active(one) &&
        ((one.list as Json | undefined)?.source as Json | undefined)
          ?.sourceId === ROW_MAKES_SOURCE,
    );
    if (!listed && !declaresRowRules(definition)) return [];
    // Every type a rule can make, also when none does now.
    const operations = rows(definition, 'operations');
    const types = rows(definition, 'entities').flatMap((one) => {
      const entityId = String(one.entityId);
      const [list] = listsOf(definition, [entityId]);
      return active(one) &&
        list !== undefined &&
        createOf(operations, entityId) !== undefined &&
        (rowActsIn(definition, entityId).some(({ posts }) => posts) ||
          (/:entity\.custom_/u.test(entityId) &&
            archiveOf(operations, entityId) !== undefined))
        ? [{ entityId, label: String(one.label ?? entityId), list }]
        : [];
    });
    if (!types.length) return [];
    const typeIds = types.map(({ entityId }) => entityId).sort();
    const M = ROW_MAKES;
    return [
      {
        sourceId: ROW_MAKES_SOURCE,
        label: 'What was made from rows',
        row: 'One record that was made from a row, by a person at the row or by one of your rules.',
        explains:
          'What was undone stays here and says so. A rule that was changed later does not change what it made before.',
        columns: [
          { columnId: M.made, label: 'Made on', value: { kind: 'date' } },
          {
            columnId: M.kind,
            label: 'What was made',
            value: choice(
              Object.fromEntries(
                types.map(({ entityId, label }) => [entityId, label]),
              ),
            ),
          },
          { columnId: M.rule, label: 'By which rule', value: { kind: 'text' } },
          { columnId: M.books, label: 'Books the row', value: YES_NO },
          { columnId: M.alone, label: 'By itself', value: YES_NO },
          {
            columnId: M.by,
            label: 'For whom',
            value: { kind: 'text' },
            empty: true,
          },
          {
            columnId: M.stands,
            label: 'State',
            value: choice(ROW_MAKE_STANDS),
          },
          {
            columnId: M.undone,
            label: 'Undone on',
            value: { kind: 'date' },
            empty: true,
          },
          {
            columnId: M.undoneBy,
            label: 'Undone by',
            value: { kind: 'text' },
            empty: true,
          },
          {
            columnId: M.record,
            label: 'Record',
            value: { kind: 'record', typeIds },
          },
        ],
        standsFor: { columnId: M.record },
        parts: types.map(({ entityId, label, list }) => ({
          partId: rowMakesPart(entityId),
          label,
          rests: wholeLists([list]),
        })),
        judged: true,
        speaksOf: 'now',
        companies: 'one',
        order: [{ columnId: M.made, direction: 'descending' }],
        limits: { rows: 50_000 },
        ready: [
          {
            label: 'What was made from rows',
            views: [
              {
                label: 'All',
                columns: [M.made, M.kind, M.rule, M.alone, M.by, M.stands],
              },
            ],
            buttons: [{ label: 'Undo the booking', does: 'undoMake' }],
          },
        ],
      },
    ];
  },
});
