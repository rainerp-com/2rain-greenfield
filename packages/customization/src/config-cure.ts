/**
 * CURE-1: something in a set-up does not fit; what would put it right? A fix is
 * made of the changes Customize has and nothing else, and it is ONE change, so that
 * it is read, approved and taken back as one. It is found from the finding itself:
 * from what is asked (`Want`), of which record (`Where`) and by whom, never from a
 * name of a block or a record type.
 *
 * There are two roads. A change that nobody approved yet may be written better.
 * What is live is changed from today: added to, or an earlier change stands in
 * another form or ends (`declareLiveChange`). Every fix is tried on a copy and the
 * ONE check (`config-check.ts`) runs again. One that leaves the fault, brings a new
 * one, makes something impossible, changes what is stored or gives somebody a right
 * is not offered. Nothing goes in by itself: each one is asked, with everything it
 * changes (`config-cure-changes.ts`), and then drafted, read and approved like any
 * other change. Whoever asks compiles it before it is shown.
 */
import { createHash } from 'node:crypto';

import {
  canonicalizeNormalized,
  normalizeApplicationPackage,
} from '@north-star/canonical-model';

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
  Want,
} from '../../canonical-model/src/config-contract.js';
import { faultKey, isFault } from '../../canonical-model/src/config-told.js';
import { laterLinks } from '../../canonical-model/src/link-later.js';
import { designInUse } from '../../canonical-model/src/parts-away.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import { applyCustomizationPatches } from './apply.js';
import { localOf, slug } from './apply/shared.js';
import { takenOffOf } from './change-kinds/index.js';
import { changeMemberTitle } from './change-member.js';
import {
  editsRecord,
  linkName,
  takenFrom,
  readChanges,
  rightProblem,
  storedProblem,
  type CureChanges,
  type Design,
} from './config-cure-changes.js';
import { askingOf } from './lifecycle-action.js';
import {
  parseCustomizationPatch,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';
import { putAway } from './put-away.js';
import { authoredOfStored } from './stored-design.js';
import { heldBy } from './taken-off.js';
import type { ReplayOrigin } from './upgrade-diagnostics.js';

export type { Design } from './config-cure-changes.js';

/** One change, as it is sent; `parseCustomizationPatch` reads it. */
export type Change = Readonly<Record<string, unknown>> & {
  readonly kind: string;
};
/** One part of a change that is live, as it stands today. */
export interface StandingPart {
  readonly of: string;
  readonly member: number;
  readonly form: Change;
}
/** What the server made of an ending, or of another form of an earlier change:
 * the change with what it does, or why it cannot be made. */
export type Worked = { readonly patch: Change } | { readonly refused: string };
export interface Trial {
  /** As changes are made on it (`authoredOfStored`). */
  readonly live: Design;
  /** The changes nobody has approved yet, in their order. */
  readonly pending: readonly Change[];
  /** The recorded changes that `live` holds already, oldest first: a later one may
   * ask about them. And where each comes from, as with every draft. */
  readonly chain?: readonly CustomizationPatch[];
  readonly origins?: readonly ReplayOrigin[];
  readonly people?: readonly Person[];
  /** Every part that stands behind the live design, oldest first. Absent: what
   * is live can only be added to. */
  readonly standing?: readonly StandingPart[];
  /** Undefined: nobody has worked it out yet, and it is asked for (`wants`). */
  readonly work?: (sent: Change) => Worked | undefined;
}
/** What somebody could do about it, before it is tried. */
interface Proposal {
  /** One plain sentence. */
  readonly says: string;
  /** How many things it changes. */
  readonly size: number;
  /** The open changes as they would read then; absent: as they are. */
  readonly pending?: readonly Change[];
  /** What goes in behind them, in the same change. */
  readonly more?: readonly Change[];
}
/** `with`: the open change with its fix in it; of a live design, the fix. `first`: a
 * rule is drafted by itself, so the fix goes live before it, and the rule is made
 * again. */
export type CureGoes = 'with' | 'first';
export interface Cure {
  readonly says: string;
  readonly size: number;
  /** What is drafted, and how it stands to the change that is open. */
  readonly change: Change;
  readonly goes: CureGoes;
  readonly design: Design;
  readonly changes: CureChanges;
  /** Faults that go with it. */
  readonly cures: readonly Finding[];
}
export interface CureAnswer {
  readonly finding: Finding;
  /** What lets go of least first. None: no fix is known. */
  readonly cures: readonly Cure[];
  readonly tried: number;
  /** It stopped before every way was tried. */
  readonly cut: boolean;
  /** Proposals that were tried and are not offered, and why. */
  readonly refused: readonly { readonly says: string; readonly why: string }[];
  /** Changes of what is live that have to be worked out first; then asked again. */
  readonly wants: readonly Change[];
}
export interface CureOptions {
  /** Whether today's compiler takes the change; null: it does. Absent: whoever
   * shows a fix asks the compiler itself. */
  readonly compiles?: (design: Design, change: Change) => string | null;
  readonly most?: number;
  /** Also those of `OF_STAGES`, which nobody is offered yet: for a test. */
  readonly stages?: true;
}
/** So many proposals are tried for one fault; past it the person is told. */
export const MAX_CURE_TRIES = 24;
/** So many earlier changes are asked whether the fault goes when they end. */
const MAX_ENDINGS = 4;

const faults = (report: ConfigReport) => report.findings.filter(isFault);
const valueOf = (want: Want): string => ('value' in want ? want.value : '');

/** A design, and the changes it holds already, with the one just made on it. */
interface Made {
  readonly design: Design;
  readonly chain: readonly CustomizationPatch[];
}
type Applied = Made | { readonly refused: string };
const bytesOf = (design: Design) =>
  new TextEncoder().encode(
    canonicalizeNormalized(normalizeApplicationPackage(design)),
  );
const readOf = (bytes: Uint8Array) =>
  JSON.parse(new TextDecoder().decode(bytes)) as Json;
/** The design as it is stored, and of it what is in use: what the check reads. */
export const inUse = (design: Design): Design =>
  designInUse(readOf(bytesOf(design)));

/** One more change, as a draft makes it: on the design as it is stored, and with
 * every change before it to ask about. */
export function applyChange(
  on: Design | Made,
  change: Change | null,
  origins?: readonly ReplayOrigin[],
  /** One that was recorded long ago: what is asked of a draft is asked no more. */
  recorded = false,
): Applied {
  const { design, chain } = isMade(on) ? on : { design: on, chain: [] };
  if (!change) return { design, chain };
  const one = parseCustomizationPatch(change);
  if (one.status !== 'parsed')
    return { refused: 'issues' in one ? one.issues.join('; ') : one.message };
  const now = [...chain, one.patch];
  try {
    const applied = applyCustomizationPatches(
      design,
      now,
      origins,
      !recorded,
      ...([undefined, undefined, undefined] as const),
      recorded,
      chain.length,
    );
    if (applied.status !== 'applied') return { refused: applied.message };
    if (one.patch.kind === 'declareLiveChange') {
      // What holds saved values is put away, as when it goes live.
      const stored = bytesOf(design);
      putAway(
        applied.authored,
        authoredOfStored(stored),
        readOf(stored),
        one.patch.old !== undefined,
      );
    }
    return { design: applied.authored, chain: now };
  } catch (error) {
    return { refused: (error as Error).message };
  }
}
const isMade = (on: Design | Made): on is Made =>
  Array.isArray(on.chain) && 'design' in on;
/** What is live, as the next change is made on it. */
const liveOf = ({ live, chain = [] }: Trial): Made => ({ design: live, chain });

/** Several changes as the one that is drafted; null: Customize takes no such set. */
export function asOneChange(changes: readonly Change[]): Change | null {
  const patches = members(changes);
  if (patches.length < 2) return patches[0] ?? null;
  const one = { kind: 'changeSet', patches };
  return parseCustomizationPatch(one).status === 'parsed' ? one : null;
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
        (!('value' in need.want) ||
          finding.of === undefined ||
          need.want.value === finding.of),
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
    // As the check calls it; with the name of its box where two lead there.
    return link ? linkName(this.design, link) : id;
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

/** A change that makes this box or this link, with it said in another way; null:
 * it does not make it, or says so already. */
function withBox(
  seen: Seen,
  id: string,
  one: Change,
  say: (box: Json) => Json,
): Change | null {
  const owner = seen.ownerOf(id);
  if (!owner) return null;
  let found = false;
  const set = (box: Json): Json => {
    const key = String(box.key ?? slug(String(box.label)));
    if (localOf(id) !== `${localOf(owner)}_${key}`) return box;
    const said = say(box);
    found ||= said !== box;
    return said;
  };
  if (one.kind === 'addRecordType' || one.kind === 'addLineTable') {
    const lines =
      one.kind === 'addLineTable' && owner.startsWith(`${String(one.entity)}_`);
    const type =
      one.kind === 'addRecordType' &&
      owner.endsWith(`.custom_${String(one.key ?? slug(String(one.label)))}`);
    if (!lines && !type) return null;
    const next = { ...one, fields: rows(one, 'fields').map(set) };
    return found ? next : null;
  }
  if (one.entity !== owner) return null;
  const next =
    one.kind === 'addLink'
      ? (set(one) as Change)
      : one.kind === 'addField'
        ? { ...one, field: set(one.field as Json) }
        : one;
  return found ? next : null;
}
const aMust = (box: Json): Json =>
  box.required === true ? box : { ...box, required: true };
/** The same of a box that is live: what is there already may go on without it. */
const aMustOfNew = (box: Json): Json =>
  box.required === true && box.olderRecords !== undefined
    ? box
    : { ...box, required: true, olderRecords: 'newOnly' };
const noMust = (box: Json): Json => {
  if (box.required !== true) return box;
  const { required: _must, olderRecords: _older, ...rest } = box;
  void _must;
  void _older;
  return rest;
};
/** Whether records of it may lie there already, without a box that is new. */
const mayLackIt = (seen: Seen, id: string): boolean =>
  seen.isLive('entities', 'entityId', seen.ownerOf(id) ?? '');
/** The same box, where the open change makes it. */
function openBox(
  seen: Seen,
  id: string,
  say: (box: Json) => Json,
): readonly Change[] | null {
  if (seen.ownerOf(id) === undefined) return null;
  let found = false;
  const next = rewrite(seen.trial.pending, (one) => {
    const said = withBox(seen, id, one, say);
    found ||= said !== null;
    return [said ?? one];
  });
  return found ? next : null;
}

const mustOfNew = (seen: Seen, id: string): string =>
  `“${seen.name(id)}” has to be filled in on every new ${seen.type(seen.ownerOf(id)!)} from now on. Those that are there already may go on without it.`;
/** WHERE and `marked`: let the box say that it is a must. */
function* asAMust(seen: Seen): Generator<Proposal> {
  const id = seen.finding.of;
  if (!id) return;
  const older = mayLackIt(seen, id);
  const pending = openBox(seen, id, older ? aMustOfNew : aMust);
  if (pending)
    yield {
      says: older
        ? mustOfNew(seen, id)
        : `“${seen.name(id)}” has to be filled in when somebody makes a ${seen.type(seen.ownerOf(id)!)}.`,
      size: 1,
      pending,
    };
}

/** The same of a box that is live: the change that made it stands in another form
 * from today, and asks nothing of the records that are there. */
function* fromNowOnAMust(seen: Seen): Generator<Proposal> {
  const id = seen.finding.of;
  if (!id) return;
  for (const { of, member, form } of seen.trial.standing ?? []) {
    const instead = withBox(seen, id, form, aMustOfNew);
    if (!instead) continue;
    yield {
      says: mustOfNew(seen, id),
      size: 1,
      more: [{ kind: 'declareLiveChange', of, member, instead }],
    };
  }
}

/** So many actions on the way are asked whether they could ask for it. */
const MAX_ON_THE_WAY = 4;
/** WHEN and `marked`: the action that needs it asks for it, and insists on it. */
function* askedByTheAct(seen: Seen): Generator<Proposal> {
  const move = seen.move();
  if (seen.act && move) yield* asksItself(seen, seen.act.label, move);
}
/** The same where it is shut by then: an action before it asks, while the record
 * can still be written, and only one that lies on every way there. */
function* askedOnTheWay(seen: Seen): Generator<Proposal> {
  const { act } = seen;
  const machine = act && seen.machine(act.entityId);
  const move = seen.move();
  if (!act || !machine) return;
  const goal = move ? [target(move.fromState)] : (act.from ?? []);
  const moves = rows(machine, 'transitions');
  /** Whether a stage it is pressed in is still reached without this one. */
  const goesRound = (left: Json): boolean => {
    const reached = [target(machine.initialState)];
    for (const stage of reached)
      for (const one of moves)
        if (
          one !== left &&
          target(one.fromState) === stage &&
          !reached.includes(target(one.toState))
        )
          reached.push(target(one.toState));
    return goal.some((stage) => reached.includes(stage));
  };
  let tried = 0;
  for (const one of goal.length ? moves : []) {
    if (one === move || goesRound(one)) continue;
    const does = rows(seen.design, 'operations').find(
      (op) =>
        active(op) &&
        target((op.effect as Json | undefined)?.transition) ===
          one.transitionId,
    );
    if (!does || tried === MAX_ON_THE_WAY) continue;
    tried += 1;
    yield* asksItself(seen, String(does.label), one);
  }
}
function* asksItself(
  seen: Seen,
  action: string,
  move: Json,
): Generator<Proposal> {
  const { act } = seen;
  const id = seen.finding.of;
  if (!act || !id || seen.ownerOf(id) !== act.entityId) return;
  const { asks, mustFill } = askingOf(move);
  if (mustFill.includes(id)) return;
  const link = seen.row('relations', 'relationId', id) !== undefined;
  const later = laterLinks(seen.design).some((one) => one.relationId === id);
  yield {
    says: `“${action}” asks for “${seen.name(id)}” itself, and is refused without it.`,
    size: link && !later ? 2 : 1,
    more: [
      ...(link && !later ? [changedLater(seen, act.entityId, id)] : []),
      {
        kind: 'extendLifecycle',
        entity: act.entityId,
        states: [],
        transitions: [],
        asking: [
          {
            action,
            asks: [...new Set([...asks, id])],
            mustFill: [...mustFill, id],
          },
        ],
      },
    ],
  };
}

/** A link that may be changed on a saved record, by nobody who may not edit that
 * record, and where it may be already in the same stages and in those it has to. */
function changedLater(seen: Seen, entity: string, id: string): Change {
  const { act, design } = seen;
  const edit = rows(design, 'operations').find(({ effect }) =>
    editsRecord(effect as Json | undefined, entity),
  );
  const stands = laterLinks(design).find((one) => one.relationId === id);
  const now = stands && seen.whole.acts.get(stands.operationId)?.from;
  const notFor = [...takenFrom(design, target(edit?.permission))];
  return {
    kind: 'declareLinkLater',
    entity,
    links: [id],
    change: 'yes',
    ...(now && { stages: [...new Set([...now, ...(act?.from ?? [])])] }),
    ...(notFor.length && { notFor }),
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
    more: [changedLater(seen, owner, id)],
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
    const field = seen.row('fields', 'fieldId', want.value);
    const local = `:option.${want.value.split(':field.')[1] ?? ''}_`;
    for (const value of want.values) {
      if (!field || !value.includes(local)) continue;
      const option = wordsOf(value.split(local)[1]!);
      yield {
        says: `“${String(field.label)}” gets the answer “${option}”.`,
        size: 1,
        more: [{ kind: 'addChoice', enumField: want.value, option }],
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
  if (!act && finding.entityId && seen.stage(finding.entityId, finding.subject))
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

const PUT_AGAIN: ReadonlySet<string> = new Set([
  ...['kind', 'schemaVersion', 'decider', 'approver', 'requesterMayDecide'],
  ...['argumentFields', 'whileIn'],
]);
/** The approval as it stands, to put it on again; null: it says more than that. */
function approvalOf(seen: Seen, approval: Json, act = seen.act) {
  // By amount, by lines or in steps: nobody makes it anew from here without
  // losing one of them. So it is for whatever a later approval says besides.
  if (!act || Object.keys(approval).some((key) => !PUT_AGAIN.has(key)))
    return null;
  const changes = approval.kind === 'changeApproval';
  const asks = rows(approval, 'argumentFields').map(target);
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
      // C1: what it asks a person for stays with it.
      ...(asks.length ? { argumentFields: asks } : {}),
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
/** The approval that an act waits for, as it stands in the design. */
function asksYes(seen: Seen): Json | undefined {
  const { act } = seen;
  if (!act || !seen.needs.some(({ want }) => want.kind === 'yes'))
    return undefined;
  const op = seen.row('operations', 'operationId', act.actId);
  return (seen.move()?.approval ?? op?.changeApproval) as Json | undefined;
}
/** WHO: somebody who holds the right already, or whoever asks. A right is given
 * by a person, on the page of the roles, and never by a fix. */
function* somebody(seen: Seen): Generator<Proposal> {
  const { act, design, finding } = seen;
  const approval = finding.question === 'who' ? asksYes(seen) : undefined;
  const put = approval && approvalOf(seen, approval);
  if (!act || !put) return;
  const on = { kind: 'requireApproval', ...put.on, ...put.with };
  const named = (approval.approver as Json | undefined)?.roleKey;
  for (const role of named === undefined ? [] : rows(design, 'staffRoles')) {
    const has = role.applicationPermissions;
    if (
      role.roleKey !== named &&
      (has === 'all' || (has as string[]).includes(target(approval.decider)))
    )
      yield {
        says: `The role “${String(role.label)}”, which may approve it already, approves “${act.label}” instead.`,
        size: 1,
        more: [{ ...on, approver: { kind: 'role', roleKey: role.roleKey } }],
      };
  }
  if (approval.requesterMayDecide === true) return;
  const says = `Whoever asks for “${act.label}” may approve it too.`;
  const open = members(seen.trial.pending).find(
    (one) =>
      one.kind === 'requireApproval' &&
      one.entity === act.entityId &&
      one.required !== false &&
      (one.action === undefined ||
        slug(String(one.action)) === slug(act.label)),
  );
  if (open)
    yield {
      says,
      size: 1,
      pending: rewrite(seen.trial.pending, (one) => [
        one === open ? { ...one, requesterMayDecide: true } : one,
      ]),
    };
  else
    yield {
      says,
      size: 1,
      more: [
        { kind: 'requireApproval', ...put.on, required: false },
        { ...on, requesterMayDecide: true },
      ],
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

/** What an open change is called, where it can go out of the set. */
function openRule(one: Change, about: string | undefined, subject: string) {
  switch (one.kind) {
    case 'guardMove':
      return one.entity === about
        ? `the rule on “${String(one.action)}”`
        : null;
    case 'addValidation':
      return (one.rule as Json).targetId === about
        ? `the check “${String((one.rule as Json).message)}”`
        : null;
    case 'saveLogicBlock':
      return rows(one.block, 'uses').some((use) => use.entityId === about)
        ? `the program “${String((one.block as Json).label)}”`
        : null;
    case 'saveWorkflow':
      return (one.workflow as Json).workflowId === subject
        ? `the workflow “${String((one.workflow as Json).workflowId)}”`
        : null;
    default:
      return null;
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
      if (id !== undefined && id !== link && id !== step.actId) continue;
      const row = seen.row('operations', 'operationId', step.actId);
      yield {
        says: `“${act.label}” no longer does “${String(row?.label ?? seen.whole.acts.get(step.actId)?.label ?? step.actId)}” as well.`,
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
  const spare = function* (value: string): Generator<Proposal> {
    const pending = openBox(seen, value, noMust);
    if (pending)
      yield {
        says: `“${seen.name(value)}” may stay empty on ${seen.type(seen.ownerOf(value)!)}.`,
        size: 1,
        pending,
      };
  };
  // What a button has to have filled in for the record it makes.
  const button =
    act && seen.row('documentGenerations', 'operationId', act.actId);
  for (const pair of rows(button?.target, 'header'))
    if (pair.from === id) yield* spare(String(pair.to));
  const approval = asksYes(seen);
  const put = approval && approvalOf(seen, approval);
  if (put)
    yield {
      says: `“${act!.label}” needs no approval any more.`,
      size: 1,
      more: [{ kind: 'requireApproval', ...put.on, required: false }],
    };
  // A must that an open change made need be none.
  if (finding.question === 'order')
    for (const { want } of act?.needs ?? [])
      if (want.kind === 'filled') yield* spare(want.value);
  for (const one of members(trial.pending)) {
    const about = act?.entityId ?? finding.entityId;
    const what = openRule(one, about, finding.subject);
    if (!what) continue;
    const written = (next: readonly Change[]) =>
      rewrite(trial.pending, (each) => (each === one ? next : [each]));
    if (one.kind === 'guardMove' && one.otherwise !== 'warn')
      yield {
        says: `The rule on “${String(one.action)}” only warns.`,
        size: 1,
        pending: written([{ ...one, otherwise: 'warn' }]),
      };
    const left = written([]);
    if (left.length)
      yield {
        says: `The change goes in without ${what}.`,
        size: 1,
        pending: left,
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

/** An earlier change that holds a check, and nothing else that could be lost,
 * ends from today. Which one is why, the check says: each is tried. */
function* ended(seen: Seen): Generator<Proposal> {
  const { act, finding, trial } = seen;
  const about = act?.entityId ?? finding.entityId;
  if (about === undefined) return;
  const names = [
    finding.of,
    ...seen.needs.map(({ want }) => valueOf(want)),
  ].filter((one): one is string => Boolean(one));
  const asking = (trial.standing ?? []).filter(({ form }) => {
    const held = heldBy(
      takenOffOf(form.kind as SingleCustomizationPatch['kind']),
      form as unknown as SingleCustomizationPatch,
    );
    const text = JSON.stringify(form);
    return (
      held.length === 1 &&
      held[0] === 'check' &&
      // An action or a stage that it made would go with it.
      !('states' in form) &&
      text.includes(`"${about}"`) &&
      (form.action === undefined ||
        act === undefined ||
        slug(String(form.action)) === slug(act.label)) &&
      (!names.length || names.some((id) => text.includes(`"${id}"`)))
    );
  });
  const [need] = seen.needs;
  for (const { of, member, form } of asking.slice(-MAX_ENDINGS).reverse())
    yield {
      says:
        form.action !== undefined && need
          ? `From today “${String(form.action)}” no longer asks for this: ${need.says}.`
          : `“${changeMemberTitle(form as unknown as CustomizationPatch)}” ends from today.`,
      size: 1,
      more: [{ kind: 'declareLiveChange', of, member }],
    };
}

/** What is missing is added before anything that was asked is dropped. */
const WAYS = [
  askedByTheAct,
  askedOnTheWay,
  asAMust,
  fromNowOnAMust,
  linkLater,
  thereWhenFilled,
  missingAnswer,
  wayThere,
  wayOn,
  somebody,
  openStage,
  without,
  ended,
] as const;

/** A fault, or nobody can tell any more: neither is a cure. */
export const stands = (one: Finding): boolean =>
  isFault(one) || one.answer === 'notKnown';

/**
 * Fixes that change how a record goes through its stages: a new action, a stage that
 * can be edited. Each has to say all that the old ways asked, and that is not proven
 * yet for everything that can be asked. So nobody is offered one; a test asks for
 * them (`CureOptions.stages`).
 */
const OF_STAGES: ReadonlySet<unknown> = new Set([wayThere, wayOn, openStage]);

const checked = (design: Design, people: Trial['people']) =>
  checkConfig(design, people ? { people } : {});

/** The design with the open changes on it, as they were asked for. */
export function designOf(trial: Trial): Made {
  let made = liveOf(trial);
  for (const change of trial.pending) {
    const applied = applyChange(made, change, trial.origins);
    if ('refused' in applied)
      throw new Error(`The change itself does not apply: ${applied.refused}`);
    made = applied;
  }
  return made;
}

/** What stands on the live design and on the open change: both checked once. */
export interface Asked {
  readonly made: Made;
  readonly used: Design;
  readonly report: ConfigReport;
}
export function askedOf(trial: Trial): Asked {
  const made = designOf(trial);
  const used = inUse(made.design);
  return { made, used, report: checked(used, trial.people) };
}

/** Tries what could be done about one fault, and says what may be offered. */
export function cureOf(
  trial: Trial,
  finding: Finding,
  { compiles, most = MAX_CURE_TRIES, stages }: CureOptions = {},
  asked: Asked = askedOf(trial),
): CureAnswer {
  const { made: start, used, report: before } = asked;
  const apply = (on: Made, change: Change | null) =>
    applyChange(on, change, trial.origins);
  const live = trial.pending.length ? inUse(trial.live) : used;
  const seen = new Seen(trial, used, finding);
  const key = faultKey(finding);
  const cures: Cure[] = [];
  const wants: Change[] = [];
  const refused: { says: string; why: string }[] = [];
  const outcomes = new Set<string>();
  let tried = 0;
  let cut = false;
  /** Whether this design may be offered: its changes, or why not. */
  const look = (
    applied: Applied,
    change: Change,
    goes: CureGoes,
  ): Omit<Cure, 'says' | 'size'> | string => {
    if ('refused' in applied) return `Customize refuses it: ${applied.refused}`;
    let design: Design;
    try {
      design = inUse(applied.design);
    } catch (error) {
      return `it makes no whole design: ${(error as Error).message.slice(0, 300)}`;
    }
    if (trial.pending.length && JSON.stringify(design) === JSON.stringify(live))
      return 'it takes back all that the open change does';
    const text = createHash('sha256')
      .update(JSON.stringify([design, goes === 'first']))
      .digest('hex');
    if (outcomes.has(text)) return 'another one gives the same design';
    outcomes.add(text);
    const closed =
      storedProblem(live, used, design) ?? rightProblem(used, design);
    if (closed) return closed;
    let report: ConfigReport;
    try {
      report = checked(design, trial.people);
    } catch (error) {
      // One way that the check cannot walk takes no other way with it.
      return `the check breaks on it: ${(error as Error).name}`;
    }
    if (report.findings.some((one) => faultKey(one) === key && stands(one)))
      return 'the fault is still there';
    const blind = [...report.types].find(
      ([id, said]) => said === 'notKnown' && before.types.get(id) === 'holds',
    );
    if (blind) return `the check can follow ${seen.type(blind[0])} no more`;
    const { brings, cures: gone } = configChange(
      { findings: faults(before) },
      { findings: faults(report) },
    );
    if (brings.length) return `it brings a new one: ${brings[0]!.story}`;
    const lost = lostBy(before, report);
    if (lost) return lost;
    const changes = readChanges(used, design);
    const wrong = compiles?.(applied.design, change) ?? null;
    if (wrong !== null) return `the compiler refuses it: ${wrong}`;
    return { change, goes, design, changes, cures: gone };
  };
  /** One after another, until one may be offered. */
  const ways = function* (
    one: Proposal,
    fixed: readonly Change[],
  ): Generator<Omit<Cure, 'says' | 'size'> | string> {
    const ends = one.more?.some(({ kind }) => kind === 'declareLiveChange');
    const sent = asOneChange(one.more ?? []);
    const made = asOneChange(fixed);
    const whole = ends
      ? null
      : asOneChange([...(one.pending ?? trial.pending), ...(one.more ?? [])]);
    if (one.pending)
      // An open change is written once more, on what is live.
      yield whole
        ? look(apply(liveOf(trial), whole), whole, 'with')
        : 'Customize does not take it as one change';
    else if (!sent || !made) yield 'Customize does not take it as one change';
    else if (!trial.pending.length)
      yield look(apply(start, made), sent, 'with');
    else {
      if (whole) yield look(apply(start, made), whole, 'with');
      const alone = apply(liveOf(trial), made);
      if ('refused' in alone) yield `Customize refuses it: ${alone.refused}`;
      else {
        let then: Applied = alone;
        for (const change of trial.pending)
          then = 'design' in then ? apply(then, change) : then;
        yield look(then, sent, 'first');
      }
    }
  };
  trying: for (const way of WAYS.filter((one) => stages || !OF_STAGES.has(one)))
    for (const one of way(seen)) {
      if (tried === most) {
        cut = true;
        break trying;
      }
      // The same fix, written at another place of the change.
      if (cures.some(({ says }) => says === one.says)) continue;
      tried += 1;
      const fixed = worked(trial, one.more ?? []);
      if ('wants' in fixed) {
        wants.push(fixed.wants);
        continue;
      }
      if ('refused' in fixed) {
        refused.push({
          says: one.says,
          why: `Customize refuses it: ${fixed.refused}`,
        });
        continue;
      }
      const whys = new Set<string>();
      let found = false;
      for (const said of ways(one, fixed.more))
        if (typeof said === 'string') whys.add(said);
        else {
          cures.push({ says: one.says, size: one.size, ...said });
          found = true;
          break;
        }
      if (!found) refused.push({ says: one.says, why: [...whys].join(' / ') });
    }
  return { finding, cures: sorted(cures), tried, cut, refused, wants };
}

/** What changes something live, as the server worked it out. */
function worked(
  trial: Trial,
  more: readonly Change[],
):
  | { readonly more: readonly Change[] }
  | { readonly refused: string }
  | { readonly wants: Change } {
  const made: Change[] = [];
  for (const change of more) {
    if (change.kind !== 'declareLiveChange') {
      made.push(change);
      continue;
    }
    const said = trial.work?.(change);
    if (!said) return { wants: change };
    if ('refused' in said) return said;
    made.push(said.patch);
  }
  return { more: made };
}

/** An act that was possible in a stage, and is not any more. What nobody can
 * follow any more counts as gone too: nothing is good because it was not seen. */
function lostBy(before: ConfigReport, after: ConfigReport): string | null {
  const can = new Map(
    after.can.map(({ act, stages }) => [act.actId, new Set(stages)]),
  );
  const one = before.can.find(
    ({ act, stages }) =>
      !act.unasked && !stages.every((stage) => can.get(act.actId)?.has(stage)),
  );
  return one ? `“${one.act.label}” would be possible no more` : null;
}

/** By rule: what lets go of least, opens least and closes least comes first. */
function sorted(cures: readonly Cure[]): readonly Cure[] {
  const order = ({ changes, size }: Cure) => [
    changes.drops.length + changes.reaches.length,
    changes.opens.length + changes.money.length + changes.returns.length,
    changes.closes.length,
    size,
  ];
  return [...cures].sort((a, b) => {
    const [x, y] = [order(a), order(b)];
    return x.map((n, at) => n - y[at]!).find((n) => n !== 0) ?? 0;
  });
}
