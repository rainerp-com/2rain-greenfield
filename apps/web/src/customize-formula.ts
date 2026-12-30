/**
 * UNIVERSAL-CALCULATIONS-1: the Customize formula editor. An owner picks a
 * field (FORMULAS-1: a number, text, yes/no, choice or date) of a record type, types a formula over its fields (a field
 * picker lists every name it may use), checks it against sample values (the
 * live sample result is the server's own evaluator over the placed
 * declaration) and drafts it as one `addDerivedValue` member, the change
 * kind the AI drafter proposes too. Server-rendered, works with scripts off.
 * The forms themselves are rendered by `customize-screen.ts`, the one admitted
 * Customize renderer (SURF001); this file names the fields they offer.
 */
export { formulaFields } from '../../../packages/customization/src/formula-fields.js';

/** UNIVERSAL-CALCULATIONS-2 (b): the target choice for a new value. */
export const NEW_VALUE = '__new_value__';
