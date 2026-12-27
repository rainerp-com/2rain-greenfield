/**
 * BUTTON-ACTS-1: what the approver reads of a button that starts an engine's
 * action. All of it comes from the entry of the catalogue and from the button;
 * nothing here knows an engine.
 */
import type { LayoutDefinition } from '../../canonical-model/src/layout.js';
import {
  boundPopupOption,
  popupOptions,
  type PopupRevision,
} from '../../canonical-model/src/popup-actions.js';
import {
  ENGINE_ACTIONS,
  type EngineActionPlace,
} from '../../canonical-model/src/step-catalog.js';

type Row = Readonly<Record<string, unknown>>;

const PLACES: Readonly<Record<EngineActionPlace, string>> = {
  record: 'It stands on the page and acts on the record shown.',
  line: 'It stands on the page of a line and beside each line of its record, and acts on that line.',
  timeEntry:
    'It stands beside each time entry of the record and acts on that entry.',
  list: 'It stands above the list and acts on its records.',
};

export function engineButtonSentences(
  definition: LayoutDefinition,
  surface: Row,
  revision: PopupRevision,
): string[] {
  if (revision.target.kind !== 'engineAction') return [];
  const { action, operationId } = revision.target;
  const entry = ENGINE_ACTIONS[action];
  const option = boundPopupOption(popupOptions(definition, surface), revision);
  const operation = definition.operations?.find(
    (one) => one.operationId === operationId,
  );
  const permissionId = (operation?.permission as Row | undefined)?.targetId;
  const permission = (
    (definition as { permissions?: readonly Row[] }).permissions ?? []
  ).find((one) => one.permissionId === permissionId);
  const asks = revision.inputs.map(({ binding, source, label }) => {
    const words =
      label?.text ??
      option?.fields.find(({ id }) => id === binding)?.label ??
      binding;
    return source.kind === 'constant'
      ? `“${words}” is always “${source.value}”`
      : `“${words}”`;
  });
  return [
    `${entry.does} ${PLACES[entry.on]}`,
    asks.length
      ? `It asks for: ${asks.join(', ')}.`
      : 'It asks for nothing more.',
    `Before the yes the person reads ${entry.reads.join(', ')}. ${entry.again} ${entry.undo}`,
    `The button gives nobody a right. Only who holds “${String(permission?.label ?? permissionId)}” sees it and can use it, and that is asked again at the press.`,
  ];
}
