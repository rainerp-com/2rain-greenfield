/**
 * CONFIG-1 (proof, reachable from tests alone): is there, for every thing a
 * whole design asks for, somebody or a step that can give it (WHO), of a thing
 * that exists (WHAT), in a place they can reach (WHERE), while it is still open
 * (WHEN), without needing first what comes after it (ORDER)?
 *
 * The walk reads statements (`config-contract.ts`) and nothing else: no kind of
 * block, record type, field or trade has a name here. It has two rounds. In the
 * first every stage that a move leads to counts as reached; what cannot be met
 * even then is a fault of its own. In the second a stage counts only when acts
 * lead there whose own needs are met by what was reached before. What is met in
 * the first and never in the second waits for itself: that is ORDER.
 *
 * Every other record is taken to help as much as it can, as in
 * `record-wait-ring.ts`: "does not hold" is never a guess. What hangs on two
 * stored values, on an engine's inside or on code is "not known", and "not
 * known" is never good.
 */
import { alsoOf, ASKS_NOTHING, waitsFound } from './config-blocks.js';
import {
  conditionsCan,
  operandKeyOf,
  operandsOf,
  type AskedCondition,
  type ValueDomain,
} from './config-condition.js';
import {
  configBlocks,
  type Act,
  type Approver,
  type Need,
  type Person,
  type Runs,
  type Stages,
  type Statement,
  type Want,
} from './config-contract.js';
import { byNameOnlyPermissions, selectionHolds } from './permission-by-name.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';
import { OWNER_SEAT_ROLE } from './time-clock.js';

export type Question =
  | 'what'
  | 'who'
  | 'where'
  | 'when'
  | 'order'
  | 'whole'
  | 'open'
  /** It has a box somewhere, and no box says that it will be needed. */
  | 'marked';
export interface Finding {
  readonly answer: 'doesNotHold' | 'notKnown';
  readonly question: Question;
  readonly block: string;
  /** The act, stage, run or section it is about. */
  readonly subject: string;
  /** The record type it is about; absent: the whole design. */
  readonly entityId?: string;
  /** What is asked for, by its ID; absent for a stage or a run. */
  readonly of?: string;
  /** The shortest way to stand before it, in plain words. */
  readonly story: string;
  readonly cure: string;
}
export interface ConfigReport {
  readonly verdict: 'holds' | 'doesNotHold' | 'notKnown';
  readonly findings: readonly Finding[];
  /** How many needs were asked. */
  readonly asked: number;
  /** What it takes for granted, a sentence each. */
  readonly takes: readonly string[];
  /** Decided too, and yet only a hint: nothing is stopped by it. */
  readonly hints: readonly string[];
  /** The same three answers for each record type by itself. */
  readonly types: ReadonlyMap<string, ConfigReport['verdict']>;
  /** Acts that wait for something that is wrong elsewhere, by record type: the
   * fault is told once, where it is, and these are not good either. */
  readonly waiting: ReadonlyMap<string, readonly string[]>;
  /** The acts it calls possible: in which stages, and by whom. */
  readonly can: readonly PossibleAct[];
}
export interface PossibleAct {
  readonly act: Act;
  readonly stages: readonly (string | null)[];
  readonly by: readonly string[];
  /** Values with which its conditions hold, by stage and field, where it has
   * any: an example, taken from the cases that were walked. */
  readonly with: ReadonlyMap<string | null, Readonly<Record<string, string>>>;
}
/** Work one design may cost, counted and never timed: past it, "not known". */
export const MAX_CONFIG_WORK = 20_000_000;
class TooLarge extends Error {}

/** A record type without stages stands in this one from its first day. */
const ONLY = '*';
type Can = 'yes' | 'no' | 'open';
interface Said {
  readonly can: Can;
  readonly question: Question;
  readonly why: string;
  /** Records of types it waits for, to follow a ring. */
  readonly waitsFor?: readonly {
    entityId: string;
    stateIds: readonly string[];
  }[];
}
const YES: Said = { can: 'yes', question: 'open', why: '' };

/** Everything a design's blocks state, put together once. */
export interface Whole {
  readonly acts: ReadonlyMap<string, Act>;
  readonly of: ReadonlyMap<string, readonly Act[]>;
  readonly stages: ReadonlyMap<string, Stages>;
  readonly keeps: ReadonlyMap<string, boolean>;
  /** Of a value a program fills in: all it may be, and whose it is. */
  readonly answers: ReadonlyMap<
    string,
    { readonly values: readonly string[]; readonly by: string }
  >;
  readonly runs: readonly Runs[];
  readonly open: NonNullable<Statement['open']>;
}

export function together(design: unknown): Whole {
  const acts = new Map<string, Act>();
  const stages = new Map<string, Stages>();
  const keeps = new Map<string, boolean>();
  const answers = new Map<string, { values: readonly string[]; by: string }>();
  const runs: Runs[] = [];
  const open: NonNullable<Statement['open']>[number][] = [];
  const more = new Map<string, Need[]>();
  for (const block of configBlocks()) {
    const said = block.states(design);
    for (const act of said.acts ?? []) acts.set(act.actId, act);
    for (const one of said.stages ?? []) stages.set(one.entityId, one);
    for (const one of said.keeps ?? []) {
      keeps.set(one.id, one.only === true || keeps.get(one.id) === true);
      if (one.answers && one.only)
        answers.set(one.id, { values: one.answers, by: one.by ?? one.id });
    }
    for (const { actId, need } of said.needs ?? [])
      more.set(actId, [...(more.get(actId) ?? []), need]);
    runs.push(...(said.runs ?? []));
    open.push(...(said.open ?? []));
  }
  open.push(...unstated(design));
  const also = alsoOf(design);
  for (const [actId, act] of acts)
    acts.set(actId, {
      ...act,
      needs: [...act.needs, ...(more.get(actId) ?? [])],
      ...(also.has(actId) ? { also: also.get(actId)! } : {}),
    });
  // Whoever presses an act takes the rights of what it does as well.
  for (const [actId, act] of acts) {
    if (!act.also || act.by.kind !== 'person') continue;
    const rights = act.also.flatMap((step) => {
      const by = acts.get(step.actId)?.by;
      return by?.kind === 'person' && !step.mayStay ? by.permissionIds : [];
    });
    acts.set(actId, {
      ...act,
      by: {
        ...act.by,
        permissionIds: [...new Set([...act.by.permissionIds, ...rights])],
      },
    });
  }
  const of = new Map<string, Act[]>();
  for (const act of acts.values())
    of.set(act.entityId, [...(of.get(act.entityId) ?? []), act]);
  return { acts, of, stages, keeps, answers, runs, open };
}

/**
 * Keys that ask nobody for anything, by the place they stand in, and those the
 * statements read. A key that is not here was added after the statements were
 * written: it is told as "not known" until a block states it.
 */
const node = ['kind', 'schemaVersion', 'label', 'orderKey', 'lifecycle'];
const READ_KEYS: Readonly<Record<string, readonly string[]>> = {
  entities: [
    ...['entityId', 'module', 'storage', 'companyOwnership', 'reportSource'],
    ...['accountLinkTarget', 'companyAccessIndex'],
  ],
  fields: [
    ...['fieldId', 'entity', 'fieldType', 'presence', 'numbering'],
    ...['defaultValue', 'defaultSemantics', 'businessKey', 'classification'],
    ...['collation', 'reportable', 'searchable'],
    'requiresAssistantConfirmation',
  ],
  relations: [
    ...['relationId', 'sourceEntity', 'targetEntity', 'required'],
    ...['ownership', 'cardinality', 'archiveBehavior', 'foreignKeyActions'],
    ...['joinEligibility', 'recipientScope'],
  ],
  operations: [
    ...['operationId', 'module', 'tier', 'permission', 'readBack'],
    ...['confirmation', 'effect', 'precondition', 'stagedChangeWriter'],
  ],
  stateMachines: [
    ...['machineId', 'entity', 'initialState', 'stateField', 'states'],
    'transitions',
  ],
  formulaRules: [
    ...['ruleId', 'targetId', 'boundOperationIds', 'trigger', 'absence'],
    ...['effect', 'existingRecords', 'message', 'fieldAnchors', 'predicate'],
  ],
  documentGenerations: [
    ...['operationId', 'sourceEntityId', 'gateStateIds', 'gateWhen'],
    ...['readyStateIds', 'target'],
  ],
  logicBlocks: [
    ...['logicBlockId', 'description', 'inputs', 'outputs', 'body'],
    ...['examples', 'uses', 'compiled', 'draws', 'looksUp'],
  ],
  workflows: ['workflowId', 'trigger', 'bodyDigest', 'grants'],
  documentEmails: [
    ...['entityId', 'templateId', 'customerRelationId', 'final', 'subject'],
    'words',
  ],
  staffRoles: [
    ...['roleKey', 'applicationPermissions', 'manageStaff', 'sharedNames'],
    'choices',
  ],
  operationRoleNarrowings: ['operationId', 'roleKey', 'own'],
  permissions: ['permissionId', 'action', 'resource', 'byNameOnly'],
};
const MOVE_KEYS = [
  'transitionId',
  'permission',
  'fromState',
  'toState',
  'meaning',
];

/** Parts of a design that no block has spoken for: never passed over. */
export function unstated(design: unknown): NonNullable<Statement['open']> {
  const known = new Set([
    ...configBlocks().flatMap(({ reads }) => reads),
    ...Object.keys(ASKS_NOTHING),
  ]);
  const places = new Set<string>();
  for (const [section, value] of Object.entries(design as Json)) {
    if (Array.isArray(value) ? value.length : value !== undefined)
      places.add(section);
    const plain = READ_KEYS[section];
    if (!plain || !Array.isArray(value)) continue;
    for (const row of (value as Json[]).filter(active))
      for (const key of Object.keys(row))
        if (!node.includes(key) && !plain.includes(key))
          places.add(`${section}.${key}`);
  }
  for (const machine of rows(design, 'stateMachines').filter(active))
    for (const t of rows(machine, 'transitions')) {
      for (const key of Object.keys(t))
        if (!node.includes(key) && !MOVE_KEYS.includes(key))
          places.add(`stateMachines.transitions.${key}`);
      for (const c of rows(t, 'conditions'))
        places.add(`stateMachines.transitions.conditions.${String(c.kind)}`);
    }
  return [...places]
    .filter((place) => !known.has(place))
    .map((place) => ({
      block: place,
      subject: place,
      why: `Nothing says yet what “${place}” asks for.`,
    }));
}

/** Who may do what, by role or by person. */
class Rights {
  readonly #byName: ReadonlySet<string>;
  readonly #there: ReadonlySet<string>;
  /** Whoever can hold rights: people, or one for each role and the owner. */
  readonly who: readonly (Person & { readonly many: boolean })[];
  readonly #roles: ReadonlyMap<string, 'all' | readonly string[]>;
  constructor(
    design: unknown,
    readonly people: readonly Person[] | undefined,
  ) {
    this.#byName = byNameOnlyPermissions(design);
    this.#there = new Set(
      rows(design, 'permissions')
        .filter(active)
        .map((p) => String(p.permissionId)),
    );
    const roles = rows(design, 'staffRoles');
    this.#roles = new Map(
      roles.map((r) => [
        String(r.roleKey),
        r.applicationPermissions as 'all' | string[],
      ]),
    );
    this.who = people
      ? people.map((one) => ({ ...one, many: false }))
      : [
          { name: 'the owner', owner: true, roleKeys: [], many: false },
          ...roles.map((r) => ({
            name: `somebody with the role “${String(r.label)}”`,
            roleKeys: [String(r.roleKey)],
            many: true,
          })),
        ];
  }
  there(permissionId: string): boolean {
    return this.#there.has(permissionId);
  }
  holds(one: Person, permissionId: string, not: readonly string[] = []) {
    if (!this.there(permissionId)) return false;
    if (one.owner && !not.includes(OWNER_SEAT_ROLE)) return true;
    return one.roleKeys.some(
      (key) =>
        !not.includes(key) &&
        this.#roles.has(key) &&
        selectionHolds(this.#roles.get(key)!, permissionId, this.#byName),
    );
  }
  whoDoes(act: Act) {
    const { by } = act;
    if (by.kind === 'step') return null;
    return this.who.filter(
      (one) =>
        (!by.shared || one.owner === true) &&
        by.permissionIds.every((id) => this.holds(one, id, by.notRoles)),
    );
  }
  mayApprove(approver: Approver, permissionId: string) {
    return this.who.filter((one) =>
      approver.kind === 'owner'
        ? one.owner === true
        : this.holds(one, permissionId) &&
          (approver.kind === 'anybody' ||
            one.roleKeys.includes(approver.roleKey)),
    );
  }
  /** Whether everybody's step has a person of its own, for some asker. */
  approved(want: Extract<Want, { kind: 'yes' }>, act: Act): boolean {
    const askers = this.whoDoes(act) ?? this.who;
    const steps = want.steps.map((one) =>
      this.mayApprove(one, want.permissionId),
    );
    const settle = (at: number, taken: readonly unknown[]): boolean =>
      at === steps.length ||
      steps[at]!.some(
        (one) =>
          (one.many || !taken.includes(one)) && settle(at + 1, [...taken, one]),
      );
    return askers.some((asker) => settle(0, want.alone ? [] : [asker]));
  }
}

/** A check before an action reads the record as it stood: what the action asks
 * for itself comes too late for it. A condition of the action does read it. */
const asItStood = (act: Act): Act => (act.to ? { ...act, shows: [] } : act);

class Walk {
  /** For each record type, the stages a record of it comes to stand in. */
  readonly reached = new Map<string, Set<string>>();
  /** For each act, the stages it can be done in; `null`: it makes the record. */
  readonly possible = new Map<string, Set<string | null>>();
  /** The first act that led to a stage, for the story. */
  readonly #cameBy = new Map<string, { act: Act; from: string | null }>();
  #left: number;
  readonly #relations: ReadonlyMap<string, Json>;
  readonly #fields: ReadonlyMap<string, Json>;
  readonly #machines: ReadonlyMap<string, Json>;
  readonly #labels: ReadonlyMap<string, string>;
  readonly #makers = new Map<string, Act[]>();
  readonly #givers = new Map<string, Act[]>();
  constructor(
    readonly design: unknown,
    readonly whole: Whole,
    readonly rights: Rights,
    /** Every stage that a move leads to counts as reached. */
    readonly free: boolean,
    most: number,
  ) {
    this.#left = most;
    this.#relations = new Map(
      rows(design, 'relations')
        .filter(active)
        .map((r) => [String(r.relationId), r]),
    );
    this.#fields = new Map(
      rows(design, 'fields')
        .filter(active)
        .map((f) => [String(f.fieldId), f]),
    );
    this.#machines = new Map(
      rows(design, 'stateMachines')
        .filter(active)
        .map((m) => [target(m.entity), m]),
    );
    this.#labels = new Map([
      ...rows(design, 'entities').map(
        (e) => [String(e.entityId), String(e.label)] as const,
      ),
      ...rows(design, 'fields').map(
        (f) => [String(f.fieldId), String(f.label)] as const,
      ),
      ...rows(design, 'stateMachines').flatMap((m) =>
        rows(m, 'states').map(
          (s) => [String(s.stateId), String(s.label)] as const,
        ),
      ),
    ]);
    for (const act of whole.acts.values()) {
      if (act.makes) this.#add(this.#makers, act.entityId, act);
      for (const type of act.alsoMakes ?? [])
        this.#add(this.#makers, type, act);
      for (const { id } of act.shows) this.#add(this.#givers, id, act);
    }
  }
  #add(map: Map<string, Act[]>, key: string, act: Act) {
    const list = map.get(key);
    if (list) list.push(act);
    else map.set(key, [act]);
  }
  spend(units = 1) {
    this.#left -= units;
    if (this.#left < 0) throw new TooLarge();
  }
  name(id: string): string {
    const link = this.#relations.get(id);
    return (
      this.#labels.get(id) ?? (link ? this.name(target(link.targetEntity)) : id)
    );
  }
  first(entityId: string): string {
    return this.whole.stages.get(entityId)?.initial ?? ONLY;
  }
  /** Nothing of the design makes one: an engine or an import does. */
  given(entityId: string): boolean {
    return !this.#makers.has(entityId);
  }
  at(entityId: string): ReadonlySet<string> {
    return this.reached.get(entityId) ?? new Set();
  }

  run(): this {
    for (const type of rows(this.design, 'entities').filter(active)) {
      const id = String(type.entityId);
      if (this.given(id) || this.free) this.#reach(id, this.first(id));
    }
    const acts = [...this.whole.acts.values()];
    for (let grew = true; grew;) {
      grew = false;
      for (const act of acts) {
        const from = this.#stagesOf(act);
        const can = this.possible.get(act.actId) ?? new Set();
        for (const stage of from) {
          if (can.has(stage)) continue;
          if (stage !== null && !this.at(act.entityId).has(stage)) continue;
          if (act.after && !this.possible.get(act.after)?.has(stage)) continue;
          if (!this.free && this.stoppedAt(act, stage).length) continue;
          can.add(stage);
          this.possible.set(act.actId, can);
          grew = true;
          for (const type of act.alsoMakes ?? [])
            this.#reach(type, this.first(type), act, stage);
          if (act.makes)
            this.#reach(act.entityId, this.first(act.entityId), act, null);
          if (act.to) this.#reach(act.entityId, act.to, act, stage);
          // A step moves the other record too.
          for (const step of act.also ?? []) {
            const other = this.whole.acts.get(step.actId);
            if (
              other?.to &&
              (!other.from ||
                other.from.some((one) => this.at(other.entityId).has(one)))
            )
              this.#reach(other.entityId, other.to, act, stage);
          }
        }
      }
    }
    return this;
  }
  #reach(entityId: string, stage: string, act?: Act, from?: string | null) {
    const set = this.reached.get(entityId) ?? new Set();
    if (set.has(stage)) return;
    set.add(stage);
    this.reached.set(entityId, set);
    if (act)
      this.#cameBy.set(`${entityId} ${stage}`, { act, from: from ?? null });
  }
  #stagesOf(act: Act): readonly (string | null)[] {
    return act.makes ? [null] : (act.from ?? [...this.at(act.entityId)]);
  }

  /** What stops this act in this stage; empty: somebody can do it there. */
  stoppedAt(
    act: Act,
    stage: string | null,
  ): readonly { readonly need: Need | null; readonly said: Said }[] {
    this.spend(1 + act.needs.length);
    const stops: { need: Need | null; said: Said }[] = [];
    const who = this.rights.whoDoes(act);
    if (who && !who.length)
      stops.push({
        need: null,
        said: { can: 'no', question: 'who', why: this.#nobody(act) },
      });
    for (const need of act.needs) {
      if (need.otherwise === 'warn') continue;
      const said = this.meets(act, stage, need, false);
      if (said.can === 'no') stops.push({ need, said });
    }
    const together = this.#conditions(act, stage);
    if (together) stops.push(together);
    for (const step of act.also ?? []) {
      if (step.mayStay) continue;
      const other = this.whole.acts.get(step.actId);
      if (!other) {
        stops.push({
          need: null,
          said: {
            can: 'no',
            question: 'what',
            why: `“${act.label}” also does something that is not there any more (${step.actId}).`,
          },
        });
        continue;
      }
      if (step.where.at === 'own' || !other.to) continue;
      const stands = this.at(other.entityId);
      if (stands.has(other.to)) continue;
      if (![...(other.from ?? stands)].some((one) => stands.has(one)))
        stops.push({
          need: null,
          said: {
            can: 'no',
            question: 'when',
            why: `“${act.label}” also does “${other.label}” on the linked ${this.name(other.entityId)}, which never stands where that begins.`,
            waitsFor: [
              { entityId: other.entityId, stateIds: [...(other.from ?? [])] },
            ],
          },
        });
    }
    return stops;
  }
  #nobody(act: Act): string {
    if (act.by.kind !== 'person') return '';
    const gone = act.by.permissionIds.filter((id) => !this.rights.there(id));
    return gone.length
      ? `The right “${act.label}” takes is not there any more.`
      : `Nobody holds every right “${act.label}” takes.`;
  }

  /** Whether this one need can be met, for an act in a stage. */
  meets(act: Act, stage: string | null, need: Need, everyWay: boolean): Said {
    const { want, where } = need;
    switch (want.kind) {
      case 'open':
        return { can: 'open', question: 'open', why: want.why };
      case 'never':
        return { can: 'no', question: 'what', why: want.why };
      case 'right':
        return this.rights.who.some((one) =>
          this.rights.holds(one, want.permissionId),
        )
          ? YES
          : {
              can: 'no',
              question: 'who',
              why: 'Nobody who works there holds that right.',
            };
      case 'yes':
        return this.rights.approved(want, act)
          ? YES
          : {
              can: 'no',
              question: 'who',
              why: this.#noApprover(want),
            };
      case 'settled': {
        const there = want.by.filter((id) => this.whole.acts.has(id));
        if (!there.length)
          return {
            can: 'no',
            question: 'what',
            why: 'Nothing in this design settles that.',
          };
        const acts = there.map((id) => this.whole.acts.get(id)!);
        return acts.some((one) => this.can(one))
          ? YES
          : {
              can: 'no',
              question: acts.some(
                (one) => this.rights.whoDoes(one)?.length === 0,
              )
                ? 'who'
                : 'order',
              why: `“${acts[0]!.label}” would settle that, and nobody can ever do it.`,
              waitsFor: acts.map((one) => ({
                entityId: one.entityId,
                stateIds: [...(one.from ?? [])],
              })),
            };
      }
      case 'holds':
        return YES; // all conditions of an act together: `#conditions`
      case 'filled': {
        if (where.at !== 'own') return this.#elsewhere(where, want);
        return this.#given(act, stage, want.id, everyWay);
      }
      case 'none':
        return this.#gone(act, stage, where);
      case 'some':
      case 'stage':
      case 'answer':
        if (where.at === 'own')
          return want.kind === 'answer'
            ? this.#given(act, stage, want.id, everyWay, want.values)
            : YES;
        return this.#elsewhere(where, want, act, stage, everyWay);
    }
  }
  can(act: Act): boolean {
    return (this.possible.get(act.actId)?.size ?? 0) > 0;
  }
  #noApprover(want: Extract<Want, { kind: 'yes' }>): string {
    const nobody = want.steps.find(
      (one) => !this.rights.mayApprove(one, want.permissionId).length,
    );
    if (nobody?.kind === 'role')
      return `The approver is the role “${nobody.roleKey}”, and nobody who has it holds the right to approve.`;
    return nobody
      ? 'Nobody holds the right to approve.'
      : 'Whoever asks may not approve it themself, and there is no other person who may.';
  }

  /** Whether a value is given when a record stands before this act. */
  #given(
    act: Act,
    stage: string | null,
    id: string,
    everyWay: boolean,
    values?: readonly string[],
  ): Said {
    if (!this.#fields.has(id) && !this.#relations.has(id))
      return {
        can: 'no',
        question: 'what',
        why: `“${this.name(id)}” is not there any more.`,
      };
    if (values && !this.#answers(id, values))
      return {
        can: 'no',
        question: 'what',
        why: `“${this.name(id)}” has none of the asked answers.`,
      };
    if (this.whole.keeps.has(id) || act.fills.includes(id)) return YES;
    if (act.shows.some((box) => box.id === id)) return YES;
    const givers = (this.#givers.get(id) ?? []).filter(
      (one) => one.actId !== act.actId && one.entityId === act.entityId,
    );
    if (stage === null || !givers.length)
      return {
        can: 'no',
        question: 'where',
        why: `No form, button or step lets anybody fill in “${this.name(id)}”.`,
      };
    // The stages in which it can be typed, and the ways a record begins with it.
    const open = new Set<string>();
    let begins = false;
    for (const giver of givers)
      if (giver.makes) begins ||= this.can(giver) || this.free;
      else
        for (const at of giver.from ?? this.at(act.entityId))
          if (this.free || this.possible.get(giver.actId)?.has(at))
            open.add(at);
    const filledBy = [...(this.#makers.get(act.entityId) ?? [])];
    if (open.has(stage)) return YES;
    if (!begins && !open.size)
      return {
        can: 'no',
        question: 'who',
        why: `“${this.name(id)}” has a box, and nobody can ever use it.`,
      };
    // Some way there on which it could be given is enough to go on; asked of
    // every way, one without it is a fault.
    const without = filledBy.some(
      (maker) =>
        this.can(maker) &&
        !maker.shows.some((box) => box.id === id) &&
        !maker.fills.includes(id),
    );
    if (!everyWay)
      return begins ||
        [...open].some((at) => this.#leads(act.entityId, at, stage))
        ? YES
        : this.#tooLate(act, id, stage, open);
    if (begins && !without) return YES;
    const start = this.first(act.entityId);
    if (open.has(start) || !this.#leads(act.entityId, start, stage, open))
      return YES;
    return this.#tooLate(act, id, stage, open);
  }
  #tooLate(
    act: Act,
    id: string,
    stage: string,
    open: ReadonlySet<string>,
  ): Said {
    return {
      can: 'no',
      question: 'when',
      why: `“${this.name(id)}” can be filled in only ${
        open.size
          ? `while the record is ${[...open].map((one) => this.name(one)).join(' or ')}`
          : 'when the record is made'
      }, and a record can stand in ${this.name(stage)} without it.`,
    };
  }
  #answers(id: string, values: readonly string[]): boolean {
    const options = this.#options(id);
    return !options || values.some((value) => options.includes(value));
  }
  #options(id: string): readonly string[] | undefined {
    const field = this.#fields.get(id);
    const type = field?.fieldType as Json | undefined;
    if (type?.kind === 'enumFieldType')
      return rows(type, 'options')
        .filter(active)
        .map((o) => String(o.optionId));
    return undefined;
  }
  /** Whether a record gets from one stage to another, not over `closed`. */
  #leads(
    entityId: string,
    from: string,
    to: string,
    closed: ReadonlySet<string> = new Set(),
  ): boolean {
    const seen = new Set([from]);
    for (const at of seen)
      for (const act of this.whole.of.get(entityId) ?? []) {
        this.spend();
        if (
          act.to &&
          !closed.has(at) &&
          (act.from ?? []).includes(at) &&
          (this.free || this.possible.get(act.actId)?.has(at))
        )
          seen.add(act.to);
      }
    return seen.has(to);
  }

  /** A need about other records: the one it links to, or those that link here. */
  #elsewhere(
    where: Exclude<Need['where'], { at: 'own' }>,
    want: Want,
    act?: Act,
    stage?: string | null,
    everyWay = false,
  ): Said {
    const [id, parent] = where.relationId.split(' ');
    const relation = this.#relations.get(id!);
    if (!relation)
      return {
        can: 'no',
        question: 'what',
        why: 'The link it looks over is not there any more.',
      };
    const through = parent ? this.#relations.get(parent) : undefined;
    const entityId =
      where.at === 'linked'
        ? target(relation.targetEntity)
        : target(through ? through.targetEntity : relation.sourceEntity);
    const stands = this.at(entityId);
    const words = this.name(entityId);
    if (!stands.size)
      return where.at === 'here' && where.none
        ? YES
        : {
            can: 'no',
            question: 'who',
            why: `Nobody can ever make a ${words}.`,
            waitsFor: [{ entityId, stateIds: [this.first(entityId)] }],
          };
    if (want.kind === 'some') {
      if (where.at === 'linked' || !act || stage === undefined) return YES;
      return this.#linesOpen(act, stage, relation, entityId, everyWay);
    }
    if (want.kind === 'stage') {
      const known = this.whole.stages.get(entityId);
      if (!known) return YES;
      if (!want.stateIds.some((s) => known.states.some((k) => k.stateId === s)))
        return {
          can: 'no',
          question: 'what',
          why: `${words} has none of the asked stages any more.`,
        };
      if (want.stateIds.some((s) => stands.has(s))) return YES;
      // A record that links to none passes, so its type goes on; one that does
      // link is asked about below, on every way (`everyWay`).
      if (
        where.at === 'linked' &&
        relation.required !== true &&
        !this.free &&
        !everyWay
      )
        return YES;
      return {
        can: 'no',
        question: 'when',
        why: `No ${words} ever gets to ${want.stateIds.map((s) => this.name(s)).join(' or ')}.`,
        waitsFor: [{ entityId, stateIds: want.stateIds }],
      };
    }
    if (want.kind === 'answer' || want.kind === 'filled') {
      const field = want.id;
      const machine = this.#machines.get(entityId);
      if (
        machine &&
        stateFieldIdOf(machine) === field &&
        want.kind === 'answer'
      )
        return want.values.some((v) => stands.has(v))
          ? YES
          : {
              can: 'no',
              question: 'when',
              why: `No ${words} ever gets to ${want.values.map((v) => this.name(v)).join(' or ')}.`,
              waitsFor: [{ entityId, stateIds: want.values }],
            };
      if (!this.#fields.has(field) && !this.#relations.has(field))
        return {
          can: 'no',
          question: 'what',
          why: `“${this.name(field)}” of ${words} is not there any more.`,
        };
      if (want.kind === 'answer' && !this.#answers(field, want.values))
        return {
          can: 'no',
          question: 'what',
          why: `“${this.name(field)}” of ${words} has none of the asked answers.`,
        };
      if (this.whole.keeps.has(field)) return YES;
      const givers = (this.#givers.get(field) ?? []).filter(
        (one) => one.entityId === entityId,
      );
      if (!givers.length)
        return {
          can: 'no',
          question: 'where',
          why: `No form, button or step lets anybody fill in “${this.name(field)}” of ${words}.`,
        };
      if (where.at === 'here' && act && stage !== undefined)
        return this.#linesOpen(act, stage, relation, entityId, everyWay, field);
      return givers.some((one) => this.can(one) || this.free)
        ? YES
        : {
            can: 'no',
            question: 'who',
            why: `“${this.name(field)}” of ${words} has a box, and nobody can ever use it.`,
          };
    }
    return YES;
  }
  /** Whether whatever links here can be archived while this record stands so. */
  #gone(act: Act, stage: string | null, where: Need['where']): Said {
    if (where.at === 'own') return YES;
    const relation = this.#relations.get(where.relationId);
    if (!relation) return YES;
    const entityId = target(relation.sourceEntity);
    if (!this.at(entityId).size || this.given(entityId)) return YES;
    const archive = (this.whole.of.get(entityId) ?? []).find(
      (one) =>
        one.needs.some(({ want }) => want.kind === 'none') || one.unasked,
    );
    const held = archive?.needs.some(
      ({ where: at, want }) =>
        at.at === 'linked' &&
        at.relationId === where.relationId &&
        want.kind === 'stage' &&
        stage !== null &&
        !want.stateIds.includes(stage),
    );
    return archive && !held
      ? YES
      : {
          can: 'no',
          question: 'when',
          why: `A ${this.name(entityId)} that links to it can no longer be taken away.`,
        };
  }
  /** Whether lines can still be added or filled in, or could on every way. */
  #linesOpen(
    act: Act,
    stage: string | null,
    relation: Json,
    entityId: string,
    everyWay: boolean,
    field?: string,
  ): Said {
    const writers = (this.whole.of.get(entityId) ?? []).filter((one) =>
      field ? one.shows.some((box) => box.id === field) : one.makes,
    );
    // A line is written while its record stands in certain stages: the need
    // of the writer that looks over this very link.
    const open = new Set<string>();
    for (const writer of writers) {
      if (!this.free && !this.can(writer)) continue;
      const limits = writer.needs.filter(
        (need) =>
          need.where.at === 'linked' &&
          need.where.relationId === relation.relationId &&
          need.want.kind === 'stage',
      );
      if (!limits.length) return YES;
      for (const { want } of limits)
        if (want.kind === 'stage') for (const s of want.stateIds) open.add(s);
    }
    if (stage === null || open.has(stage)) return YES;
    const start = this.first(act.entityId);
    const late: Said = {
      can: 'no',
      question: open.size ? 'when' : writers.length ? 'who' : 'where',
      why: `${field ? `“${this.name(field)}” of ${this.name(entityId)}` : this.name(entityId)} can be written only ${open.size ? `while ${this.name(act.entityId)} is ${[...open].map((s) => this.name(s)).join(' or ')}` : 'by nobody'}, and it stands in ${this.name(stage)}.`,
    };
    if (!everyWay)
      return [...open].some((at) => this.#leads(act.entityId, at, stage))
        ? YES
        : late;
    return open.has(start) || !this.#leads(act.entityId, start, stage, open)
      ? open.size
        ? YES
        : late
      : late;
  }

  /** Where a needed value is typed, if no box there says that it is a must. */
  unmarked(act: Act, need: Need): readonly Act[] {
    const { want, where } = need;
    if (want.kind !== 'filled' || where.at !== 'own' || want.asked === false)
      return [];
    const { id } = want;
    if (this.whole.keeps.has(id) || act.fills.includes(id)) return [];
    const here = act.shows.find((box) => box.id === id);
    if (here) return here.marked ? [] : [act];
    const boxes = (this.#givers.get(id) ?? []).filter(
      (one) =>
        one.actId !== act.actId &&
        one.entityId === act.entityId &&
        this.can(one),
    );
    return boxes.some((one) =>
      one.shows.some((box) => box.id === id && box.marked),
    )
      ? []
      : boxes;
  }
  /** Every condition of an act on its record's own values, together. */
  conditionsOf(act: Act): readonly Need[] {
    return act.needs.filter(
      (need) => need.want.kind === 'holds' && need.otherwise === 'refuse',
    );
  }
  /** Those, and the checks at every save: a record that stands there passed
   * them, so an action can ask only what they leave open. */
  readonly #atSave = new Map<string, readonly Need[]>();
  together(act: Act): readonly Need[] {
    const own = this.conditionsOf(act);
    if (!own.length || act.makes || (!act.to && act.shows.length)) return own;
    let saved = this.#atSave.get(act.entityId);
    if (!saved) {
      const acts = this.whole.of.get(act.entityId) ?? [];
      const edit = acts.find(
        (one) => !one.makes && !one.to && one.shows.length,
      );
      saved = edit ? this.conditionsOf(edit) : [];
      this.#atSave.set(act.entityId, saved);
    }
    return [...own, ...saved];
  }
  domain(own: Act, stage: string | null, operand: Json): ValueDomain {
    const act = asItStood(own);
    const id = String(operand.fieldId ?? operand.relationId ?? '');
    if (operand.kind === 'path') {
      const [first, ...rest] = operand.relationIds as string[];
      const relation = this.#relations.get(first!);
      const last = rest.length ? this.#relations.get(rest.at(-1)!) : relation;
      const entityId = target(last?.targetEntity);
      const linked = relation?.required !== true;
      const machine = this.#machines.get(entityId);
      if (machine && stateFieldIdOf(machine) === id)
        return {
          empty: linked,
          filled: true,
          answers: [...this.at(entityId)],
        };
      const field = this.#fields.get(id);
      const options = this.#options(id);
      return {
        empty: linked || field?.presence !== 'required',
        filled: field !== undefined,
        ...(options ? { answers: options } : {}),
      };
    }
    const machine = this.#machines.get(act.entityId);
    if (machine && stateFieldIdOf(machine) === id)
      return {
        empty: false,
        filled: true,
        answers: [stage ?? this.first(act.entityId)],
      };
    const known = this.#fields.get(id) ?? this.#relations.get(id);
    const filled =
      known !== undefined && this.#given(act, stage, id, false).can === 'yes';
    const options = this.whole.answers.get(id)?.values ?? this.#options(id);
    return {
      empty: known?.presence !== 'required' && known?.required !== true,
      // What a paper or a customer gives stands in no field of the record; its
      // own block says who gives it, or that nobody has said so yet.
      filled: known === undefined ? this.#outside(id) : filled,
      ...(options ? { answers: options } : {}),
    };
  }
  /** Named by a part of the design other than the record's own fields. */
  #outside(id: string): boolean {
    return Object.entries(this.design as Json).some(
      ([section, value]) =>
        Array.isArray(value) &&
        !['formulaRules', 'assertions'].includes(section) &&
        (value as Json[]).some((row) => row?.fieldId === id && active(row)),
    );
  }
  ask(
    act: Act,
    stage: string | null,
    needs: readonly Need[],
    /** One value of the record is exactly this. */
    given?: { readonly id: string; readonly value: string | null },
  ) {
    this.spend(needs.length);
    return conditionsCan(
      needs.map(({ want }) => want as unknown as AskedCondition),
      (operand) =>
        given &&
        given.id ===
          String(
            operand.kind === 'path'
              ? (operand.relationIds as string[])[0]
              : (operand.fieldId ?? operand.relationId),
          )
          ? given.value === null
            ? { empty: true, filled: false }
            : { empty: false, filled: true, answers: [given.value] }
          : this.domain(act, stage, operand),
    );
  }
  /** Answers of programs with which this act can never be done. */
  answersWithoutWay(act: Act, stage: string | null) {
    const needs = this.conditionsOf(act);
    if (!needs.length) return [];
    const read = new Set(
      needs.flatMap(({ want }) =>
        operandsOf((want as { predicate: unknown }).predicate)
          .filter(({ kind }) => kind !== 'path')
          .map(operandKeyOf),
      ),
    );
    return [...this.whole.answers].flatMap(([id, { values, by }]) =>
      read.has(id)
        ? values
            .filter(
              (value) =>
                this.ask(act, stage, needs, { id, value }).can === 'never',
            )
            .map((value) => ({ id, value, by }))
        : [],
    );
  }
  /** Values without which a check before an action never passes, though it
   * nowhere says that they are musts. */
  impliedMusts(act: Act, stage: string | null, need: Need): readonly Need[] {
    if (need.want.kind !== 'holds' || need.want.there) return [];
    const ids = new Set(
      operandsOf(need.want.predicate).map((operand) =>
        String(
          operand.kind === 'path'
            ? (operand.relationIds as string[])[0]
            : (operand.fieldId ?? operand.relationId),
        ),
      ),
    );
    return [...ids].flatMap((id) => {
      const known = this.#fields.get(id) ?? this.#relations.get(id);
      return known &&
        known.presence !== 'required' &&
        known.required !== true &&
        this.ask(act, stage, [need], { id, value: null }).can === 'never'
        ? [{ ...need, want: { kind: 'filled' as const, id } }]
        : [];
    });
  }
  /** Steps a program may say yes to and that can never be done then. */
  yesWithoutWay(act: Act) {
    return (act.also ?? []).flatMap((step) => {
      const other = step.ifSaid ? this.whole.acts.get(step.actId) : undefined;
      if (!step.ifSaid) return [];
      if (!other)
        return [
          {
            by: step.ifSaid,
            label: step.actId,
            why: 'It is not there any more.',
          },
        ];
      const who = this.rights.whoDoes(other);
      const stands = this.at(other.entityId);
      const why =
        who && !who.length
          ? this.#nobody(other)
          : step.where.at === 'linked' &&
              other.from &&
              !other.from.some((one) => stands.has(one)) &&
              !(other.to && stands.has(other.to))
            ? `No ${this.name(other.entityId)} ever stands where that begins.`
            : null;
      return why ? [{ by: step.ifSaid, label: other.label, why }] : [];
    });
  }
  #conditions(act: Act, stage: string | null) {
    const needs = this.together(act);
    if (!needs.length) return null;
    const answer = this.ask(act, stage, needs);
    if (answer.can !== 'never') return null;
    const alone = needs.find(
      (need) => this.ask(act, stage, [need]).can === 'never',
    );
    // Two that cannot both hold: the smallest pair is named.
    let pair: readonly Need[] = needs;
    if (!alone)
      outer: for (const [at, one] of needs.entries())
        for (const other of needs.slice(at + 1))
          if (this.ask(act, stage, [one, other]).can === 'never') {
            pair = [one, other];
            break outer;
          }
    const need = alone ?? pair[0]!;
    const waitsFor = needs.flatMap((one) =>
      operandsOf((one.want as { predicate: unknown }).predicate).flatMap(
        (operand) => {
          if (operand.kind !== 'path') return [];
          const last = this.#relations.get(
            (operand.relationIds as string[]).at(-1)!,
          );
          return last
            ? [{ entityId: target(last.targetEntity), stateIds: [] }]
            : [];
        },
      ),
    );
    return {
      need,
      said: {
        can: 'no' as const,
        question: this.#blames(act, stage, alone ? [need] : pair),
        why: alone
          ? `No record that stands there can pass “${String(need.says)}”.`
          : `Two checks can never both pass: ${pair.map((one) => one.says).join('; ')}.`,
        ...(waitsFor.length ? { waitsFor } : {}),
      },
    };
  }
  /** If the values could be filled in, would it hold? Then it is a box. */
  #blames(act: Act, stage: string | null, needs: readonly Need[]): Question {
    const free = conditionsCan(
      needs.map(({ want }) => want as unknown as AskedCondition),
      (operand) => {
        const own = this.domain(act, stage, operand);
        const known = this.#fields.has(String(operand.fieldId));
        return operand.kind === 'path'
          ? own
          : { ...own, filled: known || own.filled };
      },
    );
    if (free.can === 'never') return 'what';
    const shut = needs
      .flatMap((need) =>
        operandsOf((need.want as { predicate: unknown }).predicate),
      )
      .filter((one) => one.kind !== 'path')
      .map((one) => this.#given(act, stage, operandKeyOf(one), false))
      .find((one) => one.can === 'no');
    return shut?.question ?? 'where';
  }

  /** How somebody comes to stand in a stage, in their own words. */
  story(entityId: string, stage: string | null): string {
    const said: string[] = [];
    let at: string | null = stage;
    const seen = new Set<string>();
    while (at !== null && !seen.has(at)) {
      seen.add(at);
      const by = this.#cameBy.get(`${entityId} ${at}`);
      if (!by) break;
      said.unshift(
        by.act.makes
          ? `Somebody makes a ${this.name(entityId)}`
          : by.act.entityId === entityId
            ? `presses “${by.act.label}”`
            : `“${by.act.label}” on ${this.name(by.act.entityId)} brings it there`,
      );
      if (by.act.entityId !== entityId) break;
      at = by.from;
    }
    const where =
      stage === null || stage === ONLY ? '' : ` It is ${this.name(stage)} now.`;
    return said.length
      ? `${said.join(', ')}.${where}`
      : stage === null
        ? `Somebody wants to make a ${this.name(entityId)}.`
        : `There is a ${this.name(entityId)}.${where}`;
  }
}

const ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const ID_KEYS = [
  ['entities', 'entityId'],
  ['fields', 'fieldId'],
  ['relations', 'relationId'],
  ['operations', 'operationId'],
  ['queries', 'queryId'],
  ['permissions', 'permissionId'],
] as const;
/** What something of the design names that was taken off, or never was. */
function goneNames(design: unknown): readonly Finding[] {
  const alive = new Map<string, boolean>();
  for (const [section, key] of ID_KEYS)
    for (const row of rows(design, section))
      alive.set(String(row[key]), active(row));
  for (const machine of rows(design, 'stateMachines')) {
    for (const s of rows(machine, 'states'))
      alive.set(String(s.stateId), active(machine));
    for (const t of rows(machine, 'transitions'))
      alive.set(String(t.transitionId), active(machine));
  }
  // Some sections define what they name: a total its own field, a paper its own.
  const defined = new Set<string>();
  for (const [section, value] of Object.entries(design as Json)) {
    if (!Array.isArray(value)) continue;
    for (const row of value as Json[]) {
      if (!row || typeof row !== 'object' || !active(row)) continue;
      for (const key of ['fieldId', 'operationId', 'id'])
        if (typeof row[key] === 'string') defined.add(row[key]);
      const name = String(row.queryId ?? '');
      // What a reader of an engine gives is named after the reader.
      if (section === 'queries')
        defined.add(name.replace(':query.', ':field.'));
    }
  }
  const KIND =
    /:(entity|field|relation|operation|query|permission|state|transition)\./u;
  const own = new Set(
    [...alive.keys()].map((id) => id.slice(0, id.indexOf(':'))),
  );
  const found = new Map<string, Finding>();
  const visit = (value: unknown, at: string, subject: string): void => {
    if (typeof value === 'string') {
      if (!ID.test(value) || !KIND.test(value)) return;
      if (!own.has(value.slice(0, value.indexOf(':')))) return;
      if (alive.get(value) ?? defined.has(value)) return;
      if (found.has(`${subject} ${value}`)) return;
      found.set(`${subject} ${value}`, {
        answer: 'doesNotHold',
        question: 'what',
        block: at,
        subject,
        of: value,
        story: `${at} of “${subject}” names ${value}, which ${alive.has(value) ? 'was taken off' : 'is not there'}.`,
        cure: 'Choose another one, or take off what names it.',
      });
      return;
    }
    if (Array.isArray(value)) {
      for (const one of value) visit(one, at, subject);
      return;
    }
    if (value && typeof value === 'object')
      for (const one of Object.values(value)) visit(one, at, subject);
  };
  for (const [section, value] of Object.entries(design as Json)) {
    if (section === 'assertions' || section === 'impactAnalyses') continue;
    for (const row of Array.isArray(value) ? (value as Json[]) : [value]) {
      if (!row || typeof row !== 'object' || !active(row as Json)) continue;
      const known = row as Json;
      const name = Object.entries(known).find(
        ([key, v]) => /Id$/u.test(key) && typeof v === 'string',
      )?.[1];
      visit(known, section, String(name ?? known.roleKey ?? section));
    }
  }
  return [...found.values()];
}

/** Workflows that can start each other with nobody in between. */
function rounds(
  whole: Whole,
  name: (id: string) => string,
  can: (act: Act) => boolean,
) {
  const found: Finding[] = [];
  const next = (run: Runs): Runs[] =>
    whole.runs.filter((other) =>
      run.does.some((id) => {
        const act = whole.acts.get(id);
        if (!act) return false;
        const by = other.startedBy;
        return 'makes' in by
          ? act.makes === true && act.entityId === by.makes
          : 'entersStage' in by
            ? act.entityId === by.entityId &&
              (act.to === by.entersStage ||
                (act.makes === true &&
                  whole.stages.get(act.entityId)?.initial === by.entersStage))
            : false;
      }),
    );
  for (const run of whole.runs) {
    const path = new Map<Runs, Runs>();
    const queue = [run];
    for (const at of queue)
      for (const to of next(at)) {
        if (path.has(to)) continue;
        path.set(to, at);
        queue.push(to);
      }
    if (!path.has(run)) continue;
    const ring = [run];
    for (let at = path.get(run)!; at !== run; at = path.get(at)!)
      ring.unshift(at);
    if (ring.some((one) => one.runId < run.runId)) continue;
    const decides = ring.some((one) => one.decides);
    found.push({
      answer: decides ? 'notKnown' : 'doesNotHold',
      question: 'whole',
      block: run.block,
      subject: run.runId,
      story: `${ring.map((one) => `“${one.label}”`).join(' starts ')} starts “${run.label}” again, with nobody in between.${decides ? ' Whether it stops by itself stands in its code; the platform stops it after a few rounds.' : ''}`,
      cure: 'Let one of them start from something else, or put a person in between.',
    });
  }
  // What it puts before a person has to be possible for one, or it waits.
  for (const run of whole.runs)
    for (const id of run.proposes) {
      const act = whole.acts.get(id);
      if (act && !can(act))
        found.push({
          answer: 'doesNotHold',
          question: 'who',
          block: run.block,
          subject: run.runId,
          of: id,
          story: `“${run.label}” asks somebody to do “${act.label}” and waits for the answer. Nobody can ever do it.`,
          cure: 'Let somebody do that, or let the workflow ask for something else.',
        });
    }
  // What a run may do or propose has to be there.
  for (const run of whole.runs)
    for (const id of [...run.does, ...run.proposes])
      if (!whole.acts.has(id))
        found.push({
          answer: 'doesNotHold',
          question: 'what',
          block: run.block,
          subject: run.runId,
          of: id,
          story: `“${run.label}” starts, and what it wants to do (${name(id)}) is not there any more.`,
          cure: 'Save the workflow again with something that is there, or take it off.',
        });
  return found;
}

export function checkConfig(
  design: unknown,
  {
    people,
    most = MAX_CONFIG_WORK,
  }: { readonly people?: readonly Person[]; readonly most?: number } = {},
): ConfigReport {
  const takes = people
    ? []
    : [
        'Who works there was not given: one owner is taken for granted, and for each role as many people as are needed.',
      ];
  try {
    return walked(design, people, takes, most);
  } catch (error) {
    if (!(error instanceof TooLarge)) throw error;
    return {
      verdict: 'notKnown',
      findings: [
        {
          answer: 'notKnown',
          question: 'open',
          block: 'the check',
          subject: 'the whole design',
          story: 'The design is too large to follow to the end.',
          cure: 'Check its parts one by one.',
        },
      ],
      asked: 0,
      takes,
      types: new Map(),
      hints: [],
      waiting: new Map(),
      can: [],
    };
  }
}

function walked(
  design: unknown,
  people: readonly Person[] | undefined,
  takes: readonly string[],
  most: number,
): ConfigReport {
  const whole = together(design);
  const rights = new Rights(design, people);
  const free = new Walk(design, whole, rights, true, most).run();
  const real = new Walk(design, whole, rights, false, most).run();
  const findings: Finding[] = [...goneNames(design)];
  let asked = 0;
  const seen = new Set<string>();
  const add = (one: Finding) => {
    const about = one.entityId ?? whole.acts.get(one.subject)?.entityId;
    if (about) one = { ...one, entityId: about };
    const key = [one.subject, one.of, one.question, one.block].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    findings.push(one);
  };
  /** True, and perhaps meant so: told as a hint, and no answer. */
  const hints = new Map<string, string>();
  const follows = new Map<string, string[]>();
  const later: {
    act: Act;
    stage: string | null;
    said: Said;
    need: Need | null;
  }[] = [];

  for (const act of whole.acts.values()) {
    const stages = act.makes
      ? [null]
      : (act.from ?? [...free.at(act.entityId)]).filter((s) =>
          free.at(act.entityId).has(s),
        );
    for (const stage of stages) {
      const stands = stage === null || real.at(act.entityId).has(stage);
      const primary =
        act.by.kind === 'step' || act.unasked ? [] : free.stoppedAt(act, stage);
      if (act.by.kind === 'step' || act.unasked) continue;
      asked += act.needs.length + 1;
      for (const { need, said } of primary) {
        add({
          answer: 'doesNotHold',
          question: said.question,
          block: need?.block ?? act.block,
          subject: act.actId,
          ...(need && 'id' in need.want ? { of: need.want.id } : {}),
          story: `${free.story(act.entityId, stage)} “${act.label}”: ${need ? `${need.says}. ` : ''}${said.why}`,
          cure:
            need?.cure ??
            (said.question === 'who'
              ? 'Give one role every right the action takes.'
              : 'Take the step off the action.'),
        });
      }
      // On every way there, not only on a good one.
      for (const need of act.needs) {
        if (need.otherwise === 'warn' || primary.some((p) => p.need === need))
          continue;
        const boxes = stands ? real.unmarked(act, need) : [];
        if (boxes.length)
          add({
            answer: 'doesNotHold',
            question: 'marked',
            block: need.block,
            subject: act.actId,
            ...('id' in need.want ? { of: need.want.id } : {}),
            story: `${real.story(act.entityId, stage)} “${act.label}”: ${need.says}. The box in ${boxes.map(({ label }) => `“${label}”`).join(' and ')} may stay empty, and does not say that it is needed ${boxes.includes(act) ? 'there' : `for “${act.label}”`}.`,
            cure: boxes.includes(act)
              ? need.cure
              : `Let “${act.label}” ask for it itself, or make it a must.`,
          });
        const said = real.meets(act, stage, need, true);
        // What another record waits for is that record's own fault, or a ring.
        if (said.can === 'no' && said.waitsFor?.length) {
          follows.set(act.entityId, [
            ...(follows.get(act.entityId) ?? []),
            act.label,
          ]);
          continue;
        }
        if (stands && said.can === 'no' && said.question === 'when') {
          add({
            answer: 'doesNotHold',
            question: 'when',
            block: need.block,
            subject: act.actId,
            ...('id' in need.want ? { of: need.want.id } : {}),
            story: `${real.story(act.entityId, stage)} “${act.label}”: ${need.says}. ${said.why}`,
            cure: need.cure,
          });
        } else if (said.can === 'open')
          add({
            answer: 'notKnown',
            question: 'open',
            block: need.block,
            subject: act.actId,
            story: `“${act.label}”: ${need.says}. ${said.why}`,
            cure: need.cure,
          });
      }
      if (stands && !primary.length) {
        for (const need of real.conditionsOf(act)) {
          if (real.ask(act, stage, [need]).can === 'never') continue;
          for (const must of real.impliedMusts(act, stage, need)) {
            const boxes = real.unmarked(asItStood(act), must);
            if (boxes.length && must.want.kind === 'filled')
              add({
                answer: 'doesNotHold',
                question: 'marked',
                block: need.block,
                subject: act.actId,
                of: must.want.id,
                story: `${real.story(act.entityId, stage)} “${act.label}”: ${need.says}, and it never passes while “${real.name(must.want.id)}” is empty. The box in ${boxes.map(({ label }) => `“${label}”`).join(' and ')} may stay empty, and does not say so.`,
                cure: `Make “${real.name(must.want.id)}” a must, or let the check pass while it is empty.`,
              });
          }
          const all = real.ask(act, stage, [need]);
          if (all.can !== 'tooMany' && all.canFail === 'never')
            hints.set(
              `${act.actId} ${need.says}`,
              `“${act.label}”: ${need.says}. It always does, so it checks nothing.`,
            );
        }
        for (const { id, value, by } of real.answersWithoutWay(act, stage))
          add({
            answer: 'doesNotHold',
            question: 'what',
            block: 'own code',
            subject: act.actId,
            of: id,
            story: `“${by}” may answer “${real.name(value)}” for “${real.name(id)}”. Then “${act.label}” can never pass its checks.`,
            cure: 'Let the program not answer that, or change the check.',
          });
        for (const { by, label, why } of real.yesWithoutWay(act))
          add({
            answer: 'doesNotHold',
            question: 'what',
            block: 'own code',
            subject: act.actId,
            of: by,
            story: `“${by}” may ask for “${label}” when somebody presses “${act.label}”. ${why} The whole press is refused then.`,
            cure: 'Take that step off the rule, or let the other record get there.',
          });
      }
      if (stands && !primary.length)
        for (const need of real.conditionsOf(act)) {
          const answer = real.ask(act, stage, [need]);
          if (answer.can === 'maybe' || answer.can === 'tooMany')
            add({
              answer: 'notKnown',
              question: 'open',
              block: need.block,
              subject: act.actId,
              of: need.says,
              story: `“${act.label}”: ${need.says}. ${answer.can === 'maybe' ? 'It compares two stored values, so it may pass or not.' : `It has ${String(answer.cases)} cases, more than are followed.`}`,
              cure: 'Compare with a fixed value, or let the check only warn.',
            });
        }
      if (!primary.length && !real.possible.get(act.actId)?.has(stage)) {
        if (!stands) {
          follows.set(act.entityId, [
            ...(follows.get(act.entityId) ?? []),
            act.label,
          ]);
          continue;
        }
        for (const { need, said } of real.stoppedAt(act, stage))
          later.push({ act, stage, said, need });
      }
    }
  }
  // What only the second round stops: a ring, or the consequence of a fault.
  const faulty = new Set(findings.map(({ subject }) => subject));
  /** The acts that would bring a record to where another waits for it. */
  const behind = (one: (typeof later)[number]) => {
    const entities = new Set(
      (one.said.waitsFor ?? []).map(({ entityId }) => entityId),
    );
    return {
      waiting: later.filter((other) => entities.has(other.act.entityId)),
      fault: [...whole.acts.values()].some(
        (act) => entities.has(act.entityId) && faulty.has(act.actId),
      ),
    };
  };
  for (const one of later) {
    const reach = new Set([one]);
    let fault = false;
    let ring: (typeof later)[number] | undefined;
    for (const at of reach) {
      const { waiting, fault: found } = behind(at);
      fault ||= found;
      for (const other of waiting) {
        if (other === one) ring ??= at;
        reach.add(other);
      }
    }
    if (!ring && fault) {
      follows.set(one.act.entityId, [
        ...(follows.get(one.act.entityId) ?? []),
        one.act.label,
      ]);
      continue;
    }
    if (!ring && [...reach].slice(1).some((r) => r !== one)) {
      follows.set(one.act.entityId, [
        ...(follows.get(one.act.entityId) ?? []),
        one.act.label,
      ]);
      continue;
    }
    const partner = ring && ring !== one ? ring : undefined;
    add({
      answer: 'doesNotHold',
      question: 'order',
      block: one.need?.block ?? one.act.block,
      subject: one.act.actId,
      story: `${real.story(one.act.entityId, one.stage)} “${one.act.label}”: ${one.need ? `${one.need.says}. ` : ''}${one.said.why}${partner ? ` That waits in its turn: “${partner.act.label}” on ${real.name(partner.act.entityId)}: ${partner.need?.says ?? partner.said.why}.` : ' It waits for itself.'}`,
      cure: one.need?.cure ?? 'Change one of the two.',
    });
  }

  // The whole: every stage is reached, and has a way on.
  for (const [entityId, { states }] of whole.stages) {
    const acts = whole.of.get(entityId) ?? [];
    for (const { stateId, label, end } of states) {
      asked += 1;
      const engines = acts.some(
        (act) => act.by.kind === 'step' && act.to === stateId,
      );
      if (engines && !real.at(entityId).has(stateId)) {
        continue; // an engine's stage that no part of this design uses
      }
      const structurally =
        free.at(entityId).has(stateId) ||
        [...whole.acts.values()].some((act) =>
          act.also?.some((s) => whole.acts.get(s.actId)?.to === stateId),
        );
      if (!structurally) {
        add({
          answer: 'doesNotHold',
          question: 'whole',
          block: 'stage',
          entityId,
          subject: stateId,
          story: `Nothing ever brings a ${real.name(entityId)} to “${label}”.`,
          cure: `Add an action that leads to “${label}”, or take the stage off.`,
        });
        continue;
      }
      if (!real.at(entityId).has(stateId)) continue; // follows from a fault
      const on = acts.filter((act) => act.to && act.from?.includes(stateId));
      if (!on.length && !end) {
        add({
          answer: 'doesNotHold',
          question: 'whole',
          block: 'stage',
          entityId,
          subject: stateId,
          story: `${real.story(entityId, stateId)} “${label}” is no end, and no action leads on from it.`,
          cure: `Add an action that leads on from “${label}”, or say that the work ends there.`,
        });
        continue;
      }
    }
  }
  for (const wait of waitsFound(design)) {
    add({
      answer: 'doesNotHold',
      question: 'order',
      block: 'waits for each other',
      subject: wait.subject,
      story: wait.rule,
      cure: 'Change one of the two.',
    });
  }
  findings.push(
    ...rounds(
      whole,
      (id) => real.name(id),
      (act) => real.can(act),
    ),
  );
  for (const { block, subject, why, entityId } of whole.open)
    add({
      ...(entityId ? { entityId } : {}),
      answer: 'notKnown',
      question: 'open',
      block,
      subject,
      story: why,
      cure: 'Let the block state it.',
    });
  const bad = findings.some(({ answer }) => answer === 'doesNotHold');
  return {
    verdict: bad ? 'doesNotHold' : findings.length ? 'notKnown' : 'holds',
    findings,
    waiting: new Map(
      [...follows].map(([id, labels]) => [id, [...new Set(labels)]]),
    ),
    asked,
    takes,
    hints: [...hints.values()],
    types: new Map(
      rows(design, 'entities')
        .filter(active)
        .map(({ entityId }) => {
          const own = findings.filter(
            (one) => one.entityId === entityId || one.subject === entityId,
          );
          return [
            String(entityId),
            // Its own acts wait for something that is wrong elsewhere.
            follows.has(String(entityId)) ||
            own.some(({ answer }) => answer === 'doesNotHold')
              ? 'doesNotHold'
              : own.length
                ? 'notKnown'
                : 'holds',
          ] as const;
        }),
    ),
    can: [...real.possible].map(([actId, stages]) => {
      const act = whole.acts.get(actId)!;
      return {
        act,
        stages: [...stages],
        by: (rights.whoDoes(act) ?? []).map(({ name }) => name),
        with: new Map(
          real.together(act).length
            ? [...stages].flatMap((stage) => {
                const said = real.ask(act, stage, real.together(act));
                return said.can !== 'tooMany' && said.example
                  ? [[stage, said.example] as const]
                  : [];
              })
            : [],
        ),
      };
    }),
  };
}

/** Every fault once, whatever its story says now. */
const keyOf = ({ answer, question, block, subject, of }: Finding) =>
  [answer, question, block, subject, of ?? ''].join('|');
/**
 * What one change brings, and what it cures: a design that was not good before
 * is never refused for that when somebody changes something else. A change may
 * be of the design or of the people (somebody leaves, a role is taken away).
 */
export function configChange(
  before: ConfigReport,
  after: ConfigReport,
): { readonly brings: readonly Finding[]; readonly cures: readonly Finding[] } {
  const less = (one: ConfigReport, other: ConfigReport) => {
    const known = new Set(other.findings.map(keyOf));
    return one.findings.filter((finding) => !known.has(keyOf(finding)));
  };
  return { brings: less(after, before), cures: less(before, after) };
}
