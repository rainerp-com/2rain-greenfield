import {
  recordCopiesOf,
  recordCopyProblem,
  type RecordCopy,
} from '../../../canonical-model/src/record-copy.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { copyEngineButtons } from './engine-buttons.js';
import { type Json, type Outcome, list, refusal, slug } from './shared.js';

/** The ID of a new copy: its type and its first name, and a number where that
 * is taken. Replayed on the same copies it is the same. */
const newId = (entityId: string, name: string, taken: ReadonlySet<string>) => {
  const base = `${entityId.replace(':entity.', ':copy.').slice(0, 120)}_${slug(name)}`;
  for (let at = 1; ; at += 1) {
    const id = at === 1 ? base : `${base}_${String(at)}`;
    if (!taken.has(id)) return id;
  }
};
const same = (a: RecordCopy, b: RecordCopy) => {
  const plain = ({ along, ...rest }: RecordCopy) =>
    JSON.stringify([[...along].sort(), Object.entries(rest).sort()]);
  return plain(a) === plain(b);
};

/** COPY-RECORD-1: one entry in `recordCopies`, written, changed or taken off,
 * and the button that was written into the change when it was drafted. No
 * permission, action, field or stored value is written. */
export function applyRecordCopy(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareRecordCopy' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_RECORD_COPY_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (!entity)
    return refuse(`Choose a record type that is in use (${patch.entity}).`);
  const type = String(entity.label);
  const all = recordCopiesOf(authored);
  const own = all.filter((one) => one.entityId === patch.entity);
  const now = own.find((one) => one.id === patch.copy);
  if (patch.copy !== undefined && !now)
    return refuse(`“${type}” has no such copy (${patch.copy}).`);
  const keep = (next: readonly RecordCopy[]) => {
    if (next.length) authored.recordCopies = next as unknown as Json[];
    else delete authored.recordCopies;
  };
  if (patch.off) {
    if (!now) return refuse(`Say which copy of “${type}” to take off.`);
    keep(all.filter((one) => one !== now));
    return null;
  }
  const { name, along, starts, backLink, asksLink, asksField } = patch;
  if (name === undefined || along === undefined || starts === undefined)
    return refuse(
      'A copy has a name, says what goes along, and whether prices are as they were or as they are today.',
    );
  if (
    own.some(
      (one) =>
        one !== now && one.label.toLowerCase() === name.trim().toLowerCase(),
    )
  )
    return refuse(`“${type}” has a copy called “${name.trim()}” already.`);
  const next: RecordCopy = {
    id: now?.id ?? newId(patch.entity, name, new Set(all.map((one) => one.id))),
    entityId: patch.entity,
    label: name.trim(),
    along: [...new Set(along)],
    starts,
    ...(backLink && { backLink }),
    ...(asksLink && { asksLink }),
    ...(asksField && { asksField }),
  };
  const why = recordCopyProblem(authored, next);
  if (why) return refuse(why);
  if (now && same(now, next))
    return refuse(`“${now.label}” of “${type}” is set up like this already.`);
  keep(now ? all.map((one) => (one === now ? next : one)) : [...all, next]);
  copyEngineButtons(authored, patch.buttons);
  return null;
}
