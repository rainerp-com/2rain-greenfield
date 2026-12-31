/**
 * BUTTON-ACTS-1: what the approver reads of a button that starts an engine's
 * action. All of it comes from the entry of the catalogue and from the button;
 * nothing here knows an engine.
 */
import { conditionWords } from '../../canonical-model/src/condition.js';
import { listConditionValues } from '../../canonical-model/src/list-conditions.js';
import type { LayoutDefinition } from '../../canonical-model/src/layout.js';
import type { PopupRevision } from '../../canonical-model/src/popup-actions.js';
import {
  buttonPlace,
  flatAsks,
  PickLists,
  stepAskId,
} from '../../canonical-model/src/popup-actions.js';
import {
  buttonEntry,
  stepEffects,
} from '../../canonical-model/src/step-catalog.js';

type Row = Readonly<Record<string, unknown>>;

const PLACES: Readonly<Record<string, string>> = {
  record: 'It stands on the page and acts on the record shown.',
  line: 'It stands on the page of a line and beside each line of its record, and acts on that line.',
  row: 'It stands beside each row and acts on that row.',
  list: 'It stands above the list and acts on its records.',
  everyPage: 'It stands on every page.',
};

/** SCAN-1: when a scan starts this button, for whoever approves it. */
export function scanStartSentences(
  definition: LayoutDefinition,
  { scan, surface, target, inputs }: PopupRevision,
): string[] {
  if (!scan) return [];
  const press =
    'The scan only opens it: whatever it writes still waits for one press, by a person who may do it.';
  if (scan.on === 'page') {
    const asked =
      target.kind === 'engineAction' &&
      flatAsks(buttonEntry(target.action)?.button.asks ?? []).find(
        ({ path }) => stepAskId(surface, ...path) === scan.fills,
      )?.ask.label;
    const label =
      inputs.find(({ binding }) => binding === scan.fills)?.label?.text ??
      (asked || scan.fills);
    return [
      `A scan on this page starts it, with what was scanned as “${label}”. ${press}`,
    ];
  }
  const page = definition.surfaces.find((one) => one.surfaceId === surface);
  const entity = (
    definition.queries.find(
      ({ queryId }) =>
        queryId ===
        (page?.dataSource as { targetId?: string } | undefined)?.targetId,
    )?.sourceEntity as { targetId?: string } | undefined
  )?.targetId;
  const where = [
    ...(scan.at.includes('anyPage')
      ? ['is scanned on a page that is not being filled in']
      : []),
    ...(scan.at.includes('link')
      ? ['is opened by a tag or a QR code with our address']
      : []),
  ].join(', or ');
  return [
    `It starts when a record of this page ${where}${scan.when ? `, only where ${conditionWords(scan.when.where, entity ? listConditionValues(definition as never, entity, []) : [])}` : ''}. ${press}`,
  ];
}

type From = NonNullable<PopupRevision['inputs'][number]['from']>;
/** BOOKS-EASE-1: what a question is picked from, for whoever approves it. */
function pickedWords(lists: PickLists, from: From): string {
  const list = lists.of(from.sourceId);
  const nameOf = (
    all: readonly { readonly id: string; readonly label: string }[] = [],
    id: string,
  ) => all.find((one) => one.id === id)?.label ?? id;
  return `picked by “${nameOf(list?.answers, from.columnId)}” from the list “${list?.label ?? from.sourceId}”${from.beside ? `, with “${nameOf(list?.beside, from.beside)}” beside it` : ''}: only what the person may see on it, and nothing else, is taken`;
}
/** Buttons whose question is picked from a list or a column that this change
 * takes away: nobody can answer it then, so whoever approves reads its name. */
export function lostPickSentences(
  before: LayoutDefinition,
  after: LayoutDefinition,
): string[] {
  const asking = after.surfaces.flatMap((surface) =>
    surface.lifecycle === 'retired'
      ? []
      : ((surface.popupActions ?? []) as readonly PopupRevision[]).flatMap(
          ({ status, label, inputs, target }) =>
            status !== 'active' || target.kind !== 'engineAction'
              ? []
              : inputs.flatMap(({ from, binding, label: own }) =>
                  from
                    ? [{ surface, from, button: label.text, binding, own }]
                    : [],
                ),
        ),
  );
  if (!asking.length) return [];
  const [was, is] = [new PickLists(before), new PickLists(after)];
  const there = (lists: PickLists, { sourceId, columnId, beside }: From) => {
    const list = lists.of(sourceId);
    return {
      answer: list?.answers.some(({ id }) => id === columnId) === true,
      beside: !beside || list?.beside.some(({ id }) => id === beside) === true,
    };
  };
  return asking.flatMap(({ surface, from, button, binding, own }) => {
    const [then, now] = [there(was, from), there(is, from)];
    const name = `The button "${button}" on ${String(surface.label)}`;
    const list = was.of(from.sourceId);
    const asked = own?.text ?? binding.slice(binding.lastIndexOf('.') + 1);
    if (then.answer && !now.answer)
      return [
        `${name} asks “${asked}” from the list “${list!.label}”, by “${list!.answers.find(({ id }) => id === from.columnId)!.label}”. This change takes that away: nobody can answer it until the button is changed.`,
      ];
    return then.beside && !now.beside
      ? [
          `${name} shows “${list!.beside.find(({ id }) => id === from.beside)!.label}” beside each choice of “${asked}”. This change takes that away, and the choices stand without it.`,
        ]
      : [];
  });
}

export function engineButtonSentences(
  definition: LayoutDefinition,
  revision: PopupRevision,
): string[] {
  const { target, words } = revision;
  if (target.kind !== 'engineAction') return [];
  const entry = buttonEntry(target.action);
  if (!entry) return [];
  const { button } = entry;
  const asked = new Map(
    flatAsks(button.asks).map(({ path, ask }) => [
      stepAskId(revision.surface, ...path),
      ask.label,
    ]),
  );
  // An action that goes along with another one (“Send by email” with an Issue) is
  // under that one's right, and only that one is in the design.
  const rested = target.operationIds.filter(
    (id) =>
      !target.operationIds.some((other) => id.startsWith(`${other}.`)) ||
      definition.operations?.some((one) => one.operationId === id),
  );
  const rights = rested.map((operationId) => {
    const permissionId = (
      (button.readsOnly
        ? // An act that only reads takes the right of the query it rests on.
          definition.queries.find((one) => one.queryId === operationId)
        : definition.operations?.find((one) => one.operationId === operationId)
      )?.permission as Row | undefined
    )?.targetId;
    const permission = (
      (definition as { permissions?: readonly Row[] }).permissions ?? []
    ).find((one) => one.permissionId === permissionId);
    return `“${String(permission?.label ?? permissionId ?? operationId)}”`;
  });
  const lists = new PickLists(definition);
  const asks = revision.inputs.map((input) => {
    const { binding, source, label, asked: may, from } = input;
    // A reworded question is named by what it really is, too.
    const real = asked.get(binding) ?? binding;
    const name =
      label && label.text !== real ? `“${label.text}” (${real})` : `“${real}”`;
    const value =
      source.kind === 'constant'
        ? `“${source.value}”`
        : source.kind === 'recordField'
          ? `“${String(
              definition.fields.find((f) => f.fieldId === source.fieldId)
                ?.label ?? source.fieldId,
            )}” of the record`
          : null;
    return value === null
      ? `${name}${from ? `, ${pickedWords(lists, from)}` : ''}`
      : may
        ? `${name}, starting with ${value}`
        : `${name} is always ${value}`;
  });
  const undo =
    typeof button.undo === 'string'
      ? button.undo
      : button.undo.entry === entry.kind
        ? 'It is put right by the same button.'
        : `It is undone by “${buttonEntry(button.undo.entry)?.button.label ?? button.undo.entry}”.`;
  return [
    [
      `Behind it is “${button.label}”.`,
      button.does,
      ...stepEffects(entry),
      // An act on nothing of a page only stands there.
      button.on === 'page' && buttonPlace(revision) !== 'everyPage'
        ? 'It stands on this page.'
        : (PLACES[buttonPlace(revision)] ?? ''),
    ]
      .filter(Boolean)
      .join(' '),
    ...(words?.title ? [`Its page is headed “${words.title.text}”.`] : []),
    ...(words?.yes ? [`The yes reads “${words.yes.text}”.`] : []),
    asks.length
      ? `It asks for: ${asks.join('; ')}.`
      : 'It asks for nothing more.',
    ...(button.window
      ? [
          `It asks for no yes. ${button.again} ${undo}`,
          'The button gives nobody a right. Whoever may open a page it stands on sees it and can use it.',
        ]
      : [
          `Before the yes the person reads ${button.reads.join(', ')}. ${button.again} ${undo}`,
          button.ownerOnly
            ? 'The button gives nobody a right. Only an owner of the business sees it and can use it, by their own hand, and that is asked again at the press; never the AI, an automation or a rule.'
            : button.rightsByRow
              ? 'The button gives nobody a right. For each row it asks the right of what that row names, and that is asked again at the press.'
              : !rights.length && button.whoMay
                ? `The button gives nobody a right. Only ${button.whoMay} sees it, and the exact right of what was chosen is asked again at the review and at the yes.`
                : target.needs === 'any'
                  ? `The button gives nobody a right. ${
                      rights.length
                        ? `Only who holds ${[...new Set(rights)].join(' or ')} sees it, and`
                        : 'Who may do it is asked each time it is shown, and'
                    } the exact right of what was chosen is asked again at the review and at the yes.`
                  : `The button gives nobody a right. Only who holds ${[...new Set(rights)].join(' and ')} sees it and can use it, and that is asked again at the press.`,
        ]),
  ];
}
