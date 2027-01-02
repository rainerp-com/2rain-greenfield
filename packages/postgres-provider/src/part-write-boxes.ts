/** PARTS-2. A box belongs to the part as the switch last wrote it, even on
 * a step back to a release made before the part. No caller supplies a filler. */
import type { PoolClient } from 'pg';
import { boxId, type BoxAway } from '../../canonical-model/src/parts-away.js';
import {
  NumericFillKind,
  type AbsentInput,
} from '../../canonical-model/src/parts-away-schema.js';
import {
  partsForWrite,
  type PartThings,
} from '../../runtime/src/part-reads.js';
import {
  PartBusyError,
  partPressNow,
  pressesAround,
} from '../../runtime/src/part-press.js';
import type { RegisteredOperationInputContract } from '../../runtime/src/semantic-operation-gateway.js';
import { fieldLabel, linkLabel } from './page-labels.js';

interface Stored {
  readonly boxes: ReadonlyMap<string, BoxAway>;
  readonly finishes: ReadonlySet<string>;
}
const stored = new WeakMap<PartThings, Stored>();
/** Bound to the object loaded with the release. None of this is serialized
 * with the view or sent to a page, program or assistant. */
export function keepPartBoxes(
  part: PartThings,
  boxes: readonly BoxAway[],
  finishes: readonly string[],
): void {
  const byId = new Map(boxes.map((box) => [boxId(box), box]));
  if (
    byId.size !== boxes.length ||
    byId.size !== part.boxes.length ||
    part.boxes.some((id) => !byId.has(id))
  )
    throw new Error('The part does not say how each of its boxes is written');
  stored.set(part, { boxes: byId, finishes: new Set(finishes) });
}

/** Ending means there for an edit, and for what the finishing press makes.
 * A box on a shared record needs an answer in one of the person's companies.
 * A pair that both have to be there must meet in that same company. */
export function partBoxesAway(
  entityId: string,
  company: string | null,
  contract: RegisteredOperationInputContract,
  writes: 'new' | 'edit',
): readonly AbsentInput[] {
  const press = partPressNow();
  if (!press || press.answered) return [];
  const states = partsForWrite(press.view);
  if (!states) return [];
  const { things, rows, mine } = states;
  const acts = pressesAround(press).flatMap(({ acts, because }) => [
    ...acts,
    ...because,
  ]);
  const candidates = company
    ? [company]
    : (mine ?? [...new Set(rows.map(({ company }) => company))]);
  const there = new Map<string, Set<string>>();
  for (const row of rows) {
    const current = there.get(row.company.toLowerCase()) ?? new Set<string>();
    const part = things.find(({ partId }) => partId === row.part);
    if (
      row.state === 'there' ||
      (row.state === 'ending' &&
        (writes === 'edit' ||
          (part && acts.some((act) => stored.get(part)?.finishes.has(act)))))
    )
      current.add(row.part);
    there.set(row.company.toLowerCase(), current);
  }
  const of = new Map<string, PartThings[]>();
  for (const part of things)
    for (const id of part.boxes) {
      const all = of.get(id) ?? [];
      all.push(part);
      of.set(id, all);
    }
  const fields = new Map(
    contract.fields.map((field) => [field.fieldId, field]),
  );
  const absent: AbsentInput[] = [];
  for (const [id, parts] of of) {
    const first = parts[0]!;
    const box = stored.get(first)?.boxes.get(id);
    if (!box) throw new PartBusyError();
    if (box.entityId !== entityId) continue;
    const rule = first.sharedBoxes?.[id];
    if (rule?.or && !things.some(({ partId }) => partId === rule.or)) continue;
    if (
      candidates.some((one) => {
        const has = ({ partId }: PartThings) =>
          there.get(one.toLowerCase())?.has(partId) ?? false;
        return rule?.and ? parts.every(has) : parts.some(has);
      })
    )
      continue;
    const part = first.label;
    if ('relationId' in box) {
      absent.push({
        part,
        relationId: id,
        label: linkLabel(press.view, entityId, id),
      });
      continue;
    }
    const field = fields.get(id);
    const numeric = NumericFillKind.safeParse(field?.fieldKind);
    absent.push({
      fieldId: id,
      part,
      label: fieldLabel(press.view, id) ?? part,
      classification: field?.classification ?? 'INTERNAL',
      ...(box.fill && { fill: box.fill }),
      ...(box.fill && numeric.success && { numericKind: numeric.data }),
    });
  }
  return absent;
}

/** Behind the write fence. A number that moved after input was read makes
 * the whole press retry. An empty answer never means the part is there. */
export async function requireBoxesCurrent(
  client: PoolClient,
  view: object,
): Promise<void> {
  const states = partsForWrite(view);
  if (!states?.things.some(({ boxes }) => boxes.length)) return;
  const { rows } = await client.query<{ seen: string }>(
    'SELECT seen::text AS seen FROM platform.part_reads($1::text[])',
    [states.things.map(({ partId }) => partId)],
  );
  if (rows.length !== 1 || rows[0]?.seen !== states.seen)
    throw new PartBusyError();
}
