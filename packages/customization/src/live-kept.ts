/**
 * CHANGE-VALUES-1. An earlier calculation, starting value or create button
 * may end by itself. The field or the pair of record types has to survive.
 * The check runs on the designs after replay. The change cannot silently
 * uncover an earlier rule on the same field, or switch to another button.
 */
import {
  costsOf,
  roleReadsOf,
  roleSees,
} from '../../canonical-model/src/role-reads.js';
import type { Json } from './apply/shared.js';
import type { KeptAtEnd } from './taken-off.js';

const rows = (design: Json, key: string) =>
  (design[key] ?? []) as readonly Json[];
const active = (row: Json) => row.lifecycle !== 'retired';
const has = (design: Json, entity: unknown) =>
  rows(design, 'entities').some(
    (one) => one.entityId === entity && active(one),
  );
const target = (rule: Json) => (rule.target ?? {}) as Json;

function fieldOn(design: Json, entity: string, field: string) {
  return rows(design, 'fields').find(
    (one) =>
      one.fieldId === field &&
      (one.entity as Json | undefined)?.targetId === entity &&
      active(one) &&
      !one.numbering,
  );
}

export function keptAsPromised(
  kept: KeptAtEnd,
  live: Json,
  next: Json,
): boolean {
  const { table, entity } = kept;
  if (![live, next].every((d) => has(d, entity))) return false;
  if (kept.table === 'documentGenerations') {
    const isThis = (b: Json) => b.operationId === kept.operation;
    const before = rows(live, table).filter(isThis);
    const button = before[0];
    const stillLinked = (d: Json) =>
      rows(d, 'relations').some(
        (r) =>
          r.relationId === kept.link &&
          active(r) &&
          (r.sourceEntity as Json | undefined)?.targetId === kept.made &&
          (r.targetEntity as Json | undefined)?.targetId === entity,
      );
    if (
      before.length !== 1 ||
      !button ||
      button.sourceEntityId !== entity ||
      target(button).kind !== 'create' ||
      target(button).entityId !== kept.made ||
      target(button).backLinkRelationId !== kept.link ||
      [
        'lines',
        'moreLines',
        'ownLine',
        'perLine',
        'perLinked',
        'mark',
        'stampFieldIds',
        'files',
      ].some((key) => target(button)[key] !== undefined)
    )
      return false;
    return (
      [live, next].every((d) => has(d, kept.made) && stillLinked(d)) &&
      !rows(next, table).some(isThis) &&
      !rows(next, 'operations').some((op) => isThis(op) && active(op))
    );
  }
  const field = kept.field;
  if (![live, next].every((d) => fieldOn(d, entity, field))) return false;
  const onField = (row: Json) => row.fieldId === field;
  const before = rows(live, table).filter(onField);
  const rule = before[0];
  if (before.length !== 1 || !rule || rule.entityId !== entity) return false;
  if (table === 'derivedDecimals') {
    if (rule.keepsSaved !== true || rule.pricing !== undefined) return false;
  } else if (
    rule.kind !== 'start' ||
    !rule.relationId ||
    rule.prices ||
    rule.remembers
  )
    return false;
  // A calculation can have taken the pen away from a buying list.
  // Its return would fill a value on the person's behalf.
  if (
    rows(next, 'surfaces').some(
      (page) =>
        ((page.list as Json | undefined)?.ordersInto as Json | undefined)
          ?.amount === field,
    )
  )
    return false;
  return ![
    'derivedDecimals',
    'resolvedValues',
    'createOnlyFields',
    'rollups',
  ].some((name) => rows(next, name).some(onField));
}

/** CHANGE-RULE-THEN-1. An issued paper and a posted document keep what their
 * amounts were worked out from, and only the calculation says what that is.
 * (What a posting rule booked is held by the release that booked it, 0560.)
 * So a calculation behind such an amount stays, also where another
 * calculation stands between the two. */
export function documentsReadIt(kept: KeptAtEnd, next: Json): boolean {
  if (kept.table !== 'derivedDecimals') return false;
  const names = (value: unknown, ids: ReadonlySet<string>) => {
    const text = JSON.stringify(value ?? null);
    return [...ids].some((id) => text.includes(JSON.stringify(id)));
  };
  const made = new Set([kept.field]);
  const worked = [
    ...['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((table) =>
      rows(next, table).map(({ fieldId, ...from }) => ({
        to: [String(fieldId)],
        from: from as unknown,
      })),
    ),
    ...rows(next, 'logicBlocks')
      .flatMap((block) => (block.uses ?? []) as readonly Json[])
      .map((use) => ({
        to: ((use.sets ?? []) as readonly Json[]).map((set) =>
          String(set.fieldId),
        ),
        from: use.inputs,
      })),
  ];
  for (let size = 0; size !== made.size;) {
    size = made.size;
    for (const { to, from } of worked)
      if (names(from, made)) for (const id of to) made.add(id);
  }
  return [
    ...rows(next, 'openItems'),
    ...rows(next, 'documentTaxes'),
    ...rows(next, 'operations')
      .filter(active)
      .flatMap(({ documentPosting, openItem }) => [documentPosting, openItem]),
  ].some((declared) => names(declared, made));
}

/** A saved answer can tell a hidden input long after its rule is gone.
 * Compare what is actually withheld, including through other record types.
 * Comparing only the fields ticked by the owner misses calculated values. */
export function remainsHidden(
  kept: KeptAtEnd,
  live: Json,
  next: Json,
): boolean {
  if (kept.table === 'documentGenerations') return true;
  const { field } = kept;
  if (costsOf(live).has(field) && !costsOf(next).has(field)) return false;
  const roles = new Set(roleReadsOf(live).map(({ roleKey }) => roleKey));
  for (const role of roles) {
    if (
      roleSees(live, role).hidden.has(field) &&
      !roleSees(next, role).hidden.has(field)
    )
      return false;
  }
  return true;
}

/** Tell only what the resulting design actually stops doing. */
export function keptWords(
  live: Json,
  next: Json,
  name: (entity: string) => string,
): string[] {
  const words: string[] = [];
  for (const table of ['derivedDecimals', 'resolvedValues'] as const) {
    const standing = new Set(rows(next, table).map((rule) => rule.fieldId));
    for (const rule of rows(live, table)) {
      if (standing.has(rule.fieldId)) continue;
      const entity = String(rule.entityId);
      const field = String(rule.fieldId);
      if (!keptAsPromised({ table, entity, field }, live, next)) continue;
      const label = String(fieldOn(next, entity, field)!.label);
      words.push(
        table === 'derivedDecimals'
          ? `“${label}” on ${name(entity)} keeps its last calculated value. Changing the other fields no longer recalculates it. Anyone allowed to edit this field can enter a value.`
          : `“${label}” on ${name(entity)} keeps its saved value. New records no longer take it from the linked record.`,
      );
    }
  }
  const buttons = new Set(
    rows(next, 'documentGenerations').map((button) => button.operationId),
  );
  for (const button of rows(live, 'documentGenerations')) {
    if (buttons.has(button.operationId)) continue;
    if (target(button).kind !== 'create' || !target(button).backLinkRelationId)
      continue;
    const entity = String(button.sourceEntityId);
    const made = String(target(button).entityId);
    if (
      keptAsPromised(
        {
          table: 'documentGenerations',
          entity,
          made,
          link: String(target(button).backLinkRelationId),
          operation: String(button.operationId),
        },
        live,
        next,
      )
    )
      words.push(
        `“${String(button.label)}” is removed from ${name(entity)}. Existing ${name(made)} records, including drafts, keep their values and links.`,
      );
  }
  return words;
}
