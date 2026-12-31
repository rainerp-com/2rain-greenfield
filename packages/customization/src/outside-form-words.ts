import {
  outsideFormSays,
  outsideFormsOf,
} from '../../canonical-model/src/outside-form.js';

/** OUTSIDE-1-C6: what the approver reads about a form: the sentences an owner
 * signs one day, whole, and what they were before. */
export function outsideFormSentences(from: unknown, to: unknown): string[] {
  const of = (def: unknown) =>
    new Map(
      outsideFormsOf(def).map((one) => [
        one.formId,
        { title: one.title, says: outsideFormSays(def, one) },
      ]),
    );
  const before = of(from);
  const after = of(to);
  const out: string[] = [];
  for (const [id, { says }] of after) {
    const was = before.get(id)?.says;
    if (says !== was) out.push(was ? `${says}. Before: ${was}` : `${says}.`);
  }
  if (out.length)
    out.push(
      'This is only the form. Nothing can be sent by it: no site opens and nobody gets a right; staff can look at it as a preview.',
    );
  for (const [id, { title, says }] of before)
    if (!after.has(id))
      out.push(`The form “${title}” is taken off. Before: ${says}.`);
  return out;
}
