import {
  besideFields,
  besideLinks,
  newBesideOf,
} from '../../../canonical-model/src/new-beside.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** NEW-BESIDE-1: one entry in `newBeside`, written, changed or taken off. No
 * permission, action, field or stored value is written. */
export function applyNewBeside(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareNewBeside' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_NEW_BESIDE_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (!entity || entity.lifecycle === 'retired')
    return refuse(`Choose a record type that is in use (${patch.entity}).`);
  const type = String(entity.label);
  const all = newBesideOf(authored);
  const now = all.find((one) => one.entityId === patch.entity);
  const others = all.filter((one) => one !== now);
  const write = (next: readonly object[]) => {
    if (next.length) authored.newBeside = next as never;
    else delete authored.newBeside;
    return null;
  };
  // What a form still sends beside "no" says nothing any more.
  if (patch.where === 'nowhere')
    return now
      ? write(others)
      : refuse(`“${type}” cannot be added from other forms already.`);
  const fields = besideFields(authored, patch.entity);
  if (!fields)
    return refuse(
      `“${type}” cannot be added from other forms: people do not add one on a form of its own.`,
    );
  const links = besideLinks(authored, patch.entity);
  if (!links.length)
    return refuse(
      `No form links to “${type}” yet, so there is nowhere to add one from.`,
    );
  const lost = (patch.asks ?? []).find(
    (id) => !fields.some((field) => field.id === id),
  );
  if (lost)
    return refuse(
      `The form of “${type}” does not ask for this field (${lost}).`,
    );
  const at = patch.where === 'chosen' ? (patch.at ?? []) : null;
  if (at && !at.length)
    return refuse(`Tick at least one link where “${type}” can be added.`);
  const astray = at?.find((id) => !links.some((link) => link.id === id));
  if (astray)
    return refuse(`This link does not lead to “${type}” (${astray}).`);
  const next = {
    entityId: patch.entity,
    asks: [...new Set(patch.asks ?? [])].sort(),
    ...(at && { at: [...new Set(at)].sort() }),
  };
  if (now && JSON.stringify(now) === JSON.stringify(next))
    return refuse(
      `“${type}” can be added from other forms in this way already.`,
    );
  return write([...others, next]);
}
