/**
 * SALES-TAX-T3A: the ready form for sales tax on an invoice the owner built and
 * on its credits, in one change. The form and the assistant reach the same
 * `declareDocumentTax` members; nothing here knows a rate, a place, or what is
 * taxed: every tax code is one a person typed.
 */
import { TAX_CODE_PATTERN } from '../../canonical-model/src/document-tax.js';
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
}

/** Every invoice type the owner built that can take sales tax by this form. */
export function salesTaxTargets(
  definition: unknown,
): readonly SalesTaxTarget[] {
  const def = definition as Json;
  const rows = (key: string) => (def[key] ?? []) as Json[];
  const items = rows('openItems');
  const taxed = new Set(rows('documentTaxes').map((tax) => tax.entityId));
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
    item.direction === 'receivable' &&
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
      const credits = items.filter(
        (one) =>
          !on &&
          one.side === 'credit' &&
          takes(one) &&
          !taxed.has(one.entityId),
      );
      const lineCredits = credits.filter(
        (one) =>
          to((one.credits as Json | undefined)?.invoiceRelationId) ===
          item.entityId,
      );
      return {
        invoice: String(item.entityId),
        label: live.get(String(item.entityId))!,
        ...(on && { on: true as const }),
        lineCredits: lineCredits.map(named),
        otherCredits: credits
          .filter(
            (one) =>
              one.credits === undefined &&
              to(one.counterpartyRelationId) ===
                to(item.counterpartyRelationId),
          )
          .map(named),
        makers: documentTaxLineMakers(def, String(item.entityId))
          .filter((one) => one.code === undefined)
          .map(({ maker, label }) => ({ maker, label })),
      };
    })
    .filter((target) => !target.on || target.makers.length)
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
  const { entityId, credits } = item as Json;
  const link = ((def.relations ?? []) as Json[]).find(
    (r) => r.relationId === (credits as Json | undefined)?.invoiceRelationId,
  );
  const makers = documentTaxLineMakers(def, String(entityId))
    .filter((one) => one.code === undefined)
    .map(({ maker, label }) => ({ maker, label }));
  return {
    ...(link && {
      takesLinesOf: String((link.targetEntity as Json).targetId),
    }),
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
      'Choose an invoice you built that has no sales tax yet, or one whose charges have no tax code.',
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
  if (target.on && !codes.length)
    throw new Error('Type a tax code for one of its charges or buttons.');
  const on = (entity: string, more: object = {}) => ({
    kind: 'declareDocumentTax' as const,
    schemaVersion: 'v6' as const,
    entity,
    ...more,
  });
  const patches = [
    on(target.invoice, codes.length ? { lineCodes: codes } : {}),
    ...target.lineCredits.map(({ entity }) => on(entity)),
    ...others.map((entity) => on(entity, { taxPoint: true })),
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
  if (target.on)
    return [
      ...named,
      'What is issued already does not change. A draft takes the code when its button is pressed again.',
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
