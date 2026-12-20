import {
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage as NormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  diffSemanticModels,
  type ReleaseDiffEnvelope,
} from '@north-star/compiler';

import {
  CHANGE_SET_EFFECTS,
  changeMemberKindEffects,
  changeMemberTitle,
  type ChangeSetEffect,
} from './change-member.js';
import { renderReleaseDiff, type DiffDefinition } from './render.js';

/**
 * PUBLISH-SET-1: the review of a change set, member by member. The approver
 * still reads (and the approval still binds) the one compiled diff from the
 * live release to the final candidate. Beside it each member gets its own
 * section: what that member changes against the state the members before it
 * left, rendered by the same renderer from the two normalized definitions
 * (never from the patch). Permission, posting, stock and stage effects of
 * every member are listed first, so none can hide in a long diff. Nothing is
 * truncated.
 */
export interface ChangeSetMemberSection {
  readonly memberIndex: number;
  readonly kind: string;
  readonly title: string;
  readonly effects: readonly ChangeSetEffect[];
  /** Entities this member's constructs belong to, for failure attribution. */
  readonly entityIds: readonly string[];
  readonly lines: readonly string[];
}

export interface ChangeSetEffectLine {
  readonly memberIndex: number;
  readonly title: string;
  readonly effect: ChangeSetEffect;
  readonly detail: string;
}

export interface ChangeSetPreview {
  readonly memberCount: number;
  readonly effects: readonly ChangeSetEffectLine[];
  readonly members: readonly ChangeSetMemberSection[];
  readonly text: string;
}

type Json = Record<string, unknown>;

const EFFECT_WORDS: Readonly<Record<ChangeSetEffect, string>> = {
  permission: 'permissions',
  posting: 'postings',
  stock: 'stock',
  lifecycle: 'stages',
};

/** Changed property names that observe each effect in the definition. */
const OBSERVED: Readonly<Record<ChangeSetEffect, RegExp>> = {
  permission: /permission|staffrole|rolekey|grant|narrow/iu,
  posting: /posting|openitem|journal|ledger|tax|settle/iu,
  stock: /stock|itemflow|linefill|inventory/iu,
  // Not the `lifecycle` every construct carries (active or retired).
  lifecycle: /statemachine|transition|approval|linkedstep/iu,
};

/**
 * Builds the preview incrementally: `add` takes the authored package after
 * each member, in member order (the applier's hook), so only the previous
 * member's normalized state is held, never all of them.
 */
export function changeSetPreviewBuilder(
  members: readonly { readonly kind: string }[],
  before: NormalizedApplicationPackage,
): {
  readonly add: (memberIndex: number, authored: Readonly<Json>) => void;
  readonly finish: () => ChangeSetPreview;
} {
  const sections: (ChangeSetMemberSection | undefined)[] = [];
  let previous: State = stateOf(before);
  return {
    add(memberIndex, authored) {
      const member = members[memberIndex]!;
      const title = changeMemberTitle(member);
      let current: State;
      try {
        current = stateOf(
          normalizeApplicationPackage({
            ...authored,
            package: {
              ...(authored.package as Json),
              provenance: (previous.definition.package as unknown as Json)
                .provenance,
            },
          } as never),
        );
      } catch (error) {
        sections[memberIndex] = unshown(memberIndex, member, title, error);
        return;
      }
      sections[memberIndex] = memberSection(
        memberIndex,
        member,
        title,
        previous,
        current,
      );
      previous = current;
    },
    finish() {
      const all = members.map(
        (member, memberIndex) =>
          sections[memberIndex] ??
          unshown(
            memberIndex,
            member,
            changeMemberTitle(member),
            new Error('the member was not applied'),
          ),
      );
      const effects = all.flatMap((section) =>
        section.effects.map((effect) =>
          Object.freeze({
            memberIndex: section.memberIndex,
            title: section.title,
            effect,
            detail: effectDetail(section, effect),
          }),
        ),
      );
      return Object.freeze({
        memberCount: members.length,
        effects: Object.freeze(effects),
        members: Object.freeze(all),
        text: previewText(members.length, effects, all),
      });
    },
  };
}

/** The preview from the state before the set and the state after each member. */
export function previewChangeSet(input: {
  readonly members: readonly { readonly kind: string }[];
  readonly before: NormalizedApplicationPackage;
  readonly after: readonly Readonly<Json>[];
}): ChangeSetPreview {
  const builder = changeSetPreviewBuilder(input.members, input.before);
  input.after.forEach((authored, index) => builder.add(index, authored));
  return builder.finish();
}

interface State {
  readonly definition: NormalizedApplicationPackage;
  /** Each top-level section's JSON, computed once per state. */
  readonly sections: ReadonlyMap<string, string>;
}

function stateOf(definition: NormalizedApplicationPackage): State {
  return {
    definition,
    sections: new Map(
      Object.entries(definition).map(([key, value]) => [
        key,
        JSON.stringify(value),
      ]),
    ),
  };
}

function unshown(
  memberIndex: number,
  member: { readonly kind: string },
  title: string,
  error: unknown,
): ChangeSetMemberSection {
  // The whole-set diff still covers the member; this section says plainly
  // why it has no separate view (never a silent gap). Its kind's effects
  // are still listed at the top.
  const section = Object.freeze({
    memberIndex,
    kind: member.kind,
    title,
    effects: Object.freeze(
      CHANGE_SET_EFFECTS.filter((e) =>
        changeMemberKindEffects(member).includes(e),
      ),
    ),
    entityIds: Object.freeze([]),
    lines: Object.freeze([
      `This change cannot be shown apart from the changes after it (${error instanceof Error ? error.message : String(error)}). The whole-set diff includes it.`,
    ]),
  });
  return section;
}

const details = new WeakMap<
  ChangeSetMemberSection,
  Map<ChangeSetEffect, string>
>();

function effectDetail(
  section: ChangeSetMemberSection,
  effect: ChangeSetEffect,
): string {
  return (
    details.get(section)?.get(effect) ??
    `${EFFECT_WORDS[effect]}, by its kind (${section.kind})`
  );
}

function memberSection(
  memberIndex: number,
  member: { readonly kind: string },
  title: string,
  previous: State,
  current: State,
): ChangeSetMemberSection {
  const from = previous.definition;
  const to = current.definition;
  const packageId = to.package.packageId;
  const changes = diffSemanticModels(from, to).filter(
    (change) => change.subjectId !== packageId,
  );
  const rendered = renderReleaseDiff({
    diff: { changes } as unknown as ReleaseDiffEnvelope,
    from: from as unknown as DiffDefinition,
    to: to as unknown as DiffDefinition,
    storage: [],
  });
  // The renderer closes with the stored-data and roll-back sentences of a
  // whole release; a member section stops before them.
  const end = rendered.lines.indexOf('');
  const lines = end < 0 ? rendered.lines : rendered.lines.slice(0, end);
  const changed = changedSections(previous, current);
  const keys = changedKeys(
    from as unknown as Json,
    to as unknown as Json,
    changed,
  );
  const found = new Map<ChangeSetEffect, string>();
  const permissions = changes.filter((c) =>
    /permission/iu.test(c.constructKind),
  );
  const stages = changes.filter((c) =>
    /state|transition|machine/iu.test(c.constructKind),
  );
  for (const effect of CHANGE_SET_EFFECTS) {
    const counted =
      effect === 'permission' && permissions.length
        ? countSentence(permissions, 'permission')
        : effect === 'lifecycle' && stages.length
          ? countSentence(stages, 'stage rule')
          : null;
    // A counted section is not repeated property by property.
    const named = keys.filter(
      (key) =>
        OBSERVED[effect].test(key) &&
        !(
          counted &&
          (effect === 'permission'
            ? /^permissions(\.|$)/u
            : /^stateMachines(\.|$)/u
          ).test(key)
        ),
    );
    const parts = [
      ...(counted ? [counted] : []),
      ...(named.length ? [`changes ${named.join(', ')}`] : []),
    ];
    if (parts.length) found.set(effect, parts.join('; '));
  }
  for (const effect of changeMemberKindEffects(member))
    if (!found.has(effect))
      found.set(
        effect,
        `${EFFECT_WORDS[effect]}, by its kind (${member.kind})`,
      );
  const effects = CHANGE_SET_EFFECTS.filter((effect) => found.has(effect));
  const section = Object.freeze({
    memberIndex,
    kind: member.kind,
    title,
    effects: Object.freeze(effects),
    entityIds: Object.freeze(
      touchedEntities(
        from as unknown as Json,
        to as unknown as Json,
        changes.map((c) => c.subjectId),
        changed,
      ),
    ),
    lines: Object.freeze([...lines]),
  });
  details.set(section, found);
  return section;
}

function changedSections(previous: State, current: State): string[] {
  return [
    ...new Set([...previous.sections.keys(), ...current.sections.keys()]),
  ].filter((key) => previous.sections.get(key) !== current.sections.get(key));
}

function countSentence(
  changes: readonly { readonly changeKind: string }[],
  noun: string,
): string {
  const by = (kind: string) =>
    changes.filter((change) => change.changeKind === kind).length;
  return (['added', 'changed', 'removed'] as const)
    .filter((kind) => by(kind) > 0)
    .map(
      (kind) =>
        `${String(by(kind))} ${noun}${by(kind) === 1 ? '' : 's'} ${kind}`,
    )
    .join(', ');
}

const ID_KEYS = [
  'entityId',
  'fieldId',
  'operationId',
  'permissionId',
  'relationId',
  'surfaceId',
  'queryId',
  'machineId',
  'id',
] as const;

function idOf(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  for (const key of ID_KEYS) {
    const id = (value as Json)[key];
    if (typeof id === 'string') return id;
  }
  return null;
}

/**
 * The definition's changed places, as "section" or "section.property" names
 * (two levels into keyed rows), so an effect is observed in what the member
 * changed, not only inferred from its kind.
 */
function changedKeys(
  from: Json,
  to: Json,
  sections: readonly string[],
): string[] {
  const out = new Set<string>();
  for (const key of sections) {
    const a = from[key];
    const b = to[key];
    out.add(key);
    if (!Array.isArray(a) && !Array.isArray(b)) {
      if (isObject(a) && isObject(b))
        for (const p of changedProps(a, b)) out.add(`${key}.${p}`);
      continue;
    }
    for (const [before, after] of changedRows(a, b))
      for (const p of changedProps(
        isObject(before) ? before : {},
        isObject(after) ? after : {},
      ))
        out.add(`${key}.${p}`);
  }
  return [...out].sort();
}

/** Keyed rows of two versions of a section that differ (added, removed or changed). */
function changedRows(a: unknown, b: unknown): [unknown, unknown][] {
  const rows = new Map<string, [unknown, unknown]>();
  for (const row of Array.isArray(a) ? a : []) {
    const id = idOf(row);
    if (id) rows.set(id, [row, undefined]);
  }
  for (const row of Array.isArray(b) ? b : []) {
    const id = idOf(row) ?? JSON.stringify(row);
    rows.set(id, [rows.get(id)?.[0], row]);
  }
  return [...rows.values()].filter(
    ([before, after]) =>
      before !== after && JSON.stringify(before) !== JSON.stringify(after),
  );
}

function changedProps(a: Json, b: Json): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (p) => JSON.stringify(a[p]) !== JSON.stringify(b[p]),
  );
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Entity ids the changed constructs and keyed rows belong to. */
function touchedEntities(
  from: Json,
  to: Json,
  subjectIds: readonly string[],
  sections: readonly string[],
): string[] {
  const entities = new Set<string>();
  const entityIds = new Set(
    ((to.entities ?? []) as Json[]).map((e) => String(e.entityId)),
  );
  for (const id of subjectIds) if (entityIds.has(id)) entities.add(id);
  // Every changed row of a changed section (constructs, postings, stock,
  // documents): the entities it names.
  for (const key of sections)
    for (const [before, after] of changedRows(from[key], to[key])) {
      collectEntityRefs(before, entityIds, entities, 0);
      collectEntityRefs(after, entityIds, entities, 0);
    }
  return [...entities].sort();
}

function collectEntityRefs(
  value: unknown,
  entityIds: ReadonlySet<string>,
  into: Set<string>,
  depth: number,
): void {
  if (depth > 3 || typeof value !== 'object' || value === null) return;
  if (Array.isArray(value)) {
    for (const item of value)
      collectEntityRefs(item, entityIds, into, depth + 1);
    return;
  }
  for (const [key, inner] of Object.entries(value as Json)) {
    if (typeof inner === 'string') {
      if (
        (key === 'entityId' || key === 'targetId' || /entity$/iu.test(key)) &&
        entityIds.has(inner)
      )
        into.add(inner);
    } else collectEntityRefs(inner, entityIds, into, depth + 1);
  }
}

function previewText(
  count: number,
  effects: readonly ChangeSetEffectLine[],
  sections: readonly ChangeSetMemberSection[],
): string {
  const lines = [
    `This set publishes ${String(count)} changes together; one refused change refuses them all.`,
    '',
    'Effects to check first:',
  ];
  if (effects.length === 0)
    lines.push(
      '  No change in this set touches permissions, postings, stock or stages.',
    );
  for (const line of effects)
    lines.push(
      `  Change ${String(line.memberIndex + 1)} (${line.title}): ${EFFECT_WORDS[line.effect]}: ${line.detail}.`,
    );
  for (const section of sections) {
    lines.push('');
    lines.push(
      `Change ${String(section.memberIndex + 1)} of ${String(count)}: ${section.title}`,
    );
    for (const line of section.lines) lines.push(`  ${line}`);
  }
  return lines.join('\n');
}

/**
 * PUBLISH-SET-1: the members whose own diffs touch an entity, for a failing
 * verification scenario (its entity and operation).
 */
export function membersTouchingEntity(
  preview: Pick<ChangeSetPreview, 'members'>,
  entityId: string,
): readonly { readonly memberIndex: number; readonly title: string }[] {
  return preview.members
    .filter((member) => member.entityIds.includes(entityId))
    .map((member) => ({
      memberIndex: member.memberIndex,
      title: member.title,
    }));
}

/** The sentence a failing scenario is reported with, members named. */
export function describeScenarioFailure(
  preview: Pick<ChangeSetPreview, 'members'>,
  failure: {
    readonly scenarioId: string;
    readonly entityId: string;
    readonly operationId?: string;
    readonly message: string;
  },
): string {
  const members = membersTouchingEntity(preview, failure.entityId);
  return [
    `Verification failed on ${failure.entityId}${failure.operationId ? `, operation ${failure.operationId}` : ''} (scenario ${failure.scenarioId}): ${failure.message}`,
    members.length
      ? `Changes that touch it: ${members.map((m) => `${String(m.memberIndex + 1)} (${m.title})`).join(', ')}.`
      : 'No change in this set touches it directly.',
  ].join(' ');
}
