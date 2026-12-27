import { taxLineFieldIds } from '../../canonical-model/src/document-tax.js';
import { isDeepStrictEqual } from 'node:util';

import {
  bindOpenItems,
  docgenLineNumberFieldId,
  draftNameField,
  draftNameSentence,
  documentGenerationsOf,
  isOpenItemIssue,
  normalizeApplicationPackage,
  pricedOperandIds,
  VersionedNormalizedApplicationPackageSchema,
  type DocumentGenerationLineWords,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';

import {
  DeclareDocumentGenerationSchema,
  type DeclareDocumentGeneration,
  type LineWords,
} from './document-generation.js';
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
  /** What a new draft is called, for a button that makes one. */
  readonly drafts?: string;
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
    /** A whole record: it has a name of its own, so no link is suggested. */
    readonly titled: boolean;
  },
  document: {
    readonly lineEntityId: string;
    /** Fields the button fills already: amount, role, tax code, copies. */
    readonly taken: readonly (string | undefined)[];
    /** The document a press makes; absent when it adds to one (Collect). */
    readonly makes?: string;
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
  // Two texts named alike belong together, when one of them is the first text
  // of its line: two serial numbers named alike say nothing of what is billed.
  const pair = into.flatMap((to) =>
    own
      .filter(
        (f) => sameName(f.label, to.label) && (to === into[0] || f === own[0]),
      )
      .map((from) => ({ from, to })),
  )[0];
  const link = links.find((l) => l.required) ?? links[0];
  // The line's own words: the text named alike, else its first text, which is
  // what every page already calls the line by.
  const text = pair?.from ?? own[0];
  return {
    into: into.map(named),
    own: own.map(named),
    links: links.map(({ relation, label, name, code }) => ({
      relation,
      label,
      name,
      ...(code && { code }),
    })),
    ...(document.makes !== undefined && {
      drafts: draftNameSentence(
        draftNameField(def, document.makes),
        def.entities.find((e) => e.entityId === document.makes)?.label ?? '',
      ),
    }),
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
  return `Each line says what is billed in ${label(offer?.into, words.into)}: ${from}.${offer?.drafts ? ` ${offer.drafts}` : ''}`;
}

/** A live button whose words the owner can add, change or take off. */
export interface WordedButton {
  readonly button: string;
  readonly billed: string;
  readonly source: string;
  readonly label: string;
  readonly description: string;
  /** What its lines say now; null when they say nothing. */
  readonly now: LineWords | null;
  readonly offer: LineWordsOffer;
}

export function wordedButtons(source: unknown): WordedButton[] {
  const parsed = VersionedNormalizedApplicationPackageSchema.safeParse(source);
  const def = (
    parsed.success ? parsed.data : normalizeApplicationPackage(source)
  ) as Def;
  if (def.languageVersion !== 'v6') return [];
  const bound = bindOpenItems(def);
  if (bound.status !== 'bound') return [];
  const label = (entityId: string) =>
    def.entities.find((e) => e.entityId === entityId)?.label ?? entityId;
  return documentGenerationsOf(def).flatMap((generation) => {
    const { target } = generation;
    const document =
      target.kind === 'bill'
        ? target.documentEntityId
        : target.kind === 'collect'
          ? generation.sourceEntityId
          : undefined;
    const issue = [...bound.binding.operations.values()].find(
      (b) => isOpenItemIssue(b) && b.item.entityId === document,
    );
    if (!isOpenItemIssue(issue) || !issue.item.lines) return [];
    const { item, tax } = issue;
    const offer = (
      billed: { entityId: string; titled: boolean },
      copy: readonly { readonly to: string }[] = [],
    ) =>
      lineWordsOffer(def, billed, {
        lineEntityId: item.lines!.entityId,
        taken: [
          item.lines!.amountFieldId,
          item.posting?.counterRole.lineRoleFieldId,
          item.posting?.counterRole.lineAccountFieldId,
          ...taxLineFieldIds(tax),
          ...copy.map((m) => m.to),
        ],
        ...(target.kind === 'bill' && { makes: target.documentEntityId }),
      });
    const row = (
      billed: string,
      what: string,
      words: DocumentGenerationLineWords | undefined,
      offered: LineWordsOffer | undefined,
    ): WordedButton[] =>
      offered
        ? [
            {
              button: generation.operationId,
              billed,
              source: generation.sourceEntityId,
              label: generation.label,
              description: `${label(generation.sourceEntityId)} · ${generation.label} · ${what}`,
              now: words
                ? {
                    into: words.toFieldId,
                    ...(words.ownFieldId && { own: words.ownFieldId }),
                    ...(words.link && {
                      link: {
                        relation: words.link.relationId,
                        name: words.link.nameFieldId,
                        ...(words.link.codeFieldId && {
                          code: words.link.codeFieldId,
                        }),
                      },
                    }),
                  }
                : null,
              offer: offered,
            },
          ]
        : [];
    if (target.kind === 'collect')
      return target.sources.flatMap((src) =>
        row(
          src.entityId,
          `each ${label(src.entityId)}`,
          src.words,
          offer({ entityId: src.entityId, titled: true }, src.copy),
        ),
      );
    if (target.kind !== 'bill' || target.lines.kind !== 'relation') return [];
    const { relationId, words, copy } = target.lines;
    const table = def.relations.find((r) => r.relationId === relationId)
      ?.sourceEntity.targetId;
    return table
      ? row(
          relationId,
          `its ${label(table)}`,
          words,
          offer({ entityId: table, titled: false }, copy),
        )
      : [];
  });
}

export const wordedButtonKey = (b: WordedButton) =>
  JSON.stringify([b.button, b.billed]);

/** The member that changes the words of one listed button. */
export function draftButtonWords(
  buttons: readonly WordedButton[],
  key: { readonly button: string; readonly billed: string },
  choice: LineWords | null | undefined,
): { member: DeclareDocumentGeneration; sentence: string } {
  const found = buttons.find(
    (b) => b.button === key.button && b.billed === key.billed,
  );
  if (!found)
    throw new Error('Choose a listed button that drafts invoice lines.');
  const words = chosenWords(found.offer, choice) ?? null;
  if (isDeepStrictEqual(words, found.now))
    throw new Error(`“${found.label}” already does that. Choose other words.`);
  return {
    member: DeclareDocumentGenerationSchema.parse({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: found.label,
      source: found.source,
      target: {
        kind: 'words',
        button: found.button,
        billed: found.billed,
        words,
      },
    }),
    sentence: lineWordsSentence(found.offer, words ?? undefined),
  };
}

/** The form's answer: the suggestion, none, or fields chosen one by one. */
export const WORDS_SUGGESTED = 'suggested';
export const WORDS_NONE = 'none';
