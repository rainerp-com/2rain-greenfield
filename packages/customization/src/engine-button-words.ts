/**
 * BUTTON-ACTS-1: what the approver reads of a button that starts an engine's
 * action. All of it comes from the entry of the catalogue and from the button;
 * nothing here knows an engine.
 */
import type { LayoutDefinition } from '../../canonical-model/src/layout.js';
import type { PopupRevision } from '../../canonical-model/src/popup-actions.js';
import {
  buttonPlace,
  flatAsks,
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
};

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
  const asks = revision.inputs.map(({ binding, source, label, asked: may }) => {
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
      ? name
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
      PLACES[buttonPlace(revision)] ?? '',
    ]
      .filter(Boolean)
      .join(' '),
    ...(words?.title ? [`Its page is headed “${words.title.text}”.`] : []),
    ...(words?.yes ? [`The yes reads “${words.yes.text}”.`] : []),
    asks.length
      ? `It asks for: ${asks.join('; ')}.`
      : 'It asks for nothing more.',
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
  ];
}
