/**
 * SALES-TAX-T3A: the ready form for sales tax on an invoice the owner built and
 * on its credits, in one change. The form and the assistant reach the same
 * `declareDocumentTax` members; nothing here knows a rate, a place, or what is
 * taxed: every tax code is one a person typed.
 */
import {
  PRINTED_TAX_LIMIT_MAXIMUM,
  TAX_CODE_PATTERN,
} from '../../canonical-model/src/document-tax.js';
import { writesOffIn } from '../../canonical-model/src/write-off.js';
import { documentTaxLineMakers } from './apply/document-tax.js';
import { isTenantId } from './apply/shared.js';
import type { CustomizationPatch } from './patch.js';

type Json = Record<string, unknown>;

export interface SalesTaxLineMaker {
  readonly maker: string;
  readonly label: string;
}
export interface SalesTaxTarget {
  readonly invoice: string;
  readonly label: string;
  /** Tax is on already: only the codes of its charges and buttons are asked. */
  readonly on?: true;
  /** SALES-TAX-T7A: a supplier's bill, whose tax may be typed as printed. */
  readonly supplier?: true;
  /** How far a printed tax may differ now, in cents. */
  readonly printedLimit?: number;
  /** Typed supplier credits with tax: their limit moves with the bill's. */
  readonly printedCredits?: readonly string[];
  /** Credits that take back its lines: always turned on with it. */
  readonly lineCredits: readonly {
    readonly entity: string;
    readonly label: string;
  }[];
  /** Credits of the same customers that name no line: the person's choice. */
  readonly otherCredits: readonly {
    readonly entity: string;
    readonly label: string;
  }[];
  /** Charges and buttons that draft its lines and name no tax code yet. */
  readonly makers: readonly SalesTaxLineMaker[];
}
export interface SalesTaxChoice {
  readonly invoice: string;
  readonly otherCredits?: readonly string[] | undefined;
  /** The code typed for a charge or button; a blank one is left out. */
  readonly codes?: Readonly<Record<string, string>> | undefined;
  /** How far a printed tax may differ, in cents, as typed; blank: none. */
  readonly printedLimit?: string | undefined;
}

/** Every invoice and supplier bill the owner built that can take sales tax. */
export function salesTaxTargets(
  definition: unknown,
): readonly SalesTaxTarget[] {
  const def = definition as Json;
  const rows = (key: string) => (def[key] ?? []) as Json[];
  const items = rows('openItems');
  const taxed = new Map(
    rows('documentTaxes').map((tax) => [tax.entityId, tax]),
  );
  // SALES-TAX-T4A: a type with tax rules has its own form, for kinds of line.
  const ruled = new Set(
    rows('documentTaxes')
      .filter((tax) => tax.rules)
      .map((tax) => tax.entityId),
  );
  const live = new Map(
    rows('entities')
      .filter((e) => e.lifecycle !== 'retired')
      .map((e) => [String(e.entityId), String(e.label)]),
  );
  const relation = (id: unknown) =>
    rows('relations').find((r) => r.relationId === id);
  const to = (id: unknown) =>
    (relation(id)?.targetEntity as Json | undefined)?.targetId;
  const takes = (item: Json) =>
    item.lines !== undefined &&
    item.documentDateFieldId !== undefined &&
    (item.direction === 'receivable' || item.direction === 'payable') &&
    isTenantId(String(item.entityId)) &&
    live.has(String(item.entityId));
  const named = (item: Json) => ({
    entity: String(item.entityId),
    label: live.get(String(item.entityId))!,
  });
  return items
    .filter(
      (item) =>
        item.side === 'debit' && takes(item) && !ruled.has(item.entityId),
    )
    .map((item) => {
      const on = taxed.has(item.entityId);
      const compared = rows('openItemPostings').some(
        (rule) =>
          rule.openItemEntityId === item.entityId && rule.receiptComparison,
      );
      const credits = items.filter(
        (one) =>
          !on &&
          one.side === 'credit' &&
          one.direction === item.direction &&
          takes(one) &&
          !taxed.has(one.entityId),
      );
      const sameParty = (one: Json) =>
        to(one.counterpartyRelationId) === to(item.counterpartyRelationId);
      const lineCredits = credits.filter(
        (one) =>
          to((one.credits as Json | undefined)?.invoiceRelationId) ===
            item.entityId ||
          // SALES-TAX-T7A: the credit for goods this bill billed.
          (one.returned !== undefined && compared && sameParty(one)),
      );
      return {
        invoice: String(item.entityId),
        label: live.get(String(item.entityId))!,
        ...(on && { on: true as const }),
        ...(item.direction === 'payable' && { supplier: true as const }),
        ...(typeof taxed.get(item.entityId)?.printedTaxLimitMinor ===
          'number' && {
          printedLimit: taxed.get(item.entityId)!
            .printedTaxLimitMinor as number,
        }),
        ...(on &&
          item.direction === 'payable' && {
            printedCredits: items
              .filter(
                (one) =>
                  one.side === 'credit' &&
                  one.direction === 'payable' &&
                  sameParty(one) &&
                  taxed.get(one.entityId)?.lineTaxCodeFieldId !== undefined,
              )
              .map((one) => String(one.entityId)),
          }),
        lineCredits: lineCredits.map(named),
        otherCredits: credits
          .filter(
            (one) =>
              one.credits === undefined &&
              one.returned === undefined &&
              // BOOKS-GAPS-1: what writes off never carries tax.
              !writesOffIn(def, String(one.entityId)) &&
              sameParty(one),
          )
          .map(named),
        makers: documentTaxLineMakers(def, String(item.entityId))
          .filter((one) => one.code === undefined)
          .map(({ maker, label }) => ({ maker, label })),
      };
    })
    .filter((target) => !target.on || target.supplier || target.makers.length)
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** What the assistant's list of taxable types says beside a type: the invoice
 * a credit goes with, and what drafts lines of it by itself. */
export function documentTaxTies(
  definition: unknown,
  item: object,
): {
  readonly takesLinesOf?: string;
  readonly makers?: readonly SalesTaxLineMaker[];
} {
  const def = definition as Json;
  const { entityId, credits, returned, counterpartyRelationId } = item as Json;
  const relation = (id: unknown) =>
    ((def.relations ?? []) as Json[]).find((r) => r.relationId === id);
  const link = relation((credits as Json | undefined)?.invoiceRelationId);
  const party = (id: unknown) =>
    (relation(id)?.targetEntity as Json | undefined)?.targetId;
  // SALES-TAX-T7A: a credit for goods sent back goes with the bill of them.
  const billed =
    returned === undefined
      ? undefined
      : ((def.openItems ?? []) as Json[]).find(
          (one) =>
            one.side === 'debit' &&
            party(one.counterpartyRelationId) ===
              party(counterpartyRelationId) &&
            ((def.openItemPostings ?? []) as Json[]).some(
              (rule) =>
                rule.openItemEntityId === one.entityId &&
                rule.receiptComparison,
            ),
        );
  const makers = documentTaxLineMakers(def, String(entityId))
    .filter((one) => one.code === undefined)
    .map(({ maker, label }) => ({ maker, label }));
  return {
    ...(link && {
      takesLinesOf: String((link.targetEntity as Json).targetId),
    }),
    ...(billed && { takesLinesOf: String(billed.entityId) }),
    ...(makers.length && { makers }),
  };
}

/** The one change: the invoice, every credit of its lines, and the chosen others. */
export function draftSalesTax(
  targets: readonly SalesTaxTarget[],
  choice: SalesTaxChoice,
): CustomizationPatch {
  const target = targets.find((t) => t.invoice === choice.invoice);
  if (!target)
    throw new Error(
      'Choose an invoice or a supplier bill you built that has no sales tax yet, or one whose charges have no tax code.',
    );
  const others = [...new Set(choice.otherCredits ?? [])];
  if (others.some((id) => !target.otherCredits.some((c) => c.entity === id)))
    throw new Error(`Choose credit notes of ${target.label}.`);
  const codes = Object.entries(choice.codes ?? {}).flatMap(([maker, typed]) => {
    const code = typed.trim();
    if (!code) return [];
    const found = target.makers.find((one) => one.maker === maker);
    if (!found)
      throw new Error(`Choose a charge or button of ${target.label}.`);
    if (!TAX_CODE_PATTERN.test(code))
      throw new Error(
        `“${code}” is not a tax code: use capital letters, digits, - and _, as on the list of tax codes. It was typed for ${found.label}.`,
      );
    return [{ maker, code }];
  });
  const typed = choice.printedLimit?.trim() ?? '';
  if (target.on && !codes.length && !typed)
    throw new Error(
      target.supplier
        ? 'Type how many cents a printed tax may differ, or a tax code for one of its buttons.'
        : 'Type a tax code for one of its charges or buttons.',
    );
  if (typed && !target.supplier)
    throw new Error('Only a supplier bill takes the tax as printed.');
  if (
    typed &&
    (!/^\d{1,4}$/u.test(typed) || Number(typed) > PRINTED_TAX_LIMIT_MAXIMUM)
  )
    throw new Error(
      `Type how many cents a printed tax may differ as a whole number, 0 to ${String(PRINTED_TAX_LIMIT_MAXIMUM)}, or leave it blank.`,
    );
  const on = (entity: string, more: object = {}) => ({
    kind: 'declareDocumentTax' as const,
    schemaVersion: 'v6' as const,
    entity,
    ...more,
  });
  const printed = typed ? { printedTax: { limitCents: Number(typed) } } : {};
  if (typed && target.printedLimit === Number(typed))
    throw new Error(
      `A printed tax may differ by ${typed} cents already. Type another number.`,
    );
  const patches = [
    on(target.invoice, {
      ...(codes.length ? { lineCodes: codes } : {}),
      ...printed,
    }),
    ...target.lineCredits.map(({ entity }) => on(entity)),
    ...others.map((entity) => on(entity, { taxPoint: true, ...printed })),
    // A typed credit of a cost bill takes the printed cent back the same way.
    ...(typed ? (target.printedCredits ?? []) : []).map((entity) =>
      on(entity, printed),
    ),
  ];
  return patches.length === 1
    ? patches[0]!
    : ({ kind: 'changeSet', patches } as CustomizationPatch);
}

/** What the person reads before the change is sent for approval. */
export function salesTaxSentences(
  target: SalesTaxTarget,
  choice: SalesTaxChoice,
): readonly string[] {
  const names = (list: readonly { readonly label: string }[]) =>
    list.map((one) => `“${one.label}”`).join(', ');
  const others = target.otherCredits.filter((c) =>
    choice.otherCredits?.includes(c.entity),
  );
  const left = target.otherCredits.filter((c) => !others.includes(c));
  const blank = target.makers.filter((m) => !choice.codes?.[m.maker]?.trim());
  const named = target.makers.flatMap((m) => {
    const code = choice.codes?.[m.maker]?.trim();
    return code ? [`${m.label} drafts its lines with tax code ${code}.`] : [];
  });
  const limit = choice.printedLimit?.trim();
  if (target.on)
    return [
      ...named,
      ...(limit
        ? [
            `From now on a tax typed as “${target.label}” prints it may differ from our own figure by at most ${limit} cents${target.printedLimit === undefined ? '; until now it could not be typed' : `; until now ${String(target.printedLimit)}`}.`,
          ]
        : []),
      'What is issued already does not change. A draft takes the code when its button is pressed again.',
    ];
  if (target.supplier)
    return [
      `Every line of “${target.label}” gets a place for a tax code. When a bill is issued, the tax of each line is worked out from the list of tax codes, and a bill with a line that has no code is stopped, by the name of the line.`,
      'What your company claims back of each tax is what somebody entered with its rate on the Sales tax page, and nothing without a tax number for its place. The rest is part of the cost of the line.',
      'Tax on goods that were received and billed: only a tax claimed back in full can be on such a bill. Any other is refused until your accountant says what it does to the cost of the goods.',
      limit
        ? `A person may type each tax as the bill prints it, by its name. That figure is then what you owe and claim, when it differs from ours by at most ${limit} cents.`
        : 'The tax is always our own figure; what the bill prints cannot be typed until you say here how far it may differ.',
      ...(limit && others.length
        ? [
            'A credit you type by hand takes the tax as its paper prints it too, so that a printed cent goes back.',
          ]
        : []),
      'What is issued or voided already stays exactly as it is. Drafts that are open now ask for a code on each line before they can be issued.',
      ...(target.lineCredits.length
        ? [
            `${names(target.lineCredits)} ${target.lineCredits.length === 1 ? 'takes' : 'take'} back goods of these bills, so ${target.lineCredits.length === 1 ? 'it is' : 'they are'} turned on in the same change: a credit gives back the tax the bill was issued with, never more.`,
          ]
        : []),
      ...(others.length
        ? [
            `${names(others)} ${others.length === 1 ? 'names' : 'name'} no goods of a bill, so a person types the tax code of each line and the day of the original bill.`,
          ]
        : []),
      ...(left.length
        ? [`${names(left)} stays without sales tax: it gives back no tax.`]
        : []),
      ...named,
      ...(blank.length
        ? [
            `${blank.map((m) => m.label).join(', ')} ${blank.length === 1 ? 'names' : 'name'} no tax code: ${blank.length === 1 ? 'its' : 'their'} lines wait for a person to type one before the bill can be issued.`,
          ]
        : []),
    ];
  return [
    `Every line of “${target.label}” gets a place for a tax code. When an invoice is issued, the tax of each line is worked out from the list of tax codes, and an invoice with a line that has no code is stopped, by the name of the line.`,
    `What is issued or voided already stays exactly as it is. Drafts that are open now ask for a code on each line before they can be issued.`,
    ...(target.lineCredits.length
      ? [
          `${names(target.lineCredits)} ${target.lineCredits.length === 1 ? 'takes' : 'take'} back lines of this invoice, so ${target.lineCredits.length === 1 ? 'it is' : 'they are'} turned on in the same change: a credit gives back the tax the invoice was issued with, never more.`,
        ]
      : []),
    ...(others.length
      ? [
          `${names(others)} ${others.length === 1 ? 'names' : 'name'} no line of an invoice, so a person types the tax code of each line and the day of the original invoice.`,
        ]
      : []),
    ...(left.length
      ? [`${names(left)} stays without sales tax: it gives back no tax.`]
      : []),
    ...named,
    ...(blank.length
      ? [
          `${blank.map((m) => m.label).join(', ')} ${blank.length === 1 ? 'names' : 'name'} no tax code: ${blank.length === 1 ? 'its' : 'their'} lines wait for a person to type one before the invoice can be issued.`,
        ]
      : []),
  ];
}
