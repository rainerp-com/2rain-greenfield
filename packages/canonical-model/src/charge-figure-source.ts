/**
 * RUNNING-CHARGE-2 as a figure of the catalogue (SMART-LIST-1): what each record
 * a price rule bills has been charged so far, billed already and not yet billed.
 * The billing engine works it out for the rows of one page, as each person may
 * see the prices and the invoices.
 */
import {
  registerEngineSourceProvider,
  type EngineFigureDeclaration,
} from './engine-sources.js';
import { companyListOf } from './step-deadline.js';
import { RUNNING_CHARGE_PAGE_LIMIT } from './surface-list.js';

const P = 'northstar.charge';
export const CHARGE_PROVIDER = P;
export const chargeFigureId = (entityId: string): string =>
  `${P}:figure.so_far_${entityId.split(':entity.')[1] ?? 'type'}`;
export const CHARGE = {
  currency: `${P}:column.currency`,
  billed: `${P}:column.billed`,
  unbilled: `${P}:column.unbilled`,
  note: `${P}:column.note`,
} as const;

/**
 * A list with the older spelling of this figure (`charge`, RUNNING-CHARGE-2) read
 * as the one every other figure has. Companies stored it, so it stays as it is
 * in their designs and releases; readers meet a figure.
 */
export function withChargeAsFigure<
  T extends {
    readonly columns: readonly {
      readonly field: string;
      readonly charge?: unknown;
    }[];
  },
>(list: T, entityOf: () => string): T {
  return list.columns.some(({ charge }) => charge)
    ? {
        ...list,
        columns: list.columns.map((column) => {
          if (!column.charge) return column;
          const { charge, ...rest } = column;
          void charge;
          return { ...rest, field: chargeFigureId(entityOf()), figure: true };
        }),
      }
    : list;
}

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};

registerEngineSourceProvider({
  provider: P,
  figures: (revision) => {
    const queries = new Map(
      rows(revision, 'queries').map((query) => [String(query.queryId), query]),
    );
    const lists = new Map<string, string>();
    // One figure for a type, over all its rules that draft onto an invoice.
    for (const plan of rows(revision, 'billingPlans')) {
      const bindings = plan.bindings as Row | undefined;
      const quoteId = String(bindings?.quoteQueryId);
      const query = bindings?.drafts ? queries.get(quoteId) : undefined;
      const entityId = String(
        (query?.sourceEntity as Row | undefined)?.targetId,
      );
      if (!query || query.lifecycle === 'retired' || lists.has(entityId))
        continue;
      const list = companyListOf(revision, entityId);
      if (list) lists.set(entityId, list);
    }
    return [...lists].map(([entityId, listId]): EngineFigureDeclaration => ({
      figureId: chargeFigureId(entityId),
      ofTypeId: entityId,
      label: 'Charge so far (before tax)',
      about:
        'what each row shown has been charged so far: what is on an invoice already, drafts included, plus what Generate charges would still draft. It is shown only, never posted',
      value: { kind: 'money', currency: { columnId: CHARGE.currency } },
      beside: [
        {
          columnId: CHARGE.currency,
          label: 'Currency',
          value: { kind: 'text' },
        },
        {
          columnId: CHARGE.billed,
          label: 'Billed already',
          value: { kind: 'money', currency: { columnId: CHARGE.currency } },
        },
        {
          columnId: CHARGE.unbilled,
          label: 'Not yet billed',
          value: { kind: 'money', currency: { columnId: CHARGE.currency } },
        },
        { columnId: CHARGE.note, label: 'Note', value: { kind: 'text' } },
      ],
      note: { columnId: CHARGE.note },
      // The prices and the invoices are asked by the reader itself.
      rests: { queryIds: [listId], fieldIds: [] },
      judged: true,
      known: 'shown',
      speaksOf: 'now',
      limits: {
        rows: RUNNING_CHARGE_PAGE_LIMIT,
        page: RUNNING_CHARGE_PAGE_LIMIT,
      },
    }));
  },
});
