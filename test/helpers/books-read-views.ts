/**
 * BOOKS-READ-1: views that go by more than plain values, on types a test makes:
 * punts with loads, some of them landed, and piers with a figure over their punts.
 */
import { applied } from './books-ask-design.js';
import type { Json } from './monthly-books-designs.js';

const N = 'northstar.app:';
const number = (label: string) => ({ label, type: 'decimal', scale: 2 });
const name = { label: 'Name', type: 'text', required: true };
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: `${N}entity.${from}`,
  label,
  target: `${N}entity.${to}`,
});
const query = (local: string) => ({
  kind: 'queryReference',
  schemaVersion: 'v6',
  targetId: `${N}query.${local}`,
});
export const PUNT_LIST = `${N}surface.custom_punt_list`;
export const PIER_LIST = `${N}surface.custom_pier_list`;
const OUT = (one: string) => `${N}list_output.custom_punt_list_${one}`;
const FIGURE = (one: string) => `${N}list_figure.custom_pier_list_${one}`;
const FULL = `${N}list_band.custom_pier_list_full`;

export function withViews(authored: Json): Json {
  const own = applied(authored, [
    ...[
      { label: 'Pier', fields: [name] },
      {
        label: 'Punt',
        fields: [
          name,
          { label: 'Due', type: 'date' },
          number('Weight'),
          { label: 'Kind', type: 'choice', options: ['Flat', 'Deep'] },
        ],
      },
      { label: 'Landing', fields: [name, number('Landed')] },
    ].map((one) => ({
      kind: 'addRecordType',
      companyOwnership: 'entityOwned',
      ...one,
    })),
    {
      kind: 'addLineTable',
      entity: `${N}entity.custom_punt`,
      label: 'Loads',
      fields: [{ label: 'What', type: 'text' }, number('Amount')],
    },
    link('custom_punt', 'Pier', 'custom_pier'),
    link('custom_landing', 'Load', 'custom_punt_lines'),
  ]);
  type Row = Record<string, unknown>;
  const column = (list: string, field: string, at: number) => ({
    columnId: field.replace(/:list_[a-z]+\./u, ':list_column.'),
    field,
    label: field.split('_').at(-1)!,
    orderKey: 700 + at,
    role: 'value',
    priority: 70 + at,
    sortable: false,
    list,
  });
  const more: Record<string, Row> = {
    [PUNT_LIST]: {
      progress: {
        lines: {
          query: query('custom_punt_lines_list'),
          relation: `${N}relation.custom_punt_lines_parent`,
          quantity: `${N}field.custom_punt_lines_amount`,
        },
        done: {
          query: query('custom_landing_list'),
          relation: `${N}relation.custom_landing_load`,
          quantity: `${N}field.custom_landing_landed`,
        },
        outputs: {
          ordered: OUT('ordered'),
          done: OUT('done'),
          open: OUT('open'),
        },
      },
      columns: ['ordered', 'done', 'open'].map((one, at) =>
        column('punt', OUT(one), at),
      ),
      views: [
        { label: 'To land', open: true },
        {
          label: 'Overdue',
          before: {
            field: `${N}field.custom_punt_due`,
            anchor: 'startOfTodayUtc',
          },
        },
        {
          label: 'Flat ones',
          filters: [
            {
              field: `${N}field.custom_punt_kind`,
              value: `${N}option.custom_punt_kind_flat`,
            },
          ],
        },
      ],
    },
    [PIER_LIST]: {
      figures: {
        sums: [
          {
            figureId: FIGURE('weight'),
            rows: {
              query: query('custom_punt_list'),
              match: `${N}relation.custom_punt_pier`,
              relation: true,
              quantity: `${N}field.custom_punt_weight`,
            },
            sum: 'rows',
          },
        ],
        bands: [
          {
            figureId: FIGURE('state'),
            of: FIGURE('weight'),
            cases: [
              {
                value: `${N}list_band.custom_pier_list_light`,
                label: 'Light',
                below: { value: '10' },
              },
            ],
            otherwise: { value: FULL, label: 'Full' },
          },
        ],
      },
      columns: [column('pier', FIGURE('weight'), 0)],
      views: [
        {
          label: 'Full piers',
          band: { figure: FIGURE('state'), values: [FULL] },
        },
      ],
    },
  };
  return {
    ...own,
    surfaces: (own.surfaces as Row[]).map((surface) => {
      const extra = more[String(surface.surfaceId)];
      if (!extra) return surface;
      const { columns, views, ...rest } = extra as {
        columns: Row[];
        views: Row[];
      };
      const list = surface.list as Row & { columns: Row[]; views: Row[] };
      const local = String(surface.surfaceId).split('surface.')[1]!;
      const slots = surface.slots as Row[];
      return {
        ...surface,
        slots: slots.some(({ slot }) => slot === 'savedViews')
          ? slots
          : [
              ...slots,
              {
                ...slots[0]!,
                slot: 'savedViews',
                slotId: `${N}slot.${local}_saved_views`,
                orderKey: 15,
              },
            ],
        list: {
          ...list,
          ...rest,
          columns: [
            ...list.columns,
            ...columns.map(({ list: _list, ...one }) => {
              void _list;
              return one;
            }),
          ],
          views: [
            ...(list.views.length
              ? list.views
              : [
                  {
                    viewId: `${N}list_view.${local}_all`,
                    label: 'All',
                    orderKey: 10,
                    filters: [],
                  },
                ]),
            ...views.map((view, at) => ({
              filters: [],
              ...view,
              viewId: `${N}list_view.${local}_more_${String(at)}`,
              orderKey: 900 + at,
            })),
          ],
        },
      };
    }),
  } as Json;
}
