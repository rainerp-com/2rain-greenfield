import {
  createdLists,
  type DocumentGenerationCreateMapping,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation-schema.js';
import { withoutPartner } from '../../canonical-model/src/created-lists.js';

/** OUTSIDE-1-A5: what the approver reads of the wider button. */
type Row = Readonly<Record<string, unknown>>;
type Fields = readonly Row[];

const quoted = (names: readonly string[]) =>
  names.map((one) => `“${one}”`).join(', ');

/** An answer by its label, wherever it stands in these fields. */
export function answerLabels(fields: Fields): (id: string) => string {
  const labels = new Map(
    fields.flatMap(({ fieldType }) =>
      (
        ((fieldType as Row | undefined)?.options as Row[] | undefined) ?? []
      ).map((one) => [String(one.optionId), String(one.label)] as const),
    ),
  );
  return (id) => labels.get(id) ?? id;
}

/** “Hire” becomes “Rental”, for every choice a button copies. */
export function choiceWords(
  fields: Fields,
  pairs: readonly DocumentGenerationCreateMapping[],
): string {
  const answer = answerLabels(fields);
  const name = (id: string) =>
    String(fields.find((one) => one.fieldId === id)?.label ?? id);
  return pairs
    .flatMap(({ from, to, options }) =>
      options
        ? [
            ` From “${name(from)}” into “${name(to)}”: ${options.map((one) => `“${answer(one.from)}” becomes “${answer(one.to)}”`).join(', ')}.`,
          ]
        : [],
    )
    .join('');
}

const pairsOf = ({ target }: DocumentGenerationDeclaration) =>
  target.kind === 'create'
    ? [...target.header, ...createdLists(target).flatMap(({ map }) => map)]
    : [];

/** What changes about the answers of a live button, by a change of the button
 * or of a choice it copies. */
export function changedAnswerSentences(
  from: Fields,
  to: Fields,
  before: DocumentGenerationDeclaration,
  after: DocumentGenerationDeclaration,
): string[] {
  // Nothing changed of the button, and it copies no choice: nothing to say.
  if (!JSON.stringify([before.target, after.target]).includes('"options"'))
    return [];
  const said = choiceWords(to, pairsOf(after));
  const open = withoutPartner(to, after);
  return [
    ...(JSON.stringify(pairsOf(before)) === JSON.stringify(pairsOf(after))
      ? []
      : [`“${after.label}” copies its choices so from now on.${said}`]),
    ...(JSON.stringify(withoutPartner(from, before)) === JSON.stringify(open)
      ? []
      : open.map(
          ({ choice, answers }) =>
            `“${after.label}” does not say what ${quoted(answers)} of “${choice}” becomes. Until it does, it refuses a record or line that holds it, and makes nothing.`,
        )),
  ];
}
