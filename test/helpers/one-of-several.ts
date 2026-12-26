/**
 * SMALL-GAPS-271: record types of two trades, each with a rule "at least one
 * of these": a workshop's machines (serial, plate, ...) and the sites a hire
 * firm delivers to (phone, mail, ...).
 */
import {
  composeSteps,
  normalized,
  recordType,
  type Step,
} from './three-in-one-setup.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import { oneOfSeveralValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { entity, field } from './proof-names.js';

export const MACHINE = 'custom_machines';
export const SITE = 'custom_sites';
export const RECOGNISED = 'Say how it is recognised.';
export const REACHED = 'Say how to reach them.';
const texts = (labels: readonly string[]) =>
  labels.map((label) => ({ label, type: 'text' }));
const local = (label: string) => label.toLowerCase().replaceAll(' ', '_');
const KNOWN_BY = ['Serial', 'Second serial', 'Plate', 'Make', 'Colour'];
const REACHED_BY = ['Phone', 'Mail', 'Gate code', 'Radio channel'];

export interface Several {
  readonly type: string;
  readonly fields: readonly string[];
  readonly message: string;
}
export const equipmentRule = (
  count: number,
  also: readonly string[] = [],
): Several => ({
  type: MACHINE,
  fields: [...also, ...KNOWN_BY.slice(0, count).map(local)],
  message: RECOGNISED,
});
export const contactRule = (type = MACHINE): Several => ({
  type,
  fields: REACHED_BY.map(local),
  message: REACHED,
});
const ruleStep = ({ type, fields, message }: Several): Step => ({
  name: message,
  // As the form of Customize drafts it.
  draft: (authored) =>
    oneOfSeveralValidationDraft(
      customizationTargets(
        normalized(authored) as never,
      ).validationTargets!.find(({ entityId }) => entityId === entity(type))!,
      { fieldIds: fields.map((one) => field(`${type}_${one}`)), message },
    ),
});
export const severalSteps = (rules: readonly Several[]): readonly Step[] => [
  {
    name: 'Machines',
    draft: () =>
      recordType('Machines', texts(['Name', ...KNOWN_BY, ...REACHED_BY])),
  },
  {
    name: 'Sites',
    draft: () => recordType('Sites', texts(['Name', ...REACHED_BY])),
  },
  ...rules.map(ruleStep),
];
/** The application with those rules, as the compiler reads it. */
export const oneOfShop = (rules: readonly Several[]) =>
  normalized(composeSteps(severalSteps(rules)).authored);
export { entity, field };
