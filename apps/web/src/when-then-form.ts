/**
 * FACTS-OF-DATES-1: what a person chose under "When …, then …". The two lists
 * are rendered by `customize-screen.ts` (SURF001); this reads them back.
 */
import {
  factOfLines,
  type RecordFact,
  type WhenThen,
} from '../../../packages/customization/src/when-then.js';

type Form = Readonly<Record<string, unknown>>;
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** What a person chose; null: nothing, or two lines that do not go together. */
export const factSubmitted = (form: Form, name: string): RecordFact | null =>
  factOfLines([text(form[name]), text(form[`${name}Or`])]);

export function whenThenSubmitted(form: Form): WhenThen {
  const when = factSubmitted(form, 'when');
  const then = factSubmitted(form, 'then');
  if ((form.when || form.whenOr) && !when)
    throw new Error(
      'Under “When”, the second line must be another option of the same choice or another stage of the same link.',
    );
  if (!then)
    throw new Error(
      'Under “Then”, choose one thing; the second line must be another option of the same choice or another stage of the same link.',
    );
  return { ...(when ? { when } : {}), then };
}
