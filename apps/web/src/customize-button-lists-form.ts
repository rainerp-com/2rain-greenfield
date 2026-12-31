/**
 * OUTSIDE-1-A5: the parts of the button forms that say what each answer of a
 * copied choice becomes, which lines go into a list, and which lists go along.
 */
import type { AnswerButton } from '../../../packages/customization/src/button-answers-draft.js';
import type {
  DocumentGenerationTarget,
  GenerationCopy,
} from '../../../packages/customization/src/document-generation-draft.js';
import { escapeHtml } from './html.js';

type Table = DocumentGenerationTarget['lineTables'][number];
type Answers = readonly { readonly id: string; readonly label: string }[];

/** One question for each answer; the one with the same words is suggested. */
const partners = (
  name: (id: string) => string,
  answers: readonly (Answers[number] & { readonly now?: string })[],
  into: Answers,
): string =>
  answers
    .map((one) => {
      const same = into.find(
        ({ label }) => label.toLowerCase() === one.label.toLowerCase(),
      );
      const now = one.now ?? same?.id;
      return `<label>“${escapeHtml(one.label)}” becomes <select name="${escapeHtml(name(one.id))}"><option value="">Choose...</option>${into.map(({ id, label }) => `<option value="${escapeHtml(id)}"${id === now ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select></label>`;
    })
    .join('');

const answerName = (prefix: string, to: string, answer: string) =>
  `answer ${prefix}${to} ${answer}`;

/** Under a choice that is copied: what its answers become there. */
export const answerFields = (prefix: string, copy: GenerationCopy): string =>
  copy.from
    .flatMap((from) =>
      from.answers && copy.answers
        ? [
            `<fieldset><legend>${escapeHtml(from.label)} into ${escapeHtml(copy.toLabel)} (when copied from it)</legend>${partners((id) => answerName(prefix, copy.to, id), from.answers, copy.answers)}</fieldset>`,
          ]
        : [],
    )
    .join('');

/** Which lines go into this list: ticks over the answers of their choices. */
export const onlyFields = (table: Table): string =>
  table.choices?.length
    ? `<fieldset><legend>Only lines that are (none ticked: every line)</legend>${table.choices
        .map(
          (choice) =>
            `<fieldset><legend>${escapeHtml(choice.label)}</legend>${choice.answers.map((one, k) => `<label><input type="checkbox" name="${escapeHtml(`only ${table.from} ${table.to} ${choice.id} ${String(k)}`)}" value="${escapeHtml(one.id)}"> ${escapeHtml(one.label)}</label>`).join('')}</fieldset>`,
        )
        .join('')}</fieldset>`
    : '';

/** More lists beside the one chosen above. */
export const moreListFields = (tables: readonly Table[]): string =>
  tables.length > 1
    ? `<fieldset><legend>And copy these lists too</legend><p>All of it is made or nothing, at most 100 lines in all. Two lists from the same lines go by one choice of the lines, so no line stands in both.</p>${tables
        .map(
          (one, k) =>
            `<label><input type="checkbox" name="more list ${String(k)}" value="${escapeHtml(`${one.from} ${one.to}`)}"> each ${escapeHtml(one.fromLabel)} line as a ${escapeHtml(one.toLabel)} line</label>`,
        )
        .join('')}</fieldset>`
    : '';

type Value = (key: string) => string;

/** The chosen copies and the partners of their answers. */
export function submittedCopies(
  value: Value,
  copies: readonly GenerationCopy[],
  prefix: string,
) {
  const copy = copies.flatMap((one) => {
    const from = value(`${prefix}${one.to}`);
    return from ? [{ from, to: one.to }] : [];
  });
  const answers = copy.flatMap(({ from, to }) => {
    const mine = copies
      .find((one) => one.to === to)
      ?.from.find((one) => one.id === from)?.answers;
    return mine
      ? [
          {
            to,
            map: mine.flatMap(({ id }) => {
              const partner = value(answerName(prefix, to, id));
              return partner ? [{ from: id, to: partner }] : [];
            }),
          },
        ]
      : [];
  });
  return { copy, ...(answers.length && { answers }) };
}

/** Which lines were ticked for one list. */
export function submittedOnly(value: Value, table: Table) {
  const ticked = (table.choices ?? []).flatMap((choice) => {
    const options = choice.answers.flatMap((one, k) =>
      value(`only ${table.from} ${table.to} ${choice.id} ${String(k)}`)
        ? [one.id]
        : [],
    );
    return options.length
      ? [{ field: choice.id, options, label: choice.label }]
      : [];
  });
  if (ticked.length > 1)
    throw new Error(
      `Tick answers of one choice of ${table.fromLabel}, not of ${ticked.map(({ label }) => label).join(' and ')}.`,
    );
  const [only] = ticked;
  return only && { only: { field: only.field, options: only.options } };
}

export const submittedMoreLists = (
  value: Value,
  tables: readonly Table[],
): readonly Table[] =>
  tables.filter((_, k) => value(`more list ${String(k)}`) !== '');

/** What the answers become of a choice that a live button copies. */
export const buttonAnswerForms = (buttons: readonly AnswerButton[]): string =>
  buttons
    .map(
      (one) =>
        `<form method="post"><fieldset class="panel"><legend>What the answers become: ${escapeHtml(one.description)}</legend><p>Each answer needs a partner in ${escapeHtml(one.toLabel)}. A record that holds one without a partner is refused by “${escapeHtml(one.label)}”, and nothing is made.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="answersButton" value="${escapeHtml(one.button)}"><input type="hidden" name="answersInto" value="${escapeHtml(one.to)}">${partners((id) => `becomes ${id}`, one.answers, one.into)}<button type="submit">Preview change</button></fieldset></form>`,
    )
    .join('');

export function submittedButtonAnswers(
  value: Value,
  buttons: readonly AnswerButton[],
) {
  const button = value('answersButton');
  const to = value('answersInto');
  const found = buttons.find((one) => one.button === button && one.to === to);
  return {
    button,
    to,
    map: (found?.answers ?? []).flatMap(({ id }) => {
      const partner = value(`becomes ${id}`);
      return partner ? [{ from: id, to: partner }] : [];
    }),
  };
}
