import { z } from 'zod';
import { BroughtButtonSchema } from '../../../canonical-model/src/popup-actions.js';
import { buttonOffers } from '../../../canonical-model/src/step-catalog.js';
import {
  ownCompanyBillsOf,
  type OwnCompanyBill,
  type OwnCompanyBillHost,
} from '../../../canonical-model/src/own-company-bills.js';
import {
  applyOwnCompanyBills,
  ownBillHosts,
} from '../apply/declare-own-company-bills.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** An invoice type and the bill type it can become in another company. */
export interface OwnCompanyBillsOffer extends OwnCompanyBillHost {
  readonly shown: boolean;
}

/** The persisted member. */
export const OwnCompanyBillsPatch = z.strictObject({
  kind: z.literal('declareOwnCompanyBills'),
  invoice: draftId,
  bill: draftId,
  /** Each a listed cell of an invoice line and the cell it goes into. */
  cells: z.array(z.string().min(3).max(420)).max(24),
  show: z.boolean(),
  /** Written when the change is drafted, never by its author: the buttons it
   * brings (BUTTON-ACTS-1). None stored, none written. */
  buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
/** What the form sends and the assistant drafts. */
const OwnCompanyBillsDraft = OwnCompanyBillsPatch.omit({ buttons: true });

type Row = Readonly<Record<string, unknown>>;
export const ownCompanyBillsOffers = (
  definition: Row,
): OwnCompanyBillsOffer[] => {
  const all = ownCompanyBillsOf(definition);
  return (
    ownBillHosts(definition)
      .map((host) => ({
        ...host,
        shown: all.some(
          (one) =>
            one.invoiceEntityId === host.invoiceEntityId &&
            one.billEntityId === host.billEntityId,
        ),
      }))
      // One bill type for each invoice type: the others come back when it goes.
      .filter(
        (o) =>
          o.shown ||
          (!o.unanswered.length &&
            !all.some((one) => one.invoiceEntityId === o.invoiceEntityId)),
      )
      .sort((left, right) =>
        `${left.invoiceLabel} ${left.billLabel}`.localeCompare(
          `${right.invoiceLabel} ${right.billLabel}`,
        ),
      )
  );
};

/** What the approver reads when it comes, and when it goes. */
export function ownCompanyBillsSentences(from: Row, to: Row): string[] {
  const label = (def: Row, id: string) =>
    String(
      ((def.entities ?? []) as readonly Row[]).find((e) => e.entityId === id)
        ?.label ?? id,
    );
  const text = (one: OwnCompanyBill) => JSON.stringify(one);
  const [before, after] = [ownCompanyBillsOf(from), ownCompanyBillsOf(to)];
  return [
    ...after
      .filter((one) => !before.some((b) => text(b) === text(one)))
      .map((one) => {
        const host = ownBillHosts(to).find(
          (h) =>
            h.invoiceEntityId === one.invoiceEntityId &&
            h.billEntityId === one.billEntityId,
        );
        const copies = one.copies.map((c) => {
          const known = host?.copies.find(
            (h) => h.from === c.from && h.to === c.to,
          );
          return `“${known?.fromLabel ?? c.from}” into “${known?.toLabel ?? c.to}”`;
        });
        const [invoice, bill] = [
          label(to, one.invoiceEntityId),
          label(to, one.billEntityId),
        ];
        return `“${invoice}” to one of your own companies can become a draft “${bill}” there. A person first says which customer and which supplier is which company; nothing is guessed from a name. For an issued “${invoice}” to such a customer a person reads the bill, says yes once, and a draft stands in the other company with the same lines, amounts and dates and the number of the invoice as its name.${copies.length ? ` Of each line it copies ${copies.join(', ')}.` : ' Of each line it copies the amount only.'} It is made once for each invoice. It is never issued, posted or paid by itself, and no stock moves. An invoice with tax or in another currency than the books of the two companies makes none. Only a person who may read that invoice whole, and may make and read such a bill in the other company, sees anything of it; no permission is added. With it come two buttons that you can name, move and take off like your own: “Make the bill at the other company” on “${invoice}”, and “This is our own company” on the customers and suppliers. They give nobody a right.`;
      }),
    ...before
      .filter((one) => !after.some((a) => text(a) === text(one)))
      .map(
        (one) =>
          `“${label(from, one.invoiceEntityId)}” no longer becomes a “${label(from, one.billEntityId)}” in your other companies. Bills that were made stay, and so does what was named. The buttons for it do nothing until it is added again; you can take them off.`,
      ),
  ];
}

/** INTERCO-BILL-1 descriptor: one schema for the form and the drafter. */
export const ownCompanyBillsKind = defineChangeKind({
  kind: 'declareOwnCompanyBills',
  upgrade: true,
  takenOff: { holds: ['money'] },
  refusal: {
    code: 'CUSTOMIZE_OWN_COMPANY_BILLS_INVALID',
    repairable: true,
    rules: [
      'declareOwnCompanyBills names one listed pair of an invoice type and a bill type, and cells from the list of that pair. Two cells never go into the same one, and every cell marked required gets one. An invoice type has one bill type at a time. It is refused when the pair or a cell is not listed and when nothing would change.',
    ],
  },
  replayEntity: (patch) => patch.invoice,
  targets: { key: 'ownCompanyBillsOffers', offers: ownCompanyBillsOffers },
  // One on the invoice, one on whom the papers are with.
  brings: (patch, design) =>
    patch.show
      ? [
          { entityId: patch.invoice, acts: [{ action: 'makeBillThere' }] },
          ...[...buttonOffers(design)]
            .filter(([, offers]) =>
              offers.some(({ entry }) => entry.kind === 'nameOwnCompany'),
            )
            .map(([entityId]) => ({
              entityId,
              acts: [{ action: 'nameOwnCompany' as const }],
            })),
        ]
      : null,
  apply: applyOwnCompanyBills,
  drafter: {
    input: OwnCompanyBillsDraft,
    guidance:
      'Use declareOwnCompanyBills for bills between own companies. An owner has several companies that invoice each other and does not want to type the bill again. invoice and bill are a listed pair. cells holds, for each cell of a line to copy, the listed "from" and "to" with one space between them; leave out what the owner did not ask for, except what is required. show true adds it, show false takes it off (cells empty). It makes drafts only, after a person’s yes. It does not post, pay, move stock, work out tax or say which customer is which company: a person says that. It writes one button on the invoice and one on the customers and suppliers, which the owner can change like any other button. It adds no page or list. Publishing adds no permissions.',
    examples: [
      {
        kind: 'declareOwnCompanyBills',
        invoice: 'northstar.app:entity.custom_example_invoice',
        bill: 'northstar.app:entity.custom_example_bill',
        cells: [
          'northstar.app:field.custom_example_invoice_lines_item northstar.app:field.custom_example_bill_lines_item',
        ],
        show: true,
      },
    ],
  },
  builder: {
    // The Customize page asks for the heading without a name.
    reviewLabel: (label) =>
      label
        ? `Bills between your own companies: ${label}`
        : 'Bills between your own companies',
    fields: [
      {
        name: 'cells',
        label: 'Copy from each line of the invoice',
        control: 'checkboxes',
        options: (offer) =>
          (offer as OwnCompanyBillsOffer).shown
            ? []
            : (offer as OwnCompanyBillsOffer).copies.map((c) => ({
                value: `${c.from} ${c.to}`,
                label: `“${c.fromLabel}” into “${c.toLabel}”${c.required ? ' (the bill needs it)' : ''}`,
              })),
      },
    ],
    offerInput: (offer) => ({
      invoice: (offer as OwnCompanyBillsOffer).invoiceEntityId,
      bill: (offer as OwnCompanyBillsOffer).billEntityId,
      show: !(offer as OwnCompanyBillsOffer).shown,
    }),
    offerLabel: (offer) => {
      const { invoiceLabel, billLabel, shown } = offer as OwnCompanyBillsOffer;
      return `${invoiceLabel} become ${billLabel} in your other companies (${shown ? 'take it off' : 'add it'})`;
    },
    listed: true,
  },
});
