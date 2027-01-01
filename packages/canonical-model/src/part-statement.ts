/**
 * PARTS-2. The entry of one company or one item that goes into the approved
 * design. The database reads it there, so no caller can supply a second list
 * of acts, grant a finishing act, or change what a box is filled with.
 */
import { orderedPart } from './part-order.js';
import { canonicalize } from './canonicalize.js';
import { enginePart, type EnginePart } from './engine-parts.js';
import { engineSourceIndex } from './engine-sources.js';
import type { BoxAway, PartAway, PartAwayProblem } from './parts-away.js';
import { active, rows, target } from './record-fact.js';

export interface PartStatement {
  readonly width?: 'design' | 'company' | 'item' | undefined;
  readonly acts?: readonly string[] | undefined;
  readonly finishes?: readonly string[] | undefined;
  readonly reads?: readonly string[] | undefined;
  readonly pages?: readonly string[] | undefined;
  readonly stops?: readonly string[] | undefined;
  readonly open?: string | undefined;
  readonly answers?: EnginePart['answers'];
}

export function statementOf(design: unknown, part: EnginePart): PartStatement {
  const {
    width,
    acts = [],
    finishes = [],
    lists = [],
    stops = [],
    open,
    answers,
  } = part;
  if (!width || width === 'design') return {};
  const pages = part.pages?.(design) ?? [];
  const statements = part.statements?.(design) ?? [];
  // A page over records cannot leave its read available through a file or
  // an assistant when the page itself is gone.
  const queries = rows(design, 'surfaces').flatMap((one) => {
    if (!pages.includes(String(one.surfaceId))) return [];
    const read = target(one.dataSource);
    return read ? [read] : [];
  });
  const reads = [...new Set([...lists, ...statements, ...queries])];
  return {
    width,
    ...(acts.length && { acts: [...acts] }),
    ...(finishes.length && { finishes: [...finishes] }),
    ...(reads.length && { reads }),
    ...(pages.length && { pages: [...pages] }),
    ...(stops.length && { stops: [...stops] }),
    ...(open && { open }),
    ...(answers && { answers: { ...answers } }),
  };
}

type Describe = (design: unknown, part: EnginePart) => PartAway;
const fieldOrLink = (box: BoxAway) =>
  'fieldId' in box ? box.fieldId : box.relationId;
const shared = (box: BoxAway) => box.and !== undefined || box.or !== undefined;
const paired = (box: BoxAway) => box.and ?? box.or;

function sameBox(box: BoxAway, other: BoxAway) {
  const value = (one: BoxAway) =>
    canonicalize(
      Object.fromEntries(
        Object.entries(one).filter(([key]) => key !== 'and' && key !== 'or'),
      ),
    );
  return value(box) === value(other);
}
function readsFromAnother(design: unknown, id: string) {
  const names = (value: unknown): boolean =>
    value === id ||
    (value !== null &&
      typeof value === 'object' &&
      Object.values(value).some(names));
  return rows(design, 'fields').some(
    (field) => active(field) && field.fieldId !== id && names(field),
  );
}

/** Validate the registration and the lowered statement together. A plain
 * PARTS-1 entry is historical design data and still needs no current
 * registration. An extended entry is checked against its engine. */
export function statementProblem(
  design: unknown,
  all: readonly PartAway[],
  describe: Describe,
  needed: (id: string) => boolean,
): PartAwayProblem | null {
  const declared = new Map(all.map((part) => [part.partId, part]));
  const catalogue = engineSourceIndex(design);
  const here = (section: string, key: string, id: string) =>
    rows(design, section).some((row) => active(row) && row[key] === id);
  const known = new Map<EnginePart, PartAway>();
  const of = (part: EnginePart) => {
    if (!known.has(part)) known.set(part, describe(design, part));
    return known.get(part)!;
  };
  for (const written of all) {
    const entry = orderedPart(written);
    const { partId, label, boxes, width = 'design' } = entry;
    const part = enginePart(partId);
    const beyond = Object.keys(entry).some(
      (key) => !['partId', 'label', 'boxes', 'choices'].includes(key),
    );
    const plain = !beyond && !boxes.some(shared);
    if (plain && !part) continue;
    const refuse = (why: string, subject = partId): PartAwayProblem => ({
      subject,
      rule: `“${label}” cannot be set up: ${why}.`,
    });
    if (!part || width !== (part.width ?? 'design'))
      return refuse('its engine does not offer it at this scope');
    try {
      // A shared field cannot be made unconditional by stripping both
      // names. Older unpaired design-wide entries remain self-contained.
      if (
        plain &&
        width === 'design' &&
        !part
          .boxes?.(design)
          .some((box) => box.and !== undefined || box.or !== undefined)
      )
        continue;
      const expected = orderedPart(
        entry.width === 'design' ? { ...of(part), width } : of(part),
      );
      if (canonicalize(entry) !== canonicalize(expected))
        return refuse('what it includes differs from what its engine offers');
      const seen = new Set<string>();
      for (const box of boxes) {
        const id = fieldOrLink(box);
        if (seen.has(id)) return refuse('a box is named twice', id);
        seen.add(id);
        const partner = paired(box);
        if (partner !== undefined) {
          const other = enginePart(partner);
          if (!other || partner === partId || (box.and && box.or))
            return refuse('a shared box must name one other part', id);
          const match = of(other).boxes.filter(
            (one) => fieldOrLink(one) === id,
          );
          const back = match[0];
          if (
            match.length !== 1 ||
            !back ||
            (box.and ? back.and : back.or) !== partId ||
            (back.and && back.or) ||
            !sameBox(box, back)
          )
            return refuse(
              'both parts must agree on the box and its fixed value',
              id,
            );
          if (box.or && (other.width ?? 'design') !== width)
            return refuse('alternatives must apply at the same scope', id);
          const also = declared.get(partner);
          if (
            also &&
            !also.boxes.some(
              (one) => fieldOrLink(one) === id && paired(one) === partId,
            )
          )
            return refuse('the other part leaves out this shared box', id);
        }
        if (width === 'design') continue;
        const owned = rows(design, 'entities').some(
          (entity) =>
            entity.entityId === box.entityId &&
            active(entity) &&
            entity.companyOwnership === 'entityOwned',
        );
        // The calculation and the checks of a save remain in the live
        // design. Neither may read or set a box hidden in one company.
        if (owned && (readsFromAnother(design, id) || needed(id)))
          return refuse(
            'a calculation or another part of the design still needs this company box',
            id,
          );
        if (!owned) {
          const own = part
            .boxes?.(design)
            .find(
              (one) => ('fieldId' in one ? one.fieldId : one.relationId) === id,
            );
          if (own?.readByEngine || readsFromAnother(design, id) || needed(id))
            return refuse(
              'a shared value is read without asking which company has the part',
              id,
            );
        }
      }
      if (width === 'design') continue;
      // A choice has no row in part_things. Do not let a company-wide
      // declaration turn an unguarded choice into an apparent restriction.
      if (entry.choices.length)
        return refuse('individual answers still need the whole design');
      for (const act of entry.acts ?? []) {
        if (
          act.includes(':operation.') &&
          !here('operations', 'operationId', act)
        )
          return refuse('there is no such act here', act);
      }
      for (const page of entry.pages ?? [])
        if (!here('surfaces', 'surfaceId', page))
          return refuse('there is no such page here', page);
      for (const read of entry.reads ?? []) {
        if (
          part.lists?.includes(read)
            ? !catalogue.of(read)?.ready?.length
            : !here('queries', 'queryId', read)
        )
          return refuse('there is no such list or query here', read);
      }
      if (entry.open && catalogue.of(entry.open)?.speaksOf !== 'now')
        return refuse('no source lists what is open now', entry.open);
    } catch {
      return refuse('its engine could not describe it in this design');
    }
  }
  return null;
}
