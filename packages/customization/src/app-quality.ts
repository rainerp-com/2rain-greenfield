/**
 * APP-QUALITY-1: the bar every app is held to, whoever made it: a person here,
 * a setup of ours or the assistant. It is measured over the design, so a page
 * is judged before anybody sees it, and the same limits are asserted over the
 * drawn pages of a made-up company (`test/postgres/app-quality-day.test.ts`).
 *
 * It refuses nothing. The assistant mends its own draft by it once before the
 * draft is shown; a person who changes a company is told and decides.
 */
import { arrangedMenu, ownMenuOf } from '../../canonical-model/src/own-menu.js';
import { plainWordProblem } from '../../canonical-model/src/plain-words.js';
import { active, rows, target } from '../../canonical-model/src/record-fact.js';

import { applyCustomizationPatches } from './apply.js';
import { isTenantId } from './apply/shared.js';
import type { CustomizationPatch } from './patch.js';

/** One place says every number of the bar. */
export const APP_QUALITY_LIMITS = Object.freeze({
  /** Boxes a new form shows before anything is folded away. */
  boxes: 6,
  /** Columns a list shows at first. */
  columns: 7,
  /** Links a menu shows before a person opens a group. */
  menuLinks: 12,
  /** Chips over a list, with All. */
  views: 8,
  /** Stages on the bar over a record. */
  stages: 7,
  /** Letters of a name that fits on one line on a button, a chip or a box. */
  buttonLetters: 28,
  chipLetters: 24,
  labelLetters: 32,
  /** The smallest letters on a screen, in pixels. */
  letters: 13,
});

export type AppQualityCode =
  | 'asksTooMuch'
  | 'computerWord'
  | 'longName'
  | 'menuTooLong'
  | 'noWordForOne'
  | 'oneChoice'
  | 'sameAmountTwice'
  | 'tooManyStages';
export interface AppQualityFinding {
  readonly code: AppQualityCode;
  /** What it stands on, for the page that leads there. */
  readonly on: string;
  /** What is wrong and what mends it, in words for whoever made it. */
  readonly says: string;
}

type Row = Record<string, unknown>;
type Design = Readonly<Record<string, unknown>>;

const own = (id: unknown) => typeof id === 'string' && isTenantId(id);

/** What a new record of a type asks that must be filled in by a person. */
function musts(design: Design, entityId: string): readonly string[] {
  const filled = new Set(
    rows(design, 'openItems')
      .filter((item) => item.entityId === entityId)
      .flatMap((item) => [
        item.numberFieldId,
        item.subtotalFieldId,
        item.totalFieldId,
        item.appliedFieldId,
        item.balanceFieldId,
      ])
      .map(String),
  );
  return [
    ...rows(design, 'fields')
      .filter(
        (field) =>
          active(field) &&
          target(field.entity) === entityId &&
          field.presence === 'required' &&
          !filled.has(String(field.fieldId)),
      )
      .map(({ label }) => String(label)),
    ...rows(design, 'relations')
      .filter(
        (link) =>
          active(link) &&
          link.required === true &&
          target(link.sourceEntity) === entityId,
      )
      .map(({ relationId }) => String(relationId)),
  ];
}

/** “Price (CAD)” and “Price (USD)” are one amount asked twice. */
const withoutCurrency = (label: string) =>
  label.replace(/\s*\(?\b[A-Z]{3}\b\)?\s*$/u, '').trim();

export function appQualityFindings(
  design: Design,
): readonly AppQualityFinding[] {
  const found: AppQualityFinding[] = [];
  const say = (code: AppQualityCode, on: unknown, says: string) =>
    found.push({ code, on: String(on), says });
  const words = (on: unknown, kind: string, label: unknown, most: number) => {
    const said = String(label ?? '');
    const problem = plainWordProblem(said);
    if (problem) say('computerWord', on, `${kind} “${said}”: ${problem}.`);
    if (said.length > most)
      say(
        'longName',
        on,
        `${kind} “${said}” does not fit on one line. Say it in ${String(most)} letters or fewer.`,
      );
  };
  const { boxes, buttonLetters, chipLetters, labelLetters, menuLinks, stages } =
    APP_QUALITY_LIMITS;
  for (const entity of rows(design, 'entities')) {
    const entityId = String(entity.entityId);
    if (!own(entityId) || !active(entity)) continue;
    const name = String(entity.label);
    words(entityId, 'The name', name, labelLetters);
    // A line is typed in a table, where its boxes stand beside each other.
    const line = rows(design, 'relations').some(
      (link) =>
        active(link) &&
        link.ownership === 'parentScopedChild' &&
        target(link.sourceEntity) === entityId,
    );
    const asked = line ? [] : musts(design, entityId);
    if (asked.length > boxes)
      say(
        'asksTooMuch',
        entityId,
        `A new record of ${name} asks ${String(asked.length)} things that must be filled in. Ask at most ${String(boxes)}: leave the rest optional, let them start by themselves, or take them from a linked record.`,
      );
    const fields = rows(design, 'fields').filter(
      (field) => active(field) && target(field.entity) === entityId,
    );
    const amounts = new Map<string, string[]>();
    for (const field of fields) {
      const label = String(field.label);
      words(field.fieldId, `The box on ${name}`, label, labelLetters);
      const type = (field.fieldType ?? {}) as Row;
      if (type.kind === 'moneyFieldType' && withoutCurrency(label) !== label)
        amounts.set(withoutCurrency(label), [
          ...(amounts.get(withoutCurrency(label)) ?? []),
          label,
        ]);
      if (
        type.kind === 'enumFieldType' &&
        field.presence === 'required' &&
        rows(type, 'options').length === 1
      )
        say(
          'oneChoice',
          field.fieldId,
          `${label} on ${name} must be chosen and has one choice. Leave it out, or add the other choices.`,
        );
    }
    for (const [amount, each] of amounts)
      if (each.length > 1)
        say(
          'sameAmountTwice',
          entityId,
          `${name} asks ${amount} ${String(each.length)} times, once for each currency. Ask it once, in the currency of the record.`,
        );
  }
  for (const machine of rows(design, 'stateMachines')) {
    if (!own(target(machine.entity))) continue;
    const named = rows(design, 'entities').find(
      ({ entityId }) => entityId === target(machine.entity),
    );
    const on = String(named?.label ?? '');
    const states = rows(machine, 'states').filter(active);
    for (const state of states)
      words(state.stateId, `The stage of ${on}`, state.label, chipLetters);
    for (const move of rows(machine, 'transitions').filter(active))
      words(
        move.transitionId,
        `The button on ${on}`,
        move.label,
        buttonLetters,
      );
    if (states.length > stages)
      say(
        'tooManyStages',
        machine.machineId,
        `${on} has ${String(states.length)} stages. Keep at most ${String(stages)}, so that they stand on one line over the record.`,
      );
  }
  for (const list of rows(design, 'surfaces')) {
    if (!active(list) || list.surfaceRole !== 'list' || !list.list) continue;
    for (const view of rows(list.list, 'views').filter(({ layout }) => layout))
      words(
        view.viewId,
        `The view on ${String(list.label)}`,
        view.label,
        chipLetters,
      );
  }
  // What a payment is used for is made by the payment, never by a button.
  const uses = new Set(
    rows(design, 'openItemApplications').map(({ entityId }) =>
      String(entityId).replace(/^.*\./u, ''),
    ),
  );
  for (const form of rows(design, 'surfaces')) {
    if (!active(form) || form.surfaceRole !== 'form') continue;
    if (!own(form.surfaceId)) continue;
    if (uses.has(String(form.surfaceId).replace(/^.*\.|_form$/gu, '')))
      continue;
    const one = String(form.label).replace(/ form$/iu, '');
    // A name that is the word for one already needs no other.
    if (!/[^s]s$/iu.test(one)) continue;
    if (
      rows(design, 'surfaces').some(
        (list) =>
          active(list) &&
          list.surfaceRole === 'list' &&
          list.list &&
          (list.workspace as Row | undefined)?.membership !== 'contextual' &&
          String(list.label).toLowerCase() === one.toLowerCase(),
      )
    )
      say(
        'noWordForOne',
        form.surfaceId,
        `The button that makes one says “New: ${one}”. Say what one of them is called, such as Sales order for Sales orders.`,
      );
  }
  const menu = arrangedMenu(design);
  // The last group is for what is used now and then, and starts closed.
  const shown = menu.groups
    .slice(0, ownMenuOf(design) ? -1 : undefined)
    .reduce((links, { entries }) => links + entries.length, menu.top.length);
  const made = [...menu.entries.values()].some(({ entityId }) => own(entityId));
  if (made && shown > menuLinks && !ownMenuOf(design))
    say(
      'menuTooLong',
      'menu',
      `The menu shows ${String(shown)} links and nobody arranged it. Arrange it as suggested: the day’s work first, at most ${String(menuLinks)} links open, the rest in the last group.`,
    );
  return found;
}

const keyOf = ({ code, on, says }: AppQualityFinding) =>
  JSON.stringify([code, on, code === 'menuTooLong' ? '' : says]);

/** What a change would bring that was not there before it, in words. */
export function appQualityOfChange(
  before: Design,
  change: CustomizationPatch,
): readonly AppQualityFinding[] {
  const applied = applyCustomizationPatches(before, [change]);
  if (!('authored' in applied)) return [];
  const stood = new Set(appQualityFindings(before).map(keyOf));
  return appQualityFindings(applied.authored as Design).filter(
    (one) => !stood.has(keyOf(one)),
  );
}

/** The bar as it is told to the assistant before it drafts anything. */
export const APP_QUALITY_RULES: readonly string[] = [
  `Make screens a person can read at a glance. A new record asks at most ${String(APP_QUALITY_LIMITS.boxes)} things that must be filled in; the rest is optional, starts by itself or comes from a linked record. Never ask one amount once for each currency: the record has one currency.`,
  `Names are short and plain, as the person says them: at most ${String(APP_QUALITY_LIMITS.labelLetters)} letters for a box, ${String(APP_QUALITY_LIMITS.chipLetters)} for a stage or a view, ${String(APP_QUALITY_LIMITS.buttonLetters)} for a button. No computer words, no IDs, no underscores. At most ${String(APP_QUALITY_LIMITS.stages)} stages.`,
  'Give every new record type the word for one of them in one (“Rental order” for “Rental orders”), so that its button says what it makes.',
];
