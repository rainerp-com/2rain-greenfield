/**
 * CLOSE-LIST-1: the design of a company that puts "ready before" on a step, in
 * Customize. "Kiln firings" and "Kiln chores" are record types no line of the
 * program knows: a chore names a firing, somebody who has it and a day, and is
 * open until it is done. Nothing here starts a database.
 */
import assert from 'node:assert/strict';

import { NS, type Json } from './monthly-books-designs.js';

export const FIRING = 'custom_kiln_firing';
export const CHORE = 'custom_kiln_chore';
export const kilnTypes = (): Json[] => [
  {
    kind: 'addRecordType',
    label: 'Kiln firing',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'declareLifecycle',
    entity: `${NS}:entity.${FIRING}`,
    initial: 'Cold',
    states: [{ label: 'Cold' }, { label: 'Fired' }],
    transitions: [{ from: 'Cold', to: 'Fired', label: 'Fire' }],
  },
  {
    kind: 'addRecordType',
    label: 'Kiln chore',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Has it', type: 'text', required: false },
      { label: 'Until', type: 'date', required: false },
    ],
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.${CHORE}`,
    label: 'Firing',
    target: `${NS}:entity.${FIRING}`,
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: `${NS}:entity.${CHORE}`,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ from: 'Open', to: 'Done', label: 'Do' }],
  },
];
export const choreList = `${NS}:surface.${CHORE}_list`;
export const choreColumn = (local: string) =>
  `${NS}:list_column.${CHORE}_list_${local}`;
export const notDoneYet: Json = {
  kind: 'saveListView',
  surface: choreList,
  label: 'Not done yet',
  columns: [choreColumn('name')],
  sort: [],
  filters: [
    { field: `${NS}:derived_state_field.machine.${CHORE}`, value: 'Open' },
  ],
};
/** The tab of a design by its words. */
export function tabOf(authored: Json, surfaceId: string, label: string) {
  const surface = (authored.surfaces as Json[]).find(
    (one) => one.surfaceId === surfaceId,
  );
  const view = (
    surface?.list as { views: { viewId: string; label: string }[] } | undefined
  )?.views.find((one) => one.label === label);
  assert.ok(view, `${surfaceId} has no tab ${label}`);
  return view.viewId;
}
export const readyBefore = (
  press: string,
  list: string,
  view: string | undefined,
  more: Json = {},
): Json => ({
  kind: 'declareReadyBefore',
  step: `${NS}:operation.${press}`,
  list,
  ...(view && { view }),
  ...more,
});
