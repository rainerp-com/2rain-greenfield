import {
  docgenLineNumberFieldId,
  pricedOperandIds,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';

import type { LineWords } from './document-generation.js';
import { relationLabels } from './relation-labels.js';

/**
 * INVOICE-WORDS-1: "Words on the invoice line", the one choice the Customize
 * forms and the AI drafter share for every button that drafts invoice lines.
 * It offers the invoice line's free text fields, the billed row's own text
 * fields and the name (with the code) of each record the row links to, all
 * text a page may show, and suggests what fits. What was suggested is said in
 * words before anything is drafted, and the owner may choose none.
 */
type Def = VersionedNormalizedApplicationPackage;
type Field = Def['fields'][number];

export interface WordsChoice {
  readonly id: string;
  readonly label: string;
}
export interface LineWordsOffer {
  /** Text fields of the invoice line the words can be written in. */
  readonly into: readonly WordsChoice[];
  /** Text fields of the billed row itself. */
  readonly own: readonly WordsChoice[];
  /** Records the billed row links to, by name (and code). */
  readonly links: readonly {
    readonly relation: string;
    readonly label: string;
    readonly name: string;
    readonly code?: string;
  }[];
  readonly suggested: LineWords;
}

const sameName = (a: string, b: string) => {
  const key = (label: string) =>
    label.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return key(a) === key(b);
};

const named = (f: Field): WordsChoice => ({ id: f.fieldId, label: f.label });
const unique = (f: Field) =>
  (f as { businessKey?: string }).businessKey !== undefined &&
  (f as { businessKey?: string }).businessKey !== 'none';

export function lineWordsOffer(
  def: Def,
  billed: {
    readonly entityId: string;
    /** A whole record: its first text is its name, on every page. */
    readonly titled: boolean;
  },
  document: {
    readonly lineEntityId: string;
    /** Fields the button fills already: amount, role, tax code, copies. */
    readonly taken: readonly (string | undefined)[];
  },
): LineWordsOffer | undefined {
  if (def.languageVersion !== 'v6') return undefined;
  const v6 = def as Def & {
    logicalFields?: readonly { fieldId: string; logicalType: string }[];
    derivedDecimals?: readonly { fieldId: string }[];
  };
  const active = (x: { readonly lifecycle?: string }) =>
    x.lifecycle !== 'retired';
  // A currency code or a time zone is stored as text, but says nothing.
  const coded = new Set(
    (v6.logicalFields ?? [])
      .filter((x) => x.logicalType !== 'longText')
      .map((x) => x.fieldId),
  );
  const states = new Set<string>(
    def.stateMachines.map((m) => m.stateField.fieldId),
  );
  const texts = (entityId: string) =>
    def.fields.filter(
      (f) =>
        f.entity.targetId === entityId &&
        active(f) &&
        f.fieldType.kind === 'textFieldType' &&
        (f.classification === 'public' || f.classification === 'internal') &&
        !coded.has(f.fieldId) &&
        !states.has(f.fieldId),
    );
  const taken = new Set<string | undefined>([
    ...document.taken,
    docgenLineNumberFieldId(document.lineEntityId),
    ...pricedOperandIds(def, document.lineEntityId),
  ]);
  const into = texts(document.lineEntityId).filter(
    (f) =>
      !taken.has(f.fieldId) &&
      (f as { numbering?: unknown }).numbering === undefined,
  );
  const own = texts(billed.entityId);
  const labels = relationLabels(def);
  const references = def.relations.filter(
    (r) =>
      r.sourceEntity.targetId === billed.entityId &&
      r.ownership === 'reference' &&
      active(r),
  );
  const links = references.flatMap((r) => {
    const found = texts(r.targetEntity.targetId);
    const code = found.find(unique);
    const name =
      found.find((f) => f !== code && f.presence === 'required') ??
      found.find((f) => f !== code) ??
      code;
    if (!name) return [];
    return [
      {
        relation: r.relationId as string,
        label: labels(r.relationId),
        required: r.required === true,
        name: name.fieldId as string,
        ...(code && code !== name && { code: code.fieldId as string }),
      },
    ];
  });
  if (!into.length || (!own.length && !links.length)) return undefined;
  const pair = into.flatMap((to) =>
    own
      .filter((f) => sameName(f.label, to.label))
      .map((from) => ({ from, to })),
  )[0];
  const link = links.find((l) => l.required) ?? links[0];
  // Another text of a line that also names a record may be a note nobody
  // meant for the customer, so it is only offered, never suggested.
  const text = pair?.from ?? (billed.titled || !link ? own[0] : undefined);
  return {
    into: into.map(named),
    own: own.map(named),
    links: links.map(({ relation, label, name, code }) => ({
      relation,
      label,
      name,
      ...(code && { code }),
    })),
    suggested: {
      into: (pair?.to ?? into[0]!).fieldId,
      ...(text && { own: text.fieldId }),
      ...(link &&
        !(billed.titled && text) && {
          link: {
            relation: link.relation,
            name: link.name,
            ...(link.code && { code: link.code }),
          },
        }),
    },
  };
}

/** The choice as drafted: absent takes the suggestion, null writes no words. */
export function chosenWords(
  offer: LineWordsOffer | undefined,
  choice: LineWords | null | undefined,
): LineWords | undefined {
  if (choice === null) return undefined;
  if (choice === undefined) return offer?.suggested;
  const listed = (of: readonly WordsChoice[] | undefined, id: string) =>
    (of ?? []).some((c) => c.id === id);
  const link = choice.link;
  if (
    !listed(offer?.into, choice.into) ||
    (choice.own === undefined && !link) ||
    (choice.own !== undefined && !listed(offer?.own, choice.own)) ||
    (link &&
      !offer?.links.some(
        (l) =>
          l.relation === link.relation &&
          l.name === link.name &&
          (link.code === undefined || l.code === link.code),
      ))
  )
    throw new Error(
      'Choose the words on the invoice line from the listed fields, or none.',
    );
  return choice;
}

/** What each drafted line will say, for the person who builds the button. */
export function lineWordsSentence(
  offer: LineWordsOffer | undefined,
  words: LineWords | undefined,
): string {
  if (!words) return 'The lines do not say what is billed; only the amounts.';
  const label = (of: readonly WordsChoice[] | undefined, id: string) =>
    of?.find((c) => c.id === id)?.label ?? id;
  const link = offer?.links.find((l) => l.relation === words.link?.relation);
  const from = [
    ...(words.own ? [`its own ${label(offer?.own, words.own)}`] : []),
    ...(link
      ? [
          `${words.own ? 'when that is blank, ' : ''}the name${words.link?.code ? ' and code' : ''} of its ${link.label}`,
        ]
      : []),
  ].join(', or, ');
  return `Each line says what is billed in ${label(offer?.into, words.into)}: ${from}.`;
}

/** The form's answer: the suggestion, none, or fields chosen one by one. */
export const WORDS_SUGGESTED = 'suggested';
export const WORDS_NONE = 'none';
