/**
 * BOOKS-EASE-1: a business that buys and sells and keeps its books here, with
 * what its owner added in Customize: bills paid by ticking them, journals that
 * repeat, a budget of its own type, a button that moves money between two own
 * accounts and one that takes a journal back. Invented words and figures.
 */
import {
  allPopupOptions,
  type PopupOption,
} from '../../packages/canonical-model/src/popup-actions.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { tickedButtonOffers } from '../../packages/customization/src/ticked-button.js';
import { asDrafted } from './as-drafted.js';
import { asSaved } from './as-saved.js';
import { NO_OTHER_CURRENCIES } from './books-design.js';
import { budgetType, isBudget } from './company-budget-fixture.js';
import { BILL, moveInDesign } from './move-in-design.js';
import { repeats, type Json } from './monthly-books-designs.js';
import { tickedButton } from './ticked-buttons.js';

export { BILL, INVOICE } from './move-in-design.js';
export const BUDGET_ROW = 'custom_budget_row';
export const JOURNAL = 'bookkeeping_draft';
export const COMPANY_TYPE = 'legal_entity';
const page = (type: string, role: string) =>
  `northstar.app:surface.${type}_${role}`;

/** The button of an act on the page of a type, asking for everything. */
function buttonOn(
  authored: Json,
  type: string,
  kind: StepEngineKind,
  label: string,
): Json {
  const option: PopupOption = allPopupOptions(
    authored as unknown as LayoutDefinition,
  ).find(
    ({ surface, engine }) =>
      surface === page(type, 'detail') && engine?.kind === kind,
  )!;
  return popupCommand([option], {
    option: popupOptionId(option),
    label,
    inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
  }) as unknown as Json;
}

export const JOB_BUTTONS = {
  pay: 'Pay the ticked bills',
  move: 'Move money',
  back: 'Take this entry back',
} as const;

export function jobsDesign(): Json {
  const adds: ((authored: Json) => Json)[] = [
    () => NO_OTHER_CURRENCIES,
    () => repeats(),
    (authored) => {
      const list = page(BILL, 'list');
      const pays = tickedButtonOffers(authored)
        .find(({ surface }) => surface === list)!
        .type.entries.find(({ ticked }) => ticked.by === 'link')!;
      return tickedButton(authored, {
        list,
        label: JOB_BUTTONS.pay,
        action: pays.operationId,
        together: 'all',
      });
    },
    () => budgetType(),
    (authored) => asDrafted(authored, isBudget),
    (authored) =>
      buttonOn(authored, COMPANY_TYPE, 'moveMoney', JOB_BUTTONS.move),
    (authored) => buttonOn(authored, JOURNAL, 'turnBack', JOB_BUTTONS.back),
  ];
  const start = moveInDesign().authored;
  const done = adds.reduce((now, add) => asSaved(now, add(now)), start);
  // Still ours: the tests boot it as the application itself.
  return { ...done, package: start.package };
}
