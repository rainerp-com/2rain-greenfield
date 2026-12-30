/**
 * FACTS-OF-DATES-1: what a person chose under "When …, then …". The two lists
 * are rendered by `customize-screen.ts` (SURF001); this reads them back.
 */
import { factOfLines, } from '../../../packages/customization/src/when-then.js';
const text = (value) => (typeof value === 'string' ? value : '');
/** What a person chose; null: nothing, or two lines that do not go together. */
export const factSubmitted = (form, name) => factOfLines([text(form[name]), text(form[`${name}Or`])]);
export function whenThenSubmitted(form) {
    const when = factSubmitted(form, 'when');
    const then = factSubmitted(form, 'then');
    if ((form.when || form.whenOr) && !when)
        throw new Error('Under “When”, the second line must be another option of the same choice or another stage of the same link.');
    if (!then)
        throw new Error('Under “Then”, choose one thing; the second line must be another option of the same choice or another stage of the same link.');
    return { ...(when ? { when } : {}), then };
}
