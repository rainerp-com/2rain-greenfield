/**
 * OUTSIDE-1, E: what is due to go by a signed rule within fourteen days, as rows
 * of any list a company makes. Who is told of a row is the database's own answer
 * for each person: an owner, or who may press "Do not erase"; the list of the
 * record's type is asked besides, for a row names the record. Records that all
 * companies share have no company's list: they stand on the page of their rule.
 */
import type { Condition } from './condition.js';
import {
  listedTypes,
  recordColumns,
  typeParts,
} from './engine-listed-types.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
} from './engine-sources.js';
import { erasingsOf } from './erasing.js';

const P = 'northstar.erasing';
export const ERASING_PROVIDER = P;
export const ERASING_SOURCE = `${P}:source.due_to_go`;
export const ERASING_ROWS_LIMIT = 50_000;
export const DUE_TO_GO = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  type: `${P}:column.type`,
  rule: `${P}:column.rule`,
  due: `${P}:column.due`,
  nights: `${P}:column.nights`,
  state: `${P}:column.state`,
  why: `${P}:column.why`,
  keep: `${P}:column.do_not_erase`,
} as const;
/** Numbered, because a choice stands in the order of its IDs. */
export const DUE_TO_GO_STATES = {
  would: `${P}:state.s1_would_have_gone`,
  stands: `${P}:state.s2_stands`,
  waits: `${P}:state.s3_waits`,
  stays: `${P}:state.s4_values_stay`,
} as const;

const inState = (optionId: string): Condition => ({
  kind: 'comparison',
  schemaVersion: 'v6',
  operator: 'equal',
  left: { kind: 'engine', schemaVersion: 'v6', valueId: DUE_TO_GO.state },
  right: {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: { kind: 'text', value: optionId },
  },
});

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const rules = erasingsOf(revision);
    const types = listedTypes(
      revision,
      rules.map(({ entityId }) => entityId),
    );
    if (types.length === 0) return [];
    const columns: EngineColumnDeclaration[] = [
      ...recordColumns(types, DUE_TO_GO),
      {
        columnId: DUE_TO_GO.rule,
        label: 'By the rule',
        value: {
          kind: 'choice',
          options: rules
            .filter(({ entityId }) =>
              types.some((type) => type.entityId === entityId),
            )
            .map(({ erasingId, title }) => ({
              optionId: erasingId,
              label: title,
            })),
        },
      },
      { columnId: DUE_TO_GO.due, label: 'Due', value: { kind: 'instant' } },
      {
        columnId: DUE_TO_GO.nights,
        label: 'Nights on the list, of seven',
        value: { kind: 'count', unit: '' },
      },
      {
        columnId: DUE_TO_GO.state,
        label: 'Now',
        value: {
          kind: 'choice',
          options: [
            {
              optionId: DUE_TO_GO_STATES.would,
              label: 'Would have gone; nothing is erased by this version',
            },
            {
              optionId: DUE_TO_GO_STATES.stands,
              label: 'Stands its seven days',
            },
            { optionId: DUE_TO_GO_STATES.waits, label: 'Waits' },
            { optionId: DUE_TO_GO_STATES.stays, label: 'Its values stay' },
          ],
        },
      },
      {
        columnId: DUE_TO_GO.why,
        label: 'Why it stays',
        value: { kind: 'text' },
        empty: true,
      },
      {
        columnId: DUE_TO_GO.keep,
        label: 'Do not erase',
        value: { kind: 'page', label: 'Do not erase', here: true },
        empty: true,
      },
    ];
    const view = (label: string, conditions?: Condition) => ({
      label,
      columns: columns.flatMap(({ columnId }) =>
        columnId === DUE_TO_GO.record ? [] : [columnId],
      ),
      sort: [
        { column: DUE_TO_GO.due, direction: 'ascending' as const },
        { column: DUE_TO_GO.title, direction: 'ascending' as const },
      ],
      ...(conditions && { conditions }),
    });
    return [
      {
        sourceId: ERASING_SOURCE,
        label: 'Due to go',
        row: 'One record whose words or files are due to go within fourteen days, by a rule that was signed. Nothing is erased by this version.',
        columns,
        standsFor: { columnId: DUE_TO_GO.record },
        parts: typeParts(P, types),
        speaksOf: 'now',
        companies: 'one',
        judged: true,
        narrowedBy: [DUE_TO_GO.record],
        order: [
          { columnId: DUE_TO_GO.due, direction: 'ascending' },
          { columnId: DUE_TO_GO.title, direction: 'ascending' },
        ],
        limits: { rows: ERASING_ROWS_LIMIT },
        ready: [
          {
            label: 'Due to go',
            views: [
              view('Goes in the next 14 days'),
              view('Do not erase, or waiting', inState(DUE_TO_GO_STATES.waits)),
              view('Would have gone', inState(DUE_TO_GO_STATES.would)),
            ],
          },
        ],
      },
    ];
  },
});
