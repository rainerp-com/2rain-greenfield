/**
 * APP-QUALITY-1: the made-up trailer shop, set up from blocks alone, with what a
 * setup does last. Test words only: no runtime code knows them.
 */
import { menuOffers } from '../../packages/customization/src/change-kinds/declare-menu.js';
import { suggestedWorklists } from '../../packages/customization/src/worklists.js';
import assert from 'node:assert/strict';
import { bookingRoleFigures } from '../../packages/canonical-model/src/booking-facts-source.js';
import {
  rows,
  target,
} from '../../packages/canonical-model/src/record-fact.js';
import {
  entity,
  field,
  relation,
  set,
  STEPS,
  TYPES,
} from './three-in-one-setup.js';

/** The last thing a setup does: what waits, and the menu by what it does. */
const LOOK = [
  {
    // People call a rental by its number, so nobody types a name for it.
    name: 'Rental orders number themselves',
    draft: () => ({
      kind: 'declareNumbering',
      entity: entity(TYPES.rental),
      numberField: field(`${TYPES.rental}_name`),
      prefix: 'RO',
      start: '1001',
      earlier: 'keep',
      name: 'yes',
    }),
  },
  {
    // The owner asked for the destination at a glance. This shop's own
    // ordinary saved view selects its actual configured fields; no renderer
    // or generic runtime sees any of these test labels.
    name: 'Rental list shows customer, destination, dates and state',
    draft: (authored: Record<string, unknown>) => {
      const queries = new Set(
        rows(authored, 'queries')
          .filter((q) => target(q.sourceEntity) === entity(TYPES.rental))
          .map((q) => String(q.queryId)),
      );
      const surface = rows(authored, 'surfaces').find(
        (one) =>
          one.surfaceRole === 'list' &&
          queries.has(target(one.dataSource) ?? '') &&
          one.list,
      );
      assert.ok(surface, 'the configured rental list has its own definition');
      const columns = rows(surface.list, 'columns');
      const booking = bookingRoleFigures(authored).filter(
        (figure) => figure.ofTypeId === entity(TYPES.rental),
      );
      assert.equal(booking.length, 1);
      const unit = booking[0]!.figureId;
      const requested = [
        field(`${TYPES.rental}_name`),
        relation(`${TYPES.rental}_customer`),
        field(`${TYPES.rental}_destination`),
        field(`${TYPES.rental}_starts_at`),
        field(`${TYPES.rental}_ends_at`),
      ];
      const shown = requested.map((id) => {
        const column = columns.find((column) => column.field === id);
        assert.ok(column, id);
        return String(column.columnId);
      });
      const status = columns.find((column) => column.role === 'status');
      assert.ok(status);
      return set([
        {
          kind: 'saveListView',
          surface: surface.surfaceId,
          label: 'All',
          columns: [
            ...shown.slice(0, 2),
            unit,
            ...shown.slice(2),
            String(status.columnId),
          ],
          sort: [],
          filters: [],
        },
        {
          kind: 'saveListView',
          surface: surface.surfaceId,
          label: 'All columns',
          columns: [...columns.map((column) => String(column.columnId)), unit],
          sort: [],
          filters: [],
        },
      ]);
    },
  },
  {
    name: 'What waits stands on Today and in the menu',
    draft: (authored: Record<string, unknown>) =>
      set([...suggestedWorklists(authored)]),
  },
  {
    name: 'The menu by what the company does',
    draft: (authored: Record<string, unknown>) => {
      const { top, groups, noLink } = menuOffers(authored)[0]!.suggested;
      return {
        kind: 'declareMenu',
        top,
        groups: groups.map(({ groupId, label, icon, entries }) => ({
          ...(groupId && { group: groupId }),
          name: label,
          ...(icon && { icon }),
          entries,
        })),
        noLink,
      };
    },
  },
];

/** What one of them is called, said when its type is made. */
const ONE: Readonly<Record<string, string>> = {
  'Billing rates': 'Billing rate',
  'Credit notes': 'Credit note',
  'Credit refunds': 'Credit refund',
  'Customer invoices': 'Customer invoice',
  'Customer payments': 'Customer payment',
  'Customer refunds': 'Customer refund',
  'Deposits held': 'Deposit held',
  'Fleet units': 'Fleet unit',
  'Goods receipts': 'Goods receipt',
  Jobs: 'Job',
  'Purchase orders': 'Purchase order',
  'Rental orders': 'Rental order',
  'Sales orders': 'Sales order',
  'Supplier bills': 'Supplier bill',
  'Supplier payments': 'Supplier payment',
};
type Change = { readonly kind: string; readonly label?: string };
const named = <T>(change: T): T => {
  const one = change as Change & { readonly patches?: readonly Change[] };
  return (
    one.patches
      ? { ...one, patches: one.patches.map(named) }
      : one.kind === 'addRecordType' && ONE[one.label ?? '']
        ? { ...one, one: ONE[one.label!] }
        : one
  ) as T;
};

export const SHOP_STEPS = STEPS.filter(
  ({ name }) =>
    ![
      'The named role approves a rental quote',
      'Staff role Rental approver',
      'Staff role Rental clerk',
      'Staff role Technician',
    ].includes(name),
)
  .map((step) =>
    // One person runs the shop: nobody else is asked to agree to a quote.
    step.name === 'Rental orders'
      ? {
          name: step.name,
          draft: (authored: Record<string, unknown>) =>
            set(
              (step.draft(authored) as { patches: { kind: string }[] }).patches
                .filter(({ kind }) => kind !== 'requireApproval')
                .map((patch) =>
                  patch.kind === 'addRecordType'
                    ? {
                        ...patch,
                        fields: [
                          ...((patch as { fields?: readonly unknown[] })
                            .fields ?? []),
                          {
                            label: 'Fulfilment',
                            type: 'choice',
                            options: ['Customer pickup', 'Delivery'],
                            required: true,
                          },
                          {
                            label: 'Destination',
                            type: 'text',
                            required: true,
                          },
                        ],
                      }
                    : patch,
                ),
            ),
        }
      : step,
  )
  .map((step) => ({
    ...step,
    draft: (authored: Record<string, unknown>) => named(step.draft(authored)),
  }))
  .concat(LOOK as never);
