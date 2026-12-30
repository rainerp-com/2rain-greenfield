/**
 * PAY-ONLINE-1: what the shared catalogues know of paying online. A type can be paid
 * online by what it is made of: customers owe on its papers, and a payment that waits to be
 * brought to the bank can be used on them. No type, service or page is named. It declares
 *   - a source: every link that was asked for, and every payment that was heard of;
 *   - two figures beside each paper: the link where it can be paid now, and what came
 *     online and waits to be booked, so that a list or a reminder can go by it.
 */
import {
  designRows,
  listedTypes,
  localType,
  recordColumns,
  typeParts,
} from './engine-listed-types.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineValue,
} from './engine-sources.js';
import {
  PAY,
  PAY_PROVIDER,
  PAY_SOURCE,
  PAY_STANDS,
  PAY_WHY,
  paidOnlineTypes,
} from './online-payment-types.js';

const P = PAY_PROVIDER;

export const payLinkFigure = (entityId: string): string =>
  `${P}:figure.link_${localType(entityId)}`;
export const payCameFigure = (entityId: string): string =>
  `${P}:figure.came_${localType(entityId)}`;

const choice = (of: Readonly<Record<string, string>>): EngineValue => ({
  kind: 'choice',
  options: Object.entries(of).map(([optionId, label]) => ({ optionId, label })),
});
const text = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
  empty: true,
});
const moment = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'instant' },
  empty: true,
});
const money = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'money', currency: { columnId: PAY.currency } },
  empty: true,
  adds: true,
});
const LIMIT = 20_000;

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const types = listedTypes(
      revision,
      paidOnlineTypes((name) => designRows(revision, name)),
    );
    if (!types.length) return [];
    const shown = [
      PAY.title,
      PAY.amount,
      PAY.stands,
      PAY.why,
      PAY.paid,
      PAY.fee,
      PAY.waitsFor,
      PAY.asked,
      PAY.until,
    ];
    return [
      {
        sourceId: PAY_SOURCE,
        label: 'Payments online',
        row: 'One link that was asked for, or one payment that came on it.',
        explains:
          'A payment counts once the service itself confirmed it. Its fee is shown and not booked: it is booked with the payout. A link that was ended is closed only when the service says so.',
        columns: [
          ...recordColumns(types, PAY).map((column) => ({
            ...column,
            empty: true as const,
          })),
          text(PAY.number, 'Number'),
          money(PAY.amount, 'Amount'),
          money(PAY.fee, 'Fee of the service'),
          text(PAY.currency, 'Currency'),
          { columnId: PAY.stands, label: 'Stands', value: choice(PAY_STANDS) },
          {
            columnId: PAY.why,
            label: 'Why',
            value: choice(PAY_WHY),
            empty: true,
          },
          moment(PAY.asked, 'Asked on'),
          moment(PAY.until, 'Open until'),
          moment(PAY.paid, 'Paid on'),
          text(PAY.page, 'Link to pay'),
          text(PAY.waitsFor, 'Waits for'),
          text(PAY.service, 'Account there'),
        ],
        standsFor: { columnId: PAY.record },
        parts: [
          ...typeParts(P, types),
          // Money nobody here asked for: it is of no paper yet.
          {
            partId: `${P}:part.unknown`,
            label: 'Of no paper yet',
            rests: { queryIds: [types[0]!.queryId], fieldIds: [] },
          },
        ],
        speaksOf: 'now',
        companies: 'one',
        // The right to ask for a payment is asked by its engine.
        judged: true,
        narrowedBy: [PAY.record],
        order: [
          { columnId: PAY.paid, direction: 'descending' },
          { columnId: PAY.asked, direction: 'descending' },
        ],
        limits: { rows: LIMIT },
        ready: [
          {
            label: 'Payments online',
            views: [{ label: 'All', columns: shown }],
          },
        ],
      },
    ];
  },
  figures: (revision) =>
    listedTypes(
      revision,
      paidOnlineTypes((name) => designRows(revision, name)),
    ).flatMap(({ entityId, queryId }) => {
      const common = {
        ofTypeId: entityId,
        rests: { queryIds: [queryId], fieldIds: [] },
        known: 'every' as const,
        speaksOf: 'now' as const,
        limits: { rows: LIMIT },
      };
      return [
        {
          ...common,
          figureId: payLinkFigure(entityId),
          label: 'Link to pay',
          about:
            'the address of the page where the customer can pay it online now; whoever has it can pay. Empty where nothing can be paid online',
          value: { kind: 'text' as const },
          beside: [moment(PAY.until, 'Open until')],
        },
        {
          ...common,
          figureId: payCameFigure(entityId),
          label: 'Paid online, waits to be booked',
          about:
            'what came for it online and is not in the books yet, so that nobody asks for it again',
          value: {
            kind: 'money' as const,
            currency: { columnId: PAY.currency },
          },
          beside: [
            text(PAY.currency, 'Currency'),
            text(PAY.why, 'What it says'),
          ],
          note: { columnId: PAY.why },
        },
      ];
    }),
});
