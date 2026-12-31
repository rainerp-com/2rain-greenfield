/**
 * BOOKS-PARTS-1: how a sentence sends somebody to a button that a company may
 * not have. It names the button as the catalogue does, and says where it comes
 * from where no page has it.
 */
import { partOfThing } from './engine-parts.js';
import { buttonEntry, type StepEngineKind } from './step-catalog.js';

export const buttonNamed = (act: StepEngineKind): string =>
  `“${buttonEntry(act)?.button.label ?? act}”`;
export const whereButton = (act: StepEngineKind): string => {
  const part = partOfThing(act);
  return `If no page has the button ${buttonNamed(act)}, add it in Customize${part ? `; it comes with “${part.label}”` : ''}.`;
};
