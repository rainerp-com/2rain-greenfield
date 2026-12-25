/**
 * SALES-TAX-T4A: the ready form that lets a company's own tax rules name the
 * code of each invoice line, by its kind and its place. It drafts the same
 * `declareDocumentTax` as the assistant. No kind, place or code is written
 * here: a kind is the word a person types, and the rules are entered on the
 * Sales tax page.
 */
import { isTaxKind } from '../../canonical-model/src/document-tax.js';
import { documentTaxLineMakers } from './apply/document-tax.js';
import { isTenantId } from './apply/shared.js';
import type { SalesTaxLineMaker } from './document-tax-draft.js';
import type { CustomizationPatch } from './patch.js';

type Json = Record<string, unknown>;
interface Named {
  readonly id: string;
  readonly label: string;
}

export interface TaxRulesTarget {
  readonly invoice: string;
  readonly label: string;
  /** The rules are on already: only kinds of line are still asked. */
  readonly on?: true;
  /** Record types that are billed on it, each with its own text fields. */
  readonly places: readonly {
    readonly entity: string;
    readonly label: string;
    readonly fields: readonly Named[];
  }[];
  /** Charges and buttons whose lines name no kind yet; `code` is what they
   * always carry today. */
  readonly makers: readonly (SalesTaxLineMaker & { readonly code?: string })[];
  /** What drafts lines but cannot name a kind: a person types it. */
  readonly byHand: readonly string[];
}
export interface TaxRulesChoice {
  readonly invoice: string;
  /** The field of each record type that says its place. */
  readonly places?: Readonly<Record<string, string>> | undefined;
  /** The kind typed for a charge or button; a blank one is left out. */
  readonly kinds?: Readonly<Record<string, string>> | undefined;
}

export function taxRulesTargets(
  definition: unknown,
): readonly TaxRulesTarget[] {
  const def = definition as Json;
  const rows = (key: string) => (def[key] ?? []) as Json[];
  const live = new Map(
    rows('entities')
      .filter((e) => e.lifecycle !== 'retired')
      .map((e) => [String(e.entityId), String(e.label)]),
  );
  return rows('documentTaxes')
    .flatMap((tax): TaxRulesTarget[] => {
      const invoice = String(tax.entityId);
      const item = rows('openItems').find((one) => one.entityId === invoice);
      const label = live.get(invoice);
      if (
        !label ||
        !isTenantId(invoice) ||
        item?.direction !== 'receivable' ||
        item.side !== 'debit' ||
        tax.lineTaxCodeFieldId === undefined
      )
        return [];
      const on = tax.rules !== undefined;
      const makers = documentTaxLineMakers(def, invoice);
      const billed = new Set(makers.flatMap((one) => one.billed ?? []));
      return [
        {
          invoice,
          label,
          ...(on && { on: true as const }),
          places: on
            ? []
            : [...billed].flatMap((entity) => {
                const fields = rows('fields')
                  .filter(
                    (f) =>
                      f.lifecycle === 'active' &&
                      (f.entity as Json).targetId === entity &&
                      (f.fieldType as Json).kind === 'textFieldType' &&
                      !('defaultValue' in f && f.defaultValue !== undefined),
                  )
                  .map((f) => ({
                    id: String(f.fieldId),
                    label: String(f.label),
                  }));
                const name = live.get(entity);
                return name && fields.length
                  ? [{ entity, label: name, fields }]
                  : [];
              }),
          makers: makers
            .filter((one) => one.kinds && one.kind === undefined)
            .map(({ maker, label, code }) => ({
              maker,
              label,
              ...(code !== undefined && { code }),
            })),
          byHand: makers.filter((one) => !one.kinds).map((one) => one.label),
        },
      ];
    })
    .filter((target) => !target.on || target.makers.length)
    .sort((left, right) => left.label.localeCompare(right.label));
}

export function draftTaxRules(
  targets: readonly TaxRulesTarget[],
  choice: TaxRulesChoice,
): CustomizationPatch {
  const target = targets.find((t) => t.invoice === choice.invoice);
  if (!target)
    throw new Error(
      'Choose an invoice you built that has sales tax and no tax rules yet, or one whose charges name no kind of line.',
    );
  const places = Object.entries(choice.places ?? {}).flatMap(
    ([entity, field]) => {
      if (!field) return [];
      const type = target.places.find((one) => one.entity === entity);
      if (!type?.fields.some((one) => one.id === field))
        throw new Error(
          type
            ? `Choose a text field of ${type.label} that says its place.`
            : `Choose a record type that is billed on ${target.label}.`,
        );
      return [{ entity, field }];
    },
  );
  const lineCodes = Object.entries(choice.kinds ?? {}).flatMap(
    ([maker, typed]) => {
      const kind = typed.trim();
      if (!kind) return [];
      const found = target.makers.find((one) => one.maker === maker);
      if (!found)
        throw new Error(`Choose a charge or button of ${target.label}.`);
      if (!isTaxKind(kind))
        throw new Error(
          `The kind of line for ${found.label} is too long: 120 letters at most.`,
        );
      return [{ maker, kind }];
    },
  );
  if (target.on && !lineCodes.length)
    throw new Error('Type the kind of line for one of its charges or buttons.');
  return {
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: target.invoice,
    ...(!target.on && { rules: { places } }),
    ...(lineCodes.length && { lineCodes }),
  };
}

/** What the person reads before the change is sent for approval. */
export function taxRulesSentences(
  target: TaxRulesTarget,
  choice: TaxRulesChoice,
): readonly string[] {
  const kindOf = (maker: string) => choice.kinds?.[maker]?.trim() ?? '';
  const named = target.makers.flatMap(({ maker, label, code }) =>
    kindOf(maker)
      ? [
          `${label} drafts its lines as “${kindOf(maker)}”; the tax rules name the code${code === undefined ? '' : `, no longer always ${code}`}.`,
        ]
      : [],
  );
  const waiting = [
    ...target.makers.filter((one) => !kindOf(one.maker)).map((m) => m.label),
    ...target.byHand,
  ];
  const wait = waiting.length
    ? [
        `${waiting.join(', ')}: a person types the kind of line on the draft before the invoice can be issued.`,
      ]
    : [];
  if (target.on) return [...named, ...wait];
  const places = target.places.flatMap(({ entity, label, fields }) => {
    const field = fields.find((one) => one.id === choice.places?.[entity]);
    return field ? [`“${field.label}” of ${label}`] : [];
  });
  return [
    `From now on your tax rules name the tax code of each line of “${target.label}”, by its kind and its place. You enter the rules on the Sales tax page; there are none until you do.`,
    `The place of a line is ${[...places, `“Place” on the invoice`].join(', else ')}.`,
    'A line without a rule stops the invoice when it is issued, by the name of the line. Nothing is guessed. A person may choose another code only with a reason.',
    'The rule, or the reason, is kept with the issued invoice. Whoever may read the invoice reads it, with the place.',
    'What is issued already does not change. A draft that is open now is asked the rules too.',
    ...named,
    ...wait,
  ];
}
