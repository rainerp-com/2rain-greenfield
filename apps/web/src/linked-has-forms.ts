/**
 * OUTSIDE-1-A3: "it needs a record of that type that names it", said by
 * clicking. The rule form asks which record; the stages and dates of that one
 * are asked on a page of its own, so that no form carries those of all of them.
 * And two rows for the same question on the page "asked only when".
 */
import type { Condition } from '../../../packages/canonical-model/src/condition.js';
import type { LinkedHasOffer } from '../../../packages/canonical-model/src/linked-has-schema.js';
import type { GuardMoveTarget } from '../../../packages/customization/src/guard-move.js';
import { askedOfRequirement } from '../../../packages/customization/src/linked-has-draft.js';
import type { RecordFactRequirement } from '../../../packages/customization/src/record-fact-draft.js';
import type { RecordFactForm } from './record-fact-forms.js';
import { customizeTable } from './customize-condition.js';
import { escapeHtml } from './html.js';

type Form = Readonly<Record<string, unknown>>;
const text = (form: Form, name: string) => String(form[name] ?? '').trim();
/** One offer by its two links, as a form posts it. */
const keyOf = ({
  throughRelationId,
  relationId,
}: Pick<LinkedHasOffer, 'throughRelationId' | 'relationId'>) =>
  `${throughRelationId ?? ''}|${relationId}`;
const offerBy = (target: GuardMoveTarget | undefined, key: string) =>
  (target?.namers ?? []).find((one) => keyOf(one) === key);
const words = (target: GuardMoveTarget, one: LinkedHasOffer) =>
  `${one.label} that names ${one.through ? `its ${one.through}` : `the ${target.label} itself`}`;
const option = (value: string, label: string, chosen?: string) =>
  `<option value="${escapeHtml(value)}"${value === chosen ? ' selected' : ''}>${escapeHtml(label)}</option>`;

/** The rule form: what has to name it is asked on the next page. */
export const linkedHasForm = (target: GuardMoveTarget): RecordFactForm[] =>
  target.namers?.length
    ? [
        {
          legend: `an action on ${target.label} needs a record that names it`,
          about: `Before an action on ${target.label}, it is looked at whether there is at least one record of a type you choose that names it or what it links to, in a stage you choose, and, if you want, valid until a date of the ${target.label}: a paper of the customer, a check of the machine, a course of the person. Which one is asked on the next page.`,
          requires: 'linkedHas',
          given: ['namedAsk', 'yes'],
          boxes: [],
        },
      ]
    : [];

const untilOf = (form: Form, prefix: string) => {
  const [theirs, own] = [
    text(form, `${prefix}Theirs`),
    text(form, `${prefix}Own`),
  ];
  return theirs || own ? { theirs, own } : null;
};
/** What was chosen on the second page, or null when it is not on offer. */
export function linkedHasSubmission(
  target: GuardMoveTarget,
  form: Form,
): Extract<RecordFactRequirement, { kind: 'linkedHas' }> | null {
  const offer = offerBy(target, text(form, 'named'));
  const states = (offer?.states ?? []).filter(
    ({ id }) => form[`stage:${id}`] !== undefined,
  );
  const until = untilOf(form, 'until');
  return offer && states.length && (!until || (until.theirs && until.own))
    ? {
        kind: 'linkedHas',
        ...(offer.throughRelationId !== undefined && {
          link: offer.throughRelationId,
        }),
        named: offer.relationId,
        states: states.map(({ label }) => label),
        ...(until && { until }),
      }
    : null;
}

const RULE_BUTTON = '<button>Add rule on an action</button>';
/** The second page: stages and dates of the record that was chosen. Null: all
 * of it is said, or it is another rule. */
export function linkedHasQuestion(
  target: GuardMoveTarget | undefined,
  form: Form,
): { readonly title: string; readonly ask: string } | null {
  if (!target || form.requires !== 'linkedHas') return null;
  const offer = offerBy(target, text(form, 'named'));
  if (linkedHasSubmission(target, form)) return null;
  const hidden = Object.entries(form)
    .filter(
      ([name]) =>
        !/^(?:stage:|untilTheirs$|untilOwn$|namedSaid$)/u.test(name) &&
        (offer || name !== 'named'),
    )
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(String(value))}">`,
    )
    .join('');
  const move = target.moves.find((m) => m.operationId === form.operationId);
  const action = `“${escapeHtml(move?.label ?? 'The action')}” of ${escapeHtml(target.label)}`;
  if (!offer)
    return {
      title: 'What has to be there?',
      ask: `<form method="post" data-customize-form="linkedHas">${hidden}<p>${action} needs at least one record of this type.</p><label>Record <select name="named">${(target.namers ?? []).map((one) => option(keyOf(one), words(target, one))).join('')}</select></label><button>Next</button></form>`,
    };
  const dates =
    offer.theirDays.length && offer.ownDays.length
      ? `<p>And valid long enough, if that matters: its date is not before the date of the ${escapeHtml(target.label)}. An empty date does not count.</p><label>${escapeHtml(offer.label)} <select name="untilTheirs">${option('', 'Not looked at')}${offer.theirDays.map(({ id, label }) => option(id, label, text(form, 'untilTheirs'))).join('')}</select></label> <label>not before, on the ${escapeHtml(target.label)}, <select name="untilOwn">${option('', 'Not looked at')}${offer.ownDays.map(({ id, label }) => option(id, label, text(form, 'untilOwn'))).join('')}</select></label>`
      : '';
  return {
    title: `Which ${offer.label} will do?`,
    ask: `<form method="post" data-customize-form="linkedHas">${hidden}<input type="hidden" name="namedSaid" value="yes"><p>${action} needs at least one ${escapeHtml(words(target, offer))}.</p>${form.namedSaid ? '<p role="alert">Tick at least one stage, and choose both dates or none.</p>' : ''}<fieldset class="panel"><legend>It is in one of these stages</legend>${offer.states.map(({ id, label }) => `<label><input type="checkbox" name="stage:${escapeHtml(id)}"${form[`stage:${id}`] === undefined ? '' : ' checked'}> ${escapeHtml(label)}</label>`).join(' ')}${dates}</fieldset>${RULE_BUTTON}</form>`,
  };
}

/** How many such questions stand on the page "asked only when". */
const NAMER_ROWS = 2;
const PARTS = ['Is', 'Of', 'Stages', 'Theirs', 'Own'] as const;
const nameOf = (row: number, part: (typeof PARTS)[number]) =>
  `namer${String(row)}${part}`;
const rowsAt = Array.from({ length: NAMER_ROWS }, (_, at) => at + 1);
export const NAMER_NAMES: readonly string[] = rowsAt.flatMap((row) =>
  PARTS.map((part) => nameOf(row, part)),
);

/** One row as a condition; null: left out; a text: what is wrong with it. */
function namerOf(
  target: GuardMoveTarget,
  form: Form,
  row: number,
): Condition | string | null {
  const offer = offerBy(target, text(form, nameOf(row, 'Of')));
  if (!offer) return null;
  const until = untilOf(form, `namer${String(row)}`);
  if (until && !(until.theirs && until.own))
    return 'Choose both dates or none.';
  // Dates of all types stand in one list; another type's is none of this one.
  if (until && !offer.theirDays.some(({ id }) => id === until.theirs))
    return `${offer.label} has no such date.`;
  const asked = askedOfRequirement(target.namers ?? [], target.label, {
    ...(offer.throughRelationId !== undefined && {
      link: offer.throughRelationId,
    }),
    named: offer.relationId,
    states: text(form, nameOf(row, 'Stages'))
      .split(',')
      .map((one) => one.trim()),
    ...(until && { until }),
  });
  if (typeof asked === 'string') return asked;
  const has = {
    kind: 'linkedHas',
    schemaVersion: 'v6',
    ...asked,
  } as Condition;
  return form[nameOf(row, 'Is')] === 'none'
    ? { kind: 'not', schemaVersion: 'v6', term: has }
    : has;
}

/** The rows of the page and these two as one condition; null when nothing is
 * said, or one of these is not clear, which the page then says. */
export function withNamers(
  said: Condition | null,
  match: 'all' | 'any',
  target: GuardMoveTarget,
  form: Form,
): Condition | null {
  const rows = rowsAt.map((row) => namerOf(target, form, row));
  if (rows.some((one) => typeof one === 'string')) return null;
  const namers = rows.filter(
    (one): one is Condition => one !== null && typeof one !== 'string',
  );
  if (!namers.length) return said;
  const before = !said
    ? []
    : said.kind === match && text(form, 'asked_test_2_of')
      ? said.terms
      : [said];
  const terms = [...before, ...namers];
  return terms.length === 1
    ? terms[0]!
    : { kind: match, schemaVersion: 'v6', terms };
}

export function namerRows(target: GuardMoveTarget, form: Form): string {
  const offers = target.namers ?? [];
  if (!offers.length) return '';
  const types = [
    ...new Map(offers.map((one) => [one.sourceEntityId, one])).values(),
  ];
  const own = offers[0]!.ownDays;
  const theirs = types.flatMap((one) =>
    one.theirDays.map(({ id, label }) => ({
      id,
      label: `${one.label}: ${label}`,
    })),
  );
  const dated = own.length > 0 && theirs.length > 0;
  const stages = [
    ...new Set(offers.flatMap((one) => one.states.map(({ label }) => label))),
  ];
  const wrong = rowsAt.flatMap((row) => {
    const one = namerOf(target, form, row);
    return typeof one === 'string' ? [one] : [];
  });
  const select = (
    row: number,
    part: (typeof PARTS)[number],
    aria: string,
    options: readonly (readonly [string, string])[],
  ) =>
    `<select name="${nameOf(row, part)}" aria-label="Record ${String(row)}: ${aria}">${options.map(([value, label]) => option(value, label, text(form, nameOf(row, part)))).join('')}</select>`;
  const named = (
    first: string,
    list: readonly { readonly id: string; readonly label: string }[],
  ) => [
    ['', first] as const,
    ...list.map(({ id, label }) => [id, label] as const),
  ];
  return `<fieldset class="panel"><legend>Or by a record that names it</legend><p class="muted">“There is none” asks a photo only when the customer has no valid paper. Several stages are written with a comma. Leave a row at “Nothing” and it does not matter.</p>${wrong.map((one) => `<p role="alert">${escapeHtml(one)}</p>`).join('')}<datalist id="namer-stages">${stages.map((label) => `<option value="${escapeHtml(label)}"></option>`).join('')}</datalist>${customizeTable(
    [
      'There is',
      'What',
      'In stage',
      ...(dated ? ['Its date', 'Not before'] : []),
    ],
    rowsAt.map((row) => ({
      cells: [
        select(row, 'Is', 'there is one or none', [
          ['one', 'at least one'],
          ['none', 'none'],
        ]),
        select(row, 'Of', 'which', [
          ['', 'Nothing'],
          ...offers.map((one) => [keyOf(one), words(target, one)] as const),
        ]),
        `<input name="${nameOf(row, 'Stages')}" maxlength="400" list="namer-stages" aria-label="Record ${String(row)}: stages" value="${escapeHtml(text(form, nameOf(row, 'Stages')))}">`,
        ...(dated
          ? [
              select(row, 'Theirs', 'its date', named('Not looked at', theirs)),
              select(row, 'Own', 'not before', named('Not looked at', own)),
            ]
          : []),
      ],
    })),
  )}</fieldset>`;
}
