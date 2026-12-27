/**
 * CODE-READ-1: two trades that no code names. A pottery with kilns and requests
 * to fire, and a boat yard with skiffs, their repairs and keepers. Each has a
 * query of its own. Invented words and figures only.
 */
import {
  companyQueryColumnId,
  companyQuerySourceId,
  companyQueryTitleId,
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import {
  entity,
  field,
  installed,
  relation,
  shopOf,
  SHOP,
  TECHNICIAN,
  technicianRole,
} from './role-reads-fixture.js';

export const KILN = 'custom_kilns';
export const REQUEST = 'custom_firing_requests';
export const SKIFF = 'custom_skiffs';
export const REPAIR = `${SKIFF}_lines`;
const query = (type: string) => `northstar.app:query.${type}_list`;
export const option = (local: string) => `northstar.app:option.${local}`;
const set = (patches: readonly unknown[]) => ({ kind: 'changeSet', patches });
const type = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const KIND = { label: 'Kind', type: 'choice', options: ['Gas', 'Wood'] };

export const TRADES: readonly unknown[] = [
  set([
    type('Kilns', [KIND, { label: 'Last fired', type: 'date' }]),
    type('Firing requests', [
      KIND,
      { label: 'Day', type: 'date' },
      { label: 'Answer', type: 'choice', options: ['Taken', 'Refused'] },
    ]),
    type('Skiffs', [{ label: 'Worth', type: 'decimal', scale: 2 }]),
    {
      kind: 'addLineTable',
      entity: entity(SKIFF),
      label: 'Repairs',
      fields: [
        { label: 'What', type: 'text', required: true },
        { label: 'Cost', type: 'decimal', scale: 2, required: true },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(SKIFF),
      label: 'Keeper',
      target: entity('party'),
      required: false,
    },
  ]),
];

export const compiledQuery = (block: unknown): LogicBlockDefinition => {
  const parsed = LogicBlockDefinitionSchema.parse(block);
  return { ...parsed, compiled: compileLogicBlock(parsed) };
};
const text = (key: string, label: string) => ({ key, label, type: 'text' });
const number = (key: string, label: string) => ({
  key,
  label,
  type: 'integer',
});

/** "Which kilns stood cold for more than so many days while we refused a
 * request for that kind?" */
export const coldKilns = (most = 500): LogicBlockDefinition =>
  compiledQuery({
    logicBlockId: 'cold-kilns',
    label: 'Cold kilns while we refused a firing',
    description: 'Kilns not fired for longer than the days asked for.',
    inputs: [
      { key: 'today', label: 'Today', type: 'date' },
      number('longerThan', 'Cold for more than (days)'),
      {
        key: 'kilns',
        label: 'Kilns',
        type: 'rows',
        columns: [
          text('id', 'Kiln'),
          text('sort', 'Kind'),
          { key: 'fired', label: 'Last fired', type: 'date', optional: true },
        ],
      },
      {
        key: 'refused',
        label: 'Refused',
        type: 'rows',
        columns: [
          text('sort', 'Kind'),
          { key: 'day', label: 'Day', type: 'date' },
        ],
      },
    ],
    outputs: [
      {
        key: 'cold',
        label: 'Cold kilns',
        type: 'rows',
        columns: [
          text('kiln', 'Kiln'),
          number('days', 'Days cold'),
          number('missed', 'Refused'),
        ],
      },
    ],
    body: [
      "const at = (day: string) => { const [y, m, d] = day.split('-').map(Number) as [number, number, number]; const a = Math.floor((14 - m) / 12); const yy = y + 4800 - a; const mm = m + 12 * a - 3; return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400); };",
      'const cold = input.kilns.flatMap(({ id, sort, fired }) => {',
      '  if (fired === null) return [];',
      '  const days = at(input.today) - at(fired);',
      '  const missed = input.refused.filter((one) => one.sort === sort && one.day >= fired).length;',
      '  return days > input.longerThan && missed > 0 ? [{ kiln: id, days, missed }] : [];',
      '});',
      'return { cold: cold.sort((a, b) => b.days - a.days) };',
    ].join('\n'),
    examples: [
      {
        label: 'One of two',
        input: {
          today: '2026-06-30',
          longerThan: 20,
          kilns: [
            { id: 'a', sort: 'gas', fired: '2026-06-05' },
            { id: 'b', sort: 'gas', fired: null },
          ],
          refused: [{ sort: 'gas', day: '2026-06-10' }],
        },
        output: { cold: [{ kiln: 'a', days: 25, missed: 1 }] },
      },
    ],
    looksUp: {
      reads: [
        {
          port: 'kilns',
          from: { kind: 'records', queryId: query(KILN) },
          columns: [
            { key: 'id', itself: true },
            { key: 'sort', of: field(`${KILN}_kind`), as: 'label' },
            { key: 'fired', of: field(`${KILN}_last_fired`) },
          ],
          most,
        },
        {
          port: 'refused',
          from: { kind: 'records', queryId: query(REQUEST) },
          columns: [
            { key: 'sort', of: field(`${REQUEST}_kind`), as: 'label' },
            { key: 'day', of: field(`${REQUEST}_day`) },
          ],
          only: [
            {
              of: field(`${REQUEST}_answer`),
              value: option(`${REQUEST}_answer_refused`),
            },
          ],
          most: 500,
        },
      ],
      asks: [
        { port: 'today', start: { kind: 'today' }, fixed: true },
        { port: 'longerThan', start: { kind: 'value', value: 20 } },
      ],
      gives: {
        kind: 'rows',
        port: 'cold',
        row: 'One kiln that stood cold',
        columns: [
          { key: 'kiln', value: { kind: 'record', typeId: entity(KILN) } },
          { key: 'days', value: { kind: 'count', unit: 'days' } },
          { key: 'missed', value: { kind: 'count', unit: 'requests' } },
        ],
        standsFor: 'kiln',
      },
    },
  });

/** "Which skiffs cost more to repair than they are worth?" */
export const dearSkiffs = (onlyOwn = false): LogicBlockDefinition =>
  compiledQuery({
    logicBlockId: onlyOwn ? 'my-dear-skiffs' : 'dear-skiffs',
    label: 'Skiffs repaired for more than they are worth',
    description: 'Adds up the repairs of each skiff.',
    inputs: [
      {
        key: 'skiffs',
        label: 'Skiffs',
        type: 'rows',
        columns: [
          text('id', 'Skiff'),
          { ...number('worth', 'Worth'), optional: true },
          { ...text('keeper', 'Keeper'), optional: true },
        ],
      },
      {
        key: 'repairs',
        label: 'Repairs',
        type: 'rows',
        columns: [text('skiff', 'Skiff'), number('cost', 'Cost')],
      },
    ],
    outputs: [
      {
        key: 'dear',
        label: 'Dear skiffs',
        type: 'rows',
        columns: [
          text('skiff', 'Skiff'),
          { ...text('keeper', 'Keeper'), type: 'text' },
          number('over', 'Over its worth'),
        ],
      },
    ],
    body: [
      'const dear = input.skiffs.flatMap(({ id, worth, keeper }) => {',
      '  const spent = input.repairs.filter(({ skiff }) => skiff === id).reduce((all, { cost }) => all + cost, 0);',
      "  return worth !== null && spent > worth ? [{ skiff: id, keeper: keeper ?? 'nobody', over: spent - worth }] : [];",
      '});',
      'return { dear };',
    ].join('\n'),
    examples: [
      {
        label: 'One over by 5.50',
        input: {
          skiffs: [{ id: 'a', worth: 10000, keeper: null }],
          repairs: [
            { skiff: 'a', cost: 6000 },
            { skiff: 'a', cost: 4550 },
          ],
        },
        output: { dear: [{ skiff: 'a', keeper: 'nobody', over: 550 }] },
      },
    ],
    looksUp: {
      reads: [
        {
          port: 'skiffs',
          from: { kind: 'records', queryId: query(SKIFF) },
          columns: [
            { key: 'id', itself: true },
            { key: 'worth', of: field(`${SKIFF}_worth`), decimals: 2 },
            { key: 'keeper', of: relation(`${SKIFF}_keeper`), as: 'title' },
          ],
          most: 500,
          ...(onlyOwn && { onlyOwn: true }),
        },
        {
          port: 'repairs',
          from: { kind: 'records', queryId: query(REPAIR) },
          columns: [
            { key: 'skiff', of: relation(`${REPAIR}_parent`) },
            { key: 'cost', of: field(`${REPAIR}_cost`), decimals: 2 },
          ],
          most: 500,
          ...(onlyOwn && { onlyOwn: true }),
        },
      ],
      gives: {
        kind: 'rows',
        port: 'dear',
        row: 'One skiff',
        columns: [
          { key: 'skiff', value: { kind: 'record', typeId: entity(SKIFF) } },
          { key: 'keeper', value: { kind: 'text' } },
          {
            key: 'over',
            value: { kind: 'quantity', unit: 'marks', decimals: 2 },
          },
        ],
        standsFor: 'skiff',
      },
    },
  });

const save = (block: LogicBlockDefinition) => ({
  kind: 'saveLogicBlock',
  block,
});
/** The skiffs that are the reader's own, each with what it is worth: no link to
 * a record that all companies share. */
export const ownWorth = (): LogicBlockDefinition =>
  compiledQuery({
    logicBlockId: 'my-worth',
    label: 'What my skiffs are worth',
    description: 'Each skiff with its worth.',
    inputs: [
      {
        key: 'skiffs',
        label: 'Skiffs',
        type: 'rows',
        columns: [
          text('id', 'Skiff'),
          { ...number('worth', 'Worth'), optional: true },
        ],
      },
    ],
    outputs: [
      {
        key: 'all',
        label: 'Skiffs',
        type: 'rows',
        columns: [text('skiff', 'Skiff'), number('worth', 'Worth')],
      },
    ],
    body: 'return { all: input.skiffs.map(({ id, worth }) => ({ skiff: id, worth: worth ?? 0 })) };',
    examples: [
      {
        label: 'One of 100',
        input: { skiffs: [{ id: 'a', worth: 10000 }] },
        output: { all: [{ skiff: 'a', worth: 10000 }] },
      },
    ],
    looksUp: {
      reads: [
        {
          port: 'skiffs',
          from: { kind: 'records', queryId: query(SKIFF) },
          columns: [
            { key: 'id', itself: true },
            { key: 'worth', of: field(`${SKIFF}_worth`), decimals: 2 },
          ],
          most: 500,
          onlyOwn: true,
        },
      ],
      gives: {
        kind: 'rows',
        port: 'all',
        row: 'A skiff.',
        columns: [
          { key: 'skiff', value: { kind: 'record', typeId: entity(SKIFF) } },
          {
            key: 'worth',
            value: { kind: 'money', currency: 'USD', decimals: 2 },
          },
        ],
        standsFor: 'skiff',
      },
    },
  });
export const QUERIES = () =>
  [coldKilns(), dearSkiffs(), dearSkiffs(true)].map(save);
const role = {
  kind: 'declareRoleReads',
  roleKey: TECHNICIAN,
};
export const hideWorth = {
  ...role,
  entity: entity(SKIFF),
  hiddenFields: [field(`${SKIFF}_worth`)],
};
/** Whether a request was refused is kept from the technician. */
export const hideAnswers = {
  ...role,
  entity: entity(REQUEST),
  hiddenFields: [field(`${REQUEST}_answer`)],
};
export const ownSkiffs = {
  ...role,
  entity: entity(SKIFF),
  hiddenFields: [],
  ownBy: relation(`${SKIFF}_keeper`),
};

/** The two trades, a role for the technician, and what is changed after. */
export const trades = (...changes: readonly unknown[]) =>
  shopOf([...SHOP, ...TRADES], technicianRole, ...changes);
type Row = Record<string, unknown>;
/** The ordinary List of kilns once more, with the query's rows in it: what the
 * list block writes when a company chooses a source for a list. */
export const listOverQuery = (
  authored: Row,
  logicBlockId: string,
  record: string,
  figure: string,
  format?: 'money',
): Row => {
  const from = (authored.surfaces as Row[]).find(
    ({ surfaceId }) => surfaceId === `northstar.app:surface.${KILN}_list`,
  )!;
  const local = logicBlockId.replaceAll('-', '_');
  const column = (field: string, label: string, at: number) => ({
    columnId: `northstar.app:list_column.${local}_${String(at)}`,
    field,
    label,
    orderKey: at * 10,
    priority: at - 1,
    role: at === 1 ? 'title' : 'value',
    sortable: true,
  });
  return {
    ...(JSON.parse(
      JSON.stringify(from).replaceAll(`${KILN}_list_`, `${local}_list_`),
    ) as Row),
    surfaceId: listSurface(logicBlockId),
    label: `List of ${logicBlockId}`,
    list: {
      ...(from.list as Row),
      source: { sourceId: companyQuerySourceId(logicBlockId) },
      columns: [
        column(companyQueryTitleId(logicBlockId, record), 'Name', 1),
        {
          ...column(companyQueryColumnId(logicBlockId, figure), 'Figure', 2),
          ...(format && { format }),
        },
      ],
      defaultSort: [],
    },
  };
};
const listSurface = (logicBlockId: string) =>
  `northstar.app:surface.${logicBlockId.replaceAll('-', '_')}_list`;

export const tradesRelease = (...changes: readonly unknown[]) =>
  installed(
    (authored) =>
      changes.length === 0
        ? authored
        : {
            ...authored,
            surfaces: [
              ...(authored.surfaces as Row[]),
              listOverQuery(authored, 'cold-kilns', 'kiln', 'days'),
              listOverQuery(authored, 'dear-skiffs', 'skiff', 'over'),
              ...((authored.logicBlocks ?? []) as Row[]).flatMap(
                ({ logicBlockId }) =>
                  logicBlockId === 'my-worth'
                    ? listOverQuery(
                        authored,
                        logicBlockId,
                        'skiff',
                        'worth',
                        'money',
                      )
                    : logicBlockId === 'wood-by-kiln'
                      ? listOverQuery(authored, logicBlockId, 'kiln', 'heat')
                      : [],
              ),
            ],
          },
    [...TRADES, technicianRole, ...changes],
  );
/** The technician may also see who the contacts of the company are. */
export const seesKeepers = (authored: Record<string, unknown>) =>
  technicianRole(authored, ['northstar.app:permission.party_read']);
