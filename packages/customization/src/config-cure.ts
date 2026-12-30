/**
 * CONFIG-2 (proof, reachable from tests alone): a design does not hold; what
 * would cure it? A cure is made of the changes Customize has and nothing else.
 * It is found from the finding itself: from what is asked (`Want`), of which
 * record (`Where`) and by whom, never from a name of a block or a record type.
 *
 * A change has two roads. What is still open (`pending`: a draft, a ready-made
 * set, what the assistant wrote) may be written better. What is live may only
 * be added to. Every cure is tried on a copy, the whole check runs again, and
 * one that brings a new fault, loses something that was possible or changes
 * what is stored is not offered. Whether it may go in by itself is decided by
 * rule from the two designs (`config-cure-changes.ts`).
 */
import {
  checkConfig,
  configChange,
  together,
  type ConfigReport,
  type Finding,
  type Whole,
} from '../../canonical-model/src/config-check.js';
import type {
  Act,
  Need,
  Person,
} from '../../canonical-model/src/config-contract.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import { applyCustomizationPatches } from './apply.js';
import { slug } from './apply/shared.js';
import { missingReadBack } from './apply/staff-role.js';
import {
  readChanges,
  storedProblem,
  type CureChanges,
  type Design,
} from './config-cure-changes.js';
import { parseCustomizationPatch, type CustomizationPatch } from './patch.js';

export type { Design } from './config-cure-changes.js';

/** One change, as it is sent; `parseCustomizationPatch` reads it. */
export type Change = Readonly<Record<string, unknown>> & {
  readonly kind: string;
};
export interface Trial {
  readonly live: Design;
  /** The changes nobody has approved yet, in their order. */
  readonly pending: readonly Change[];
  readonly people?: readonly Person[];
}
/** What somebody could do about it, before it is tried. */
interface Proposal {
  /** One plain sentence. */
  readonly says: string;
  /** How many things it changes. */
  readonly size: number;
  /** The open changes as they would read then; absent: as they are. */
  readonly pending?: readonly Change[];
  /** Changes that go in behind them, each a draft of its own. */
  readonly more?: readonly Change[];
}
export interface Cure extends Required<Proposal> {
  readonly design: Design;
  readonly report: ConfigReport;
  readonly changes: CureChanges;
  /** Faults that go with it. */
  readonly cures: readonly Finding[];
}
export type CureSort =
  /** It goes in together with the change that needed it. */
  | 'alone'
  /** One question, with these choices. */
  | 'choice'
  /** Said by name; somebody has to say yes. */
  | 'yes'
  | 'none';
export interface CureAnswer {
  readonly finding: Finding;
  readonly sort: CureSort;
  /** The smallest first; of `alone` the one that is taken. */
  readonly cures: readonly Cure[];
  readonly tried: number;
  /** Proposals that were tried and are not offered, and why. */
  readonly refused: readonly { readonly says: string; readonly why: string }[];
}
export interface CureOptions {
  /** Whether today's compiler takes the design; null: it does. */
  readonly compiles?: (design: Design) => string | null;
  readonly most?: number;
}
/** So many proposals are tried for one fault; past it the person is told. */
export const MAX_CURE_TRIES = 24;
/** So many faults are cured one after another in one go. */
export const MAX_CURE_ROUNDS = 32;

const faults = (report: ConfigReport) =>
  report.findings.filter(({ answer }) => answer === 'doesNotHold');
const keyOf = ({ question, block, subject, of }: Finding) =>
  [question, block, subject, of ?? ''].join('|');

type Applied = { readonly design: Design } | { readonly refused: string };
export function applyChanges(
  design: Design,
  changes: readonly Change[],
): Applied {
  if (!changes.length) return { design };
  const parsed: CustomizationPatch[] = [];
  for (const change of changes) {
    const one = parseCustomizationPatch(change);
    if (one.status !== 'parsed')
      return {
        refused: 'issues' in one ? one.issues.join('; ') : one.message,
      };
    parsed.push(one.patch);
  }
  const applied = applyCustomizationPatches(design, parsed);
  return applied.status === 'applied'
    ? { design: applied.authored }
    : { refused: applied.message };
}

/**
 * Several changes as one, where Customize takes them so. Only the last change
 * that went live can be taken back, and between two of them a design would be
 * live that nobody asked for: an approval that is off, before it is on again.
 */
export function asOneChange(changes: readonly Change[]): readonly Change[] {
  const patches = members(changes);
  if (patches.length < 2) return changes;
  const one = { kind: 'changeSet', patches };
  return parseCustomizationPatch(one).status === 'parsed' ? [one] : changes;
}

/** Each member of the open changes, rewritten; `[]` takes it out. */
function rewrite(
  pending: readonly Change[],
  each: (one: Change) => readonly Change[],
): readonly Change[] {
  return pending.flatMap((change): readonly Change[] => {
    if (change.kind !== 'changeSet') return each(change);
    const patches = (change.patches as Change[]).flatMap(each);
    return patches.length > 1 ? [{ ...change, patches }] : patches;
  });
}
const members = (pending: readonly Change[]): readonly Change[] =>
  pending.flatMap((one) =>
    one.kind === 'changeSet' ? (one.patches as Change[]) : [one],
  );

/** All that is known of a fault while cures are looked for. */
class Seen {
  readonly whole: Whole;
  readonly act: Act | undefined;
  readonly needs: readonly Need[];
  constructor(
    readonly trial: Trial,
    readonly design: Design,
    readonly finding: Finding,
  ) {
    this.whole = together(design);
    this.act = this.whole.acts.get(finding.subject);
    this.needs = (this.act?.needs ?? []).filter(
      (need) =>
        need.block === finding.block &&
        need.otherwise === 'refuse' &&
        (!('id' in need.want) ||
          finding.of === undefined ||
          need.want.id === finding.of),
    );
  }
  row(section: string, key: string, id: string): Json | undefined {
    return rows(this.design, section).find((one) => one[key] === id);
  }
  isLive(section: string, key: string, id: string): boolean {
    return rows(this.trial.live, section).some((one) => one[key] === id);
  }
  type(entityId: string): string {
    return String(
      this.row('entities', 'entityId', entityId)?.label ?? entityId,
    );
  }
  name(id: string): string {
    const field = this.row('fields', 'fieldId', id);
    if (field) return String(field.label);
    const link = this.row('relations', 'relationId', id);
    return link ? this.type(target(link.targetEntity)) : id;
  }
  /** The record type a field or a link stands on. */
  ownerOf(id: string): string | undefined {
    const row =
      this.row('fields', 'fieldId', id) ??
      this.row('relations', 'relationId', id);
    return row && (target(row.entity) || target(row.sourceEntity));
  }
  machine(entityId: string): Json | undefined {
    return rows(this.design, 'stateMachines').find(
      (one) => active(one) && target(one.entity) === entityId,
    );
  }
  stage(entityId: string, stateId: string): string | undefined {
    const found = rows(this.machine(entityId), 'states').find(
      (one) => one.stateId === stateId,
    );
    return found && String(found.label);
  }
  /** The act's own transition, when it is one. */
  move(act = this.act): Json | undefined {
    const op = act && this.row('operations', 'operationId', act.actId);
    const id = target((op?.effect as Json | undefined)?.transition);
    return id && act
      ? rows(this.machine(act.entityId), 'transitions').find(
          (one) => one.transitionId === id,
        )
      : undefined;
  }
}

/** The boxes that open changes make, and how one of them is said again. */
function boxes(
  seen: Seen,
  id: string,
  required: boolean,
): readonly Change[] | null {
  const owner = seen.ownerOf(id);
  // Records of a live type may lie there without it.
  if (!owner || seen.isLive('entities', 'entityId', owner)) return null;
  let found = false;
  const fits = (label: unknown, key: unknown) =>
    id.endsWith(`_${String(key ?? slug(String(label)))}`);
  const set = (box: Json): Json => {
    if (!fits(box.label, box.key) || (box.required === true) === required)
      return box;
    found = true;
    const said = { ...box, required: true };
    return required
      ? said
      : Object.fromEntries(
          Object.entries(box).filter(([key]) => key !== 'required'),
        );
  };
  const next = rewrite(seen.trial.pending, (one): readonly Change[] => {
    if (one.kind === 'addRecordType' || one.kind === 'addLineTable') {
      const lines =
        one.kind === 'addLineTable' &&
        owner.startsWith(`${String(one.entity)}_`);
      const type =
        one.kind === 'addRecordType' &&
        owner.endsWith(`.custom_${String(one.key ?? slug(String(one.label)))}`);
      return lines || type
        ? [{ ...one, fields: (one.fields as Json[]).map(set) }]
        : [one];
    }
    if (one.entity !== owner) return [one];
    if (one.kind === 'addLink') return [set(one) as Change];
    if (one.kind === 'addField')
      return [{ ...one, field: set(one.field as Json) }];
    return [one];
  });
  return found ? next : null;
}

/** WHERE and `marked`: let the box say that it is a must. */
function* asAMust(seen: Seen): Generator<Proposal> {
  const id = seen.finding.of;
  if (!id) return;
  const pending = boxes(seen, id, true);
  if (pending)
    yield {
      says: `“${seen.name(id)}” becomes a must when somebody makes a ${seen.type(seen.ownerOf(id)!)}.`,
      size: 1,
      pending,
    };
}

/** What the page of an action can ask for (`apps/web/src/move-questions.ts`). */
const PAGE_ASKS: ReadonlySet<string> = new Set([
  'dateFieldType',
  'textFieldType',
  'booleanFieldType',
  'enumFieldType',
]);
/** WHEN: ask for it later, in the action that needs it. */
function* askedByTheAct(seen: Seen): Generator<Proposal> {
  const { act, finding } = seen;
  const id = finding.of;
  const move = seen.move();
  const kind = id
    ? (seen.row('fields', 'fieldId', id)?.fieldType as Json | undefined)?.kind
    : undefined;
  if (!act || !id || !move || !PAGE_ASKS.has(String(kind))) return;
  const says = `“${act.label}” asks for “${seen.name(id)}” itself, when somebody presses it.`;
  const approval = move.approval as Json | undefined;
  if (approval) {
    // The same yes, put on again with the value among what is looked at.
    const again = approvalOf(seen, approval);
    if (again)
      yield {
        says,
        size: 1,
        more: [
          { kind: 'requireApproval', ...again.on, required: false },
          {
            kind: 'requireApproval',
            ...again.on,
            ...again.with,
            argumentFields: [
              ...rows(approval, 'argumentFields').map(target),
              id,
            ],
          },
        ],
      };
    return;
  }
  const is = (one: Json) => slug(String(one.label)) === slug(act.label);
  const made = members(seen.trial.pending).find(
    (one) =>
      ['declareLifecycle', 'extendLifecycle'].includes(one.kind) &&
      one.entity === act.entityId &&
      rows(one, 'transitions').some(is),
  );
  if (!made) return;
  const at = rows(made, 'transitions').find(is)!;
  const left = rows(made, 'transitions').filter((one) => one !== at);
  const asking: Change = {
    kind: 'extendLifecycle',
    entity: act.entityId,
    states: [],
    transitions: [
      { ...at, asks: [...((at.asks as string[] | undefined) ?? []), id] },
    ],
  };
  // An action that only adds itself goes; a first set of stages needs another.
  const alone =
    made.kind === 'extendLifecycle' &&
    !left.length &&
    !rows(made, 'states').length;
  if (!left.length && !alone) return;
  const without: readonly Change[] = alone
    ? []
    : [{ ...made, transitions: left }];
  // In its place, or, where the box is added after it, before its first rule.
  yield {
    says,
    size: 1,
    pending: rewrite(seen.trial.pending, (one) =>
      one === made ? [...without, asking] : [one],
    ),
  };
  const rule = members(seen.trial.pending).find(
    (one) =>
      one.kind === 'guardMove' &&
      one.entity === act.entityId &&
      slug(String(one.action)) === slug(act.label),
  );
  if (rule)
    yield {
      says,
      size: 1,
      pending: rewrite(seen.trial.pending, (one) =>
        one === made ? without : one === rule ? [asking, one] : [one],
      ),
    };
}

/** WHEN: a link may be filled in later, on the saved record. */
function* linkLater(seen: Seen): Generator<Proposal> {
  const id = seen.finding.of;
  const link = id && seen.row('relations', 'relationId', id);
  if (!link) return;
  const owner = target(link.sourceEntity);
  yield {
    says: `“${seen.name(id)}” may be filled in or changed later, on a saved ${seen.type(owner)}, by whoever may edit it.`,
    size: 1,
    more: [
      { kind: 'declareLinkLater', entity: owner, links: [id], change: 'yes' },
    ],
  };
}

/** The button is there only where what it copies is filled in. */
function* thereWhenFilled(seen: Seen): Generator<Proposal> {
  const { act, finding } = seen;
  const one = act && seen.row('documentGenerations', 'operationId', act.actId);
  if (!one || !finding.of) return;
  const link = seen.row('relations', 'relationId', finding.of) !== undefined;
  yield {
    says: `The button “${act.label}” is shown only when “${seen.name(finding.of)}” is filled in.`,
    size: 1,
    more: [
      {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: one.label,
        source: one.sourceEntityId,
        target: {
          kind: 'condition',
          button: act.actId,
          facts: [
            ...rows(one.gateWhen, 'facts'),
            link
              ? { kind: 'link', link: finding.of, is: 'filled' }
              : { kind: 'field', field: finding.of, is: 'filled' },
          ],
        },
      },
    ],
  };
}

const wordsOf = (local: string) => {
  const text = local.replaceAll('_', ' ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
};
/** WHAT: the answer that is asked for is no answer of the choice. */
function* missingAnswer(seen: Seen): Generator<Proposal> {
  for (const { want } of seen.needs) {
    if (want.kind !== 'answer') continue;
    const field = seen.row('fields', 'fieldId', want.id);
    const local = `:option.${want.id.split(':field.')[1] ?? ''}_`;
    for (const value of want.values) {
      if (!field || !value.includes(local)) continue;
      const option = wordsOf(value.split(local)[1]!);
      yield {
        says: `“${String(field.label)}” gets the answer “${option}”.`,
        size: 1,
        more: [{ kind: 'addChoice', enumField: want.id, option }],
      };
    }
  }
}

/** The stages somebody waits for, by record type. */
function awaited(
  seen: Seen,
): readonly (readonly [string, readonly string[]])[] {
  const { act, finding, whole } = seen;
  const over = (relationId: string, here: boolean) => {
    const link = seen.row('relations', 'relationId', relationId.split(' ')[0]!);
    return link ? target(here ? link.sourceEntity : link.targetEntity) : '';
  };
  const found = seen.needs.flatMap(({ want, where }) =>
    want.kind === 'stage' && where.at !== 'own'
      ? [[over(where.relationId, where.at === 'here'), want.stateIds] as const]
      : [],
  );
  for (const step of act?.also ?? []) {
    const other = whole.acts.get(step.actId);
    if (other?.from) found.push([other.entityId, other.from]);
  }
  if (finding.block === 'stage' && finding.entityId && !act)
    found.push([finding.entityId, [finding.subject]]);
  return found.filter(([entityId]) => entityId);
}
/** An action whose own press was taken off: its transition stands there yet. */
function takenOff(seen: Seen, entityId: string): readonly Json[] {
  const ops = rows(seen.design, 'operations');
  return rows(seen.machine(entityId), 'transitions').filter((one) => {
    const own = ops.filter(
      (op) =>
        target((op.effect as Json).transition) === one.transitionId ||
        rows(op.effect, 'transitions').some(
          (t) => target(t) === one.transitionId,
        ),
    );
    return own.length > 0 && !own.some(active);
  });
}
const taken = (seen: Seen, entityId: string, name: string) =>
  rows(seen.machine(entityId), 'transitions').some(
    (one) => slug(String(one.label)) === slug(name),
  );
/** A new action in the place of one that was taken off, under its own right. */
function again(seen: Seen, entityId: string, old: Json) {
  let label = `${String(old.label)} again`;
  for (let n = 2; taken(seen, entityId, label); n += 1)
    label = `${String(old.label)} again ${String(n)}`;
  const right = target(old.permission);
  const known = seen.row('permissions', 'permissionId', right);
  return {
    label,
    change: {
      kind: 'extendLifecycle',
      entity: entityId,
      states: [],
      transitions: [
        {
          label,
          from: seen.stage(entityId, target(old.fromState)),
          to: seen.stage(entityId, target(old.toState)),
          ...(old.meaning === 'cancels' ? { cancels: true } : {}),
          ...(known && active(known) ? { right } : {}),
        },
      ],
    } satisfies Change,
  };
}
/** WHAT and WHEN: nobody can bring a record to the stage that is waited for. */
function* wayThere(seen: Seen): Generator<Proposal> {
  const { act } = seen;
  if (seen.finding.question === 'marked') return;
  for (const [entityId, stateIds] of awaited(seen)) {
    for (const old of takenOff(seen, entityId)) {
      const { label, change } = again(seen, entityId, old);
      yield {
        says: `${seen.type(entityId)} gets the action “${label}”, from ${seen.stage(entityId, target(old.fromState))!} to ${seen.stage(entityId, target(old.toState))!}, for whoever had “${String(old.label)}”.`,
        size: 1,
        more: [change],
      };
    }
    for (const stateId of stateIds) {
      const known = seen.stage(entityId, stateId);
      const local = `:state.${entityId.split(':entity.')[1]!}_`;
      if (!known && !stateId.includes(local)) continue;
      const stage = known ?? wordsOf(stateId.split(local)[1]!);
      for (const from of rows(seen.machine(entityId), 'states')) {
        if (from.stateId === stateId) continue;
        const label = `Make it ${stage}`;
        if (taken(seen, entityId, label)) continue;
        yield {
          says: `${seen.type(entityId)} gets ${known ? '' : `the stage “${stage}” and `}the action “${label}”, from ${String(from.label)}.`,
          size: known ? 1 : 2,
          more: [
            {
              kind: 'extendLifecycle',
              entity: entityId,
              states: known ? [] : [{ label: stage }],
              transitions: [{ label, from: from.label, to: stage }],
            },
          ],
        };
      }
    }
  }
  // A step names an action that was taken off: the new one takes its place.
  const from = seen.move();
  for (const step of act?.also ?? []) {
    if (!act || !from || seen.whole.acts.has(step.actId)) continue;
    const gone = seen.row('operations', 'operationId', step.actId);
    const id = target((gone?.effect as Json | undefined)?.transition);
    const machine = rows(seen.design, 'stateMachines').find((one) =>
      rows(one, 'transitions').some((t) => t.transitionId === id),
    );
    const old = rows(machine, 'transitions').find((t) => t.transitionId === id);
    if (!machine || !old || step.where.at === 'here') continue;
    const entityId = target(machine.entity);
    const { label, change } = again(seen, entityId, old);
    const link =
      step.where.at === 'linked' ? { link: step.where.relationId } : {};
    const on = {
      kind: 'addLinkedStep',
      entity: act.entityId,
      action: act.label,
    };
    yield {
      says: `${seen.type(entityId)} gets the action “${label}” for whoever had “${String(old.label)}”, and “${act.label}” does that one.`,
      size: 2,
      more: [
        change,
        { ...on, ...link, operation: step.actId, remove: true },
        {
          ...on,
          ...link,
          operation: `${entityId.replace(':entity.', ':operation.')}_action_${slug(label)}`,
        },
      ],
    };
  }
}
/** The whole: a stage that is no end has no way on. */
function* wayOn(seen: Seen): Generator<Proposal> {
  const { finding } = seen;
  if (finding.question !== 'whole' || !finding.entityId) return;
  const entityId = finding.entityId;
  const from = seen.stage(entityId, finding.subject);
  if (!from) return;
  for (const to of rows(seen.machine(entityId), 'states')) {
    const label = `Go on to ${String(to.label)}`;
    if (to.stateId === finding.subject || taken(seen, entityId, label))
      continue;
    yield {
      says: `${seen.type(entityId)} gets the action “${label}”, from ${from}.`,
      size: 1,
      more: [
        {
          kind: 'extendLifecycle',
          entity: entityId,
          states: [],
          transitions: [{ label, from, to: to.label }],
        },
      ],
    };
  }
}

/** The approval as it stands, to put it on again; null: by amount or lines. */
function approvalOf(seen: Seen, approval: Json, act = seen.act) {
  if (!act || approval.steps || approval.lines) return null;
  const changes = approval.kind === 'changeApproval';
  return {
    on: {
      entity: act.entityId,
      ...(changes ? { changes: true } : { action: act.label }),
    },
    with: {
      ...(approval.approver ? { approver: approval.approver } : {}),
      ...(approval.requesterMayDecide === true
        ? { requesterMayDecide: true }
        : {}),
      ...(changes
        ? {
            whileIn: rows(approval, 'whileIn').map((one) =>
              seen.stage(act.entityId, target(one)),
            ),
          }
        : {}),
    },
  };
}
/** The same role with these rights, as the page of roles sends it. */
const roleWith = (role: Json, rights: readonly string[]): Change => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: role.roleKey,
    label: role.label,
    applicationPermissions: rights,
    ...(role.sharedNames ? { sharedNames: true } : {}),
    ...(role.choices ? { choices: role.choices } : {}),
  },
});
/** WHO: a role gets the right, or somebody else is named. */
function* somebody(seen: Seen): Generator<Proposal> {
  const { act, design, finding } = seen;
  if (finding.question !== 'who' || !act) return;
  const yes = seen.needs.find(({ want }) => want.kind === 'yes')?.want;
  const move = seen.move();
  const op = seen.row('operations', 'operationId', act.actId);
  const approval = (move?.approval ?? op?.changeApproval) as Json | undefined;
  const asked =
    yes?.kind === 'yes'
      ? [yes.permissionId]
      : act.by.kind === 'person'
        ? act.by.permissionIds
        : [];
  const stands = asked.filter((id) => {
    const row = seen.row('permissions', 'permissionId', id);
    return row && active(row);
  });
  const roles = rows(design, 'staffRoles').filter(
    ({ applicationPermissions }) => Array.isArray(applicationPermissions),
  );
  if (stands.length === asked.length)
    for (const role of roles) {
      const has = role.applicationPermissions as string[];
      const lacks = asked.filter((id) => !has.includes(id));
      if (!lacks.length || role.manageStaff !== false) continue;
      const gets = [...has, ...lacks];
      const unread = missingReadBack(design, gets);
      if (unread) gets.push(String(unread.read.permissionId));
      const names = gets
        .slice(has.length)
        .map(
          (id) =>
            `“${String(seen.row('permissions', 'permissionId', id)?.label ?? id)}”`,
        );
      yield {
        says: `The role “${String(role.label)}” gets the right ${names.join(' and ')}.`,
        size: 1,
        more: [roleWith(role, gets)],
      };
    }
  if (act.by.kind === 'person')
    for (const roleKey of act.by.notRoles ?? [])
      yield {
        says: `“${act.label}” is no longer taken from the role “${roleKey}”.`,
        size: 1,
        more: [
          {
            kind: 'unNarrowPermission',
            target: { kind: 'operation', id: act.actId },
            roleKey,
          },
        ],
      };
  const put = approval && approvalOf(seen, approval);
  if (!put) return;
  const off = { kind: 'requireApproval', ...put.on, required: false };
  const on = { kind: 'requireApproval', ...put.on, ...put.with };
  if (stands.length < asked.length)
    yield {
      says: `The right to approve “${act.label}” is put back, for the roles that had it.`,
      size: 1,
      more: [off, on],
    };
  for (const role of roles)
    if (
      approval.approver &&
      (approval.approver as Json).roleKey !== role.roleKey
    )
      yield {
        says: `The role “${String(role.label)}” approves “${act.label}” instead.`,
        size: 1,
        more: [{ ...on, approver: { kind: 'role', roleKey: role.roleKey } }],
      };
  if (approval.requesterMayDecide !== true)
    yield {
      says: `Whoever asks for “${act.label}” may approve it too.`,
      size: 1,
      more: [off, { ...on, requesterMayDecide: true }],
    };
}

/** WHEN: one more stage in which the record and its lines can be edited. */
function* openStage(seen: Seen): Generator<Proposal> {
  const { act, finding } = seen;
  if (finding.question !== 'when' || !act?.from || act.makes) return;
  for (const stateId of act.from) {
    const label = seen.stage(act.entityId, stateId);
    if (label)
      yield {
        says: `${seen.type(act.entityId)} and its lines can also be edited while it is ${label}.`,
        size: 1,
        more: [
          {
            kind: 'extendLifecycle',
            entity: act.entityId,
            states: [],
            transitions: [],
            editableIn: [label],
          },
        ],
      };
  }
}

const TYPES: Readonly<Record<string, string>> = {
  textFieldType: 'text',
  integerFieldType: 'number',
  dateFieldType: 'date',
  booleanFieldType: 'yesNo',
};
/** WHAT: own code reads a field that is gone: a new one, and the code is told. */
function* newInput(seen: Seen): Generator<Proposal> {
  const id = seen.finding.of;
  const field = id && seen.row('fields', 'fieldId', id);
  const type = field && TYPES[String((field.fieldType as Json).kind)];
  if (!type || field.lifecycle !== 'retired') return;
  const entityId = target(field.entity);
  const label = `${String(field.label)} (new)`;
  const fresh = `${entityId.replace(':entity.', ':field.')}_${slug(label)}`;
  for (const block of rows(seen.design, 'logicBlocks')) {
    const uses = rows(block, 'uses');
    if (!uses.some((use) => rows(use, 'inputs').some((i) => i.fieldId === id)))
      continue;
    yield {
      says: `${seen.type(entityId)} gets a new box “${label}”, a must, and “${String(block.label)}” reads that one.`,
      size: 2,
      more: [
        {
          kind: 'addField',
          entity: entityId,
          field: { label, type, required: true },
        },
        {
          kind: 'saveLogicBlock',
          block: {
            ...block,
            uses: uses.map((use) => ({
              ...use,
              inputs: rows(use, 'inputs').map((one) =>
                one.fieldId === id ? { ...one, fieldId: fresh } : one,
              ),
            })),
          },
        },
      ],
    };
  }
}

/** Only then: what was asked is asked no more. */
function* without(seen: Seen): Generator<Proposal> {
  const { act, finding, trial } = seen;
  const id = finding.of;
  if (act)
    for (const step of act.also ?? []) {
      if (step.where.at === 'here' || step.ifSaid) continue;
      const link =
        step.where.at === 'linked' ? step.where.relationId : undefined;
      if (id !== undefined && link !== id) continue;
      const row = seen.row('operations', 'operationId', step.actId);
      yield {
        says: `“${act.label}” no longer does “${String(row?.label ?? step.actId)}” as well.`,
        size: 1,
        more: [
          {
            kind: 'addLinkedStep',
            entity: act.entityId,
            action: act.label,
            ...(link ? { link } : {}),
            operation: step.actId,
            remove: true,
          },
        ],
      };
    }
  // What a button has to have filled in for the record it makes.
  const button =
    act && seen.row('documentGenerations', 'operationId', act.actId);
  for (const pair of rows(button?.target, 'header'))
    if (pair.from === id) {
      const pending = boxes(seen, String(pair.to), false);
      if (pending)
        yield {
          says: `“${seen.name(String(pair.to))}” may stay empty on ${seen.type(seen.ownerOf(String(pair.to))!)}.`,
          size: 1,
          pending,
        };
    }
  const move = seen.move();
  const asks = seen.needs.some(({ want }) => want.kind === 'yes');
  const op = act && seen.row('operations', 'operationId', act.actId);
  const approval = (move?.approval ?? op?.changeApproval) as Json | undefined;
  const put = asks && approval ? approvalOf(seen, approval) : null;
  if (put && act) {
    // The right goes with it, so no role may name it any more.
    const right = target(approval!.decider);
    yield {
      says: `“${act!.label}” needs no approval any more.`,
      size: 1,
      more: [
        { kind: 'requireApproval', ...put.on, required: false },
        ...rows(seen.design, 'staffRoles').flatMap((role): Change[] => {
          const has = role.applicationPermissions;
          return Array.isArray(has) && has.includes(right)
            ? [
                roleWith(
                  role,
                  (has as string[]).filter((id) => id !== right),
                ),
              ]
            : [];
        }),
      ],
    };
  }
  // A must that an open change made need be none.
  if (finding.question === 'order') {
    for (const { want } of act?.needs ?? []) {
      if (want.kind !== 'filled') continue;
      const pending = boxes(seen, want.id, false);
      if (pending)
        yield {
          says: `“${seen.name(want.id)}” may stay empty on ${seen.type(act!.entityId)}.`,
          size: 1,
          pending,
        };
    }
  }
  const entityId = act?.entityId ?? finding.entityId;
  // Only a rule on this record type, or the workflow itself, can be why.
  const asking = members(trial.pending).filter((one) => {
    switch (one.kind) {
      case 'guardMove':
        return one.entity === entityId;
      case 'addValidation':
        return (one.rule as Json).targetId === entityId;
      case 'saveLogicBlock':
        return rows(one.block, 'uses').some((use) => use.entityId === entityId);
      case 'saveWorkflow':
        return (one.workflow as Json).workflowId === finding.subject;
      default:
        return false;
    }
  });
  for (const one of asking) {
    if (one.kind === 'guardMove' && one.otherwise !== 'warn')
      yield {
        says: `The rule on “${String(one.action)}” only warns.`,
        size: 1,
        pending: rewrite(trial.pending, (each) =>
          each === one ? [{ ...one, otherwise: 'warn' }] : [each],
        ),
      };
    const what =
      one.kind === 'guardMove'
        ? `the rule on “${String(one.action)}”`
        : one.kind === 'addValidation'
          ? `the check “${String((one.rule as Json).message)}”`
          : one.kind === 'saveWorkflow'
            ? `the workflow “${String((one.workflow as Json).workflowId)}”`
            : `the program “${String((one.block as Json).label)}”`;
    yield {
      says: `The change goes in without ${what}.`,
      size: 1,
      pending: rewrite(trial.pending, (each) => (each === one ? [] : [each])),
    };
  }
  for (const flow of rows(seen.design, 'workflows'))
    if (flow.workflowId === finding.subject)
      yield {
        says: `The workflow “${String(flow.workflowId)}” is taken off.`,
        size: 1,
        more: [
          {
            kind: 'saveWorkflow',
            workflow: { workflowId: flow.workflowId, takenOff: true },
          },
        ],
      };
}

/** What is missing is added before anything that was asked is dropped. */
const WAYS = [
  asAMust,
  askedByTheAct,
  linkLater,
  thereWhenFilled,
  missingAnswer,
  newInput,
  wayThere,
  wayOn,
  somebody,
  openStage,
  without,
] as const;

const checked = (design: Design, people: Trial['people']) =>
  checkConfig(design, people ? { people } : {});

/** Tries what could be done about one fault, and says what may be done. */
export function cureOf(
  trial: Trial,
  finding: Finding,
  { compiles, most = MAX_CURE_TRIES }: CureOptions = {},
  known?: { readonly design: Design; readonly report: ConfigReport },
): CureAnswer {
  const asked = known?.design ?? designOf(trial);
  const before = known?.report ?? checked(asked, trial.people);
  const seen = new Seen(trial, asked, finding);
  const key = keyOf(finding);
  const cures: Cure[] = [];
  const refused: { says: string; why: string }[] = [];
  const outcomes = new Set<string>();
  const possible = new Map(
    before.can.map(({ act, stages }) => [act.actId, stages]),
  );
  let tried = 0;
  ways: for (const way of WAYS)
    for (const one of way(seen)) {
      if (tried === most) break ways;
      // The same cure, written at another place of the change.
      if (cures.some(({ says }) => says === one.says)) continue;
      tried += 1;
      const no = (why: string) => refused.push({ says: one.says, why });
      const pending = one.pending ?? trial.pending;
      const more = asOneChange(one.more ?? []);
      // Added behind what is applied already, or the open changes once more.
      const applied = one.pending
        ? applyChanges(trial.live, [...pending, ...more])
        : applyChanges(asked, more);
      if ('refused' in applied) {
        no(`Customize refuses it: ${applied.refused}`);
        continue;
      }
      const { design } = applied;
      const text = JSON.stringify(design);
      if (outcomes.has(text)) continue;
      outcomes.add(text);
      const report = checked(design, trial.people);
      if (faults(report).some((fault) => keyOf(fault) === key)) {
        no('the fault is still there');
        continue;
      }
      const { brings, cures: gone } = configChange(before, report);
      if (brings.length) {
        no(`it brings a new one: ${brings[0]!.story}`);
        continue;
      }
      const changes = readChanges(asked, design);
      const can = new Map(
        report.can.map(({ act, stages }) => [act.actId, new Set(stages)]),
      );
      const lost = [...possible].find(
        ([actId, stages]) =>
          !stages.every((stage) => can.get(actId)?.has(stage)),
      );
      if (lost) {
        no(
          `“${seen.whole.acts.get(lost[0])!.label}” would be possible no more`,
        );
        continue;
      }
      const stored = storedProblem(trial.live, asked, design);
      if (stored) {
        no(stored);
        continue;
      }
      const wrong = compiles?.(design) ?? null;
      if (wrong !== null) {
        no(`the compiler refuses it: ${wrong}`);
        continue;
      }
      cures.push({
        says: one.says,
        size: one.size,
        pending,
        more,
        design,
        report,
        changes,
        cures: gone.filter(({ answer }) => answer === 'doesNotHold'),
      });
    }
  return { finding, tried, refused, ...sorted(cures) };
}
/** Nothing is dropped, given, brought back or done to money. */
const asksNoYes = ({ changes: { drops, gives, money, returns } }: Cure) =>
  !drops.length && !gives.length && !money.length && !returns.length;
const isFree = (one: Cure) => asksNoYes(one) && !one.changes.closes.length;
/** By rule: free, smallest and one of a kind goes in alone. */
function sorted(cures: readonly Cure[]): Pick<CureAnswer, 'sort' | 'cures'> {
  const order = (one: Cure) => [
    one.changes.drops.length,
    one.changes.gives.length +
      one.changes.money.length +
      one.changes.returns.length,
    one.changes.closes.length,
    one.size,
  ];
  const all = [...cures].sort((a, b) => {
    const [x, y] = [order(a), order(b)];
    return x.map((n, at) => n - y[at]!).find((n) => n !== 0) ?? 0;
  });
  const free = all.filter(isFree);
  if (!all.length) return { sort: 'none', cures: [] };
  if (!free.length)
    return { sort: all.some(asksNoYes) ? 'choice' : 'yes', cures: all };
  const least = Math.min(...free.map(({ size }) => size));
  const smallest = free.filter(({ size }) => size === least);
  return smallest.length === 1
    ? {
        sort: 'alone',
        cures: [smallest[0]!, ...all.filter((one) => one !== smallest[0])],
      }
    : { sort: 'choice', cures: all };
}

/** The design with the open changes on it, as they were asked for. */
export function designOf({ live, pending }: Trial): Design {
  const applied = applyChanges(live, pending);
  if ('refused' in applied)
    throw new Error(`The change itself does not apply: ${applied.refused}`);
  return applied.design;
}

export interface CuredTrial {
  readonly trial: Trial;
  readonly design: Design;
  readonly report: ConfigReport;
  /** Each fault that was looked at, in the order it was. */
  readonly answers: readonly CureAnswer[];
  /** Faults that went with the cure of another one. */
  readonly along: readonly Finding[];
  /** It stopped before every fault was looked at; the person is told. */
  readonly stopped: boolean;
}
/**
 * Cures what may go in by itself, one fault after another, and gathers the
 * questions. Each cure takes at least one fault away and brings none, so it
 * ends; and it stops after `MAX_CURE_ROUNDS` whatever happens.
 */
export function cureAll(
  start: Trial,
  options: CureOptions = {},
  /** Only these; absent: every fault there is. */
  only?: (finding: Finding) => boolean,
): CuredTrial {
  let trial = start;
  let design = designOf(trial);
  let report = checked(design, trial.people);
  const answers: CureAnswer[] = [];
  const along: Finding[] = [];
  const looked = new Set<string>();
  const next = () =>
    faults(report).find(
      (one) => !looked.has(keyOf(one)) && (only?.(one) ?? true),
    );
  for (let round = 0; round < MAX_CURE_ROUNDS; round += 1) {
    const finding = next();
    if (!finding) break;
    looked.add(keyOf(finding));
    const answer = cureOf(trial, finding, options, { design, report });
    answers.push(answer);
    if (answer.sort !== 'alone') continue;
    const [cure] = answer.cures;
    for (const one of cure!.cures)
      if (!looked.has(keyOf(one))) {
        looked.add(keyOf(one));
        along.push(one);
      }
    trial = { ...trial, pending: [...cure!.pending, ...cure!.more] };
    ({ design, report } = cure!);
  }
  return {
    trial,
    design,
    report,
    answers,
    along,
    stopped: next() !== undefined,
  };
}
