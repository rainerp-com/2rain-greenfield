/**
 * WORKFLOW-ACTIONS-1: the runner of a compiled automation rule
 * (packages/customization/src/automation-rule.ts compiles it).
 *
 * The runner owns the rules that keep a run safe; the ports own storage and
 * the real operations:
 *
 *  - one run per (rule, occurrence): a trigger delivered twice (a date
 *    reached, a retried event) finds its run and does nothing more;
 *  - every operation step is authorized, before it is dispatched, for the
 *    person who caused the trigger, or for the service role the owner named on
 *    a date rule; the run never borrows anyone else's authority;
 *  - every operation is dispatched with a key derived from (rule, occurrence,
 *    step), so a retried step replays the operation's own receipt;
 *  - an atomic rule runs all its operation steps inside ONE unit: a refused
 *    or failing step aborts the unit, so nothing it did is kept; the failure
 *    is then recorded in a unit of its own;
 *  - a step-by-step rule commits each step with its progress; a failed step
 *    stops the run at that step, and `retry` resumes there;
 *  - an approval step leaves a pending decision for a role; only a holder of
 *    that role decides, and who decided is recorded;
 *  - every start, step, refusal, decision and completion is an audit entry on
 *    the triggering record.
 */
import { createHash } from 'node:crypto';

import type {
  RegisteredOperationDefinition,
  RegisteredOperationInputContract,
} from './semantic-operation-gateway.js';

export type AutomationJson =
  | string
  | number
  | boolean
  | null
  | readonly AutomationJson[]
  | { readonly [key: string]: AutomationJson };

type ValueSource =
  | { readonly from: 'trigger'; readonly field: string }
  | { readonly from: 'step'; readonly stepId: string; readonly field: string }
  | { readonly from: 'value'; readonly value: string | number | boolean };

/** The compiled plan (the shape compileAutomationRules returns). */
export interface AutomationRunPlan {
  readonly ruleId: string;
  readonly label: string;
  readonly digest: string;
  readonly trigger: { readonly kind: string; readonly recordTypeId: string };
  readonly execution: 'atomic' | 'stepByStep';
  readonly runAs:
    | { readonly kind: 'triggeringPerson' }
    | { readonly kind: 'serviceRole'; readonly roleKey: string };
  readonly steps: readonly (
    | {
        readonly kind: 'operation';
        readonly stepId: string;
        readonly operationId: string;
        readonly permissionId: string;
        readonly inputs: readonly {
          readonly key: string;
          readonly value: ValueSource;
        }[];
      }
    | {
        readonly kind: 'approval';
        readonly stepId: string;
        readonly roleKey: string;
        readonly label: string;
      }
    | {
        readonly kind: 'startRule';
        readonly stepId: string;
        readonly ruleId: string;
      }
  )[];
}

/** One delivery of a trigger. `eventId` is stable per occurrence. */
export interface AutomationOccurrence {
  readonly ruleId: string;
  readonly eventId: string;
  readonly recordTypeId: string;
  readonly recordId: string;
  readonly legalEntityId: string;
  /** The person whose committed action caused it; null for a date reached. */
  readonly causedBy: string | null;
  /** The triggering record's stored values, read when the trigger fired. */
  readonly record: Readonly<Record<string, AutomationJson>>;
}

export type AutomationRunStatus =
  'RUNNING' | 'WAITING' | 'COMPLETED' | 'FAILED' | 'DECLINED';

export interface AutomationRun {
  readonly runId: string;
  readonly ruleId: string;
  readonly ruleDigest: string;
  readonly eventId: string;
  readonly occurrence: AutomationOccurrence;
  /** Whose authority every step uses (resolved once, at the start). */
  readonly principalId: string;
  readonly status: AutomationRunStatus;
  /** Index of the next step to run (all done when equal to the length). */
  readonly nextStep: number;
  readonly outputs: Readonly<
    Record<string, Readonly<Record<string, AutomationJson>>>
  >;
  readonly failure: { readonly stepId: string; readonly reason: string } | null;
}

export interface AutomationPendingDecision {
  readonly runId: string;
  readonly stepId: string;
  readonly roleKey: string;
  readonly label: string;
  readonly decidedBy: string | null;
  readonly decision: 'approved' | 'declined' | null;
}

export interface AutomationAuditEntry {
  readonly runId: string;
  readonly ruleId: string;
  readonly recordTypeId: string;
  readonly recordId: string;
  readonly principalId: string;
  readonly event:
    | 'started'
    | 'stepDone'
    | 'stepRefused'
    | 'waiting'
    | 'decided'
    | 'completed'
    | 'failed'
    | 'retried';
  readonly stepId: string | null;
  readonly detail: string | null;
}

export type AutomationDispatchResult =
  | {
      readonly outcome: 'succeeded';
      readonly output: Readonly<Record<string, AutomationJson>>;
    }
  | { readonly outcome: 'refused'; readonly reason: string };

/** The storage and operations one unit (one transaction) sees. */
export interface AutomationUnit {
  findRun(ruleId: string, eventId: string): Promise<AutomationRun | null>;
  readRun(runId: string): Promise<AutomationRun | null>;
  saveRun(run: AutomationRun): Promise<void>;
  readDecision(
    runId: string,
    stepId: string,
  ): Promise<AutomationPendingDecision | null>;
  saveDecision(decision: AutomationPendingDecision): Promise<void>;
  audit(entry: AutomationAuditEntry): Promise<void>;
  /** The published operation, through the same gateway a request uses. */
  dispatch(request: {
    readonly operationId: string;
    readonly principalId: string;
    readonly legalEntityId: string;
    readonly idempotencyKey: string;
    readonly input: Readonly<Record<string, AutomationJson>>;
  }): Promise<AutomationDispatchResult>;
}

export interface AutomationPorts {
  /** Run `work` in one transaction; a throw rolls every write of it back. */
  unit<T>(work: (unit: AutomationUnit) => Promise<T>): Promise<T>;
  /** The current policy decision for this principal, permission and company. */
  authorize(request: {
    readonly principalId: string;
    readonly permissionId: string;
    readonly operationId: string;
    readonly legalEntityId: string;
  }): Promise<boolean>;
  /** The principal the owner explicitly assigned to a service role, if any. */
  serviceRolePrincipal(
    roleKey: string,
    legalEntityId: string,
  ): Promise<string | null>;
  holdsRole(
    principalId: string,
    roleKey: string,
    legalEntityId: string,
  ): Promise<boolean>;
  newRunId(): string;
}

export type AutomationStartResult =
  | { readonly status: 'started'; readonly run: AutomationRun }
  | { readonly status: 'alreadyRan'; readonly run: AutomationRun }
  | { readonly status: 'refused'; readonly reason: string };

class UnitAbort extends Error {
  constructor(
    readonly stepId: string,
    readonly reason: string,
  ) {
    super(`automation step ${stepId} failed: ${reason}`);
  }
}

class StepFailure extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

/** The idempotency key of one step of one occurrence of one rule. */
export function automationStepKey(
  ruleId: string,
  eventId: string,
  stepId: string,
): string {
  return createHash('sha256')
    .update(`northstar.automation-step/v1\0${ruleId}\0${eventId}\0${stepId}`)
    .digest('hex');
}

export class AutomationRuleRunner {
  readonly #plans: ReadonlyMap<string, AutomationRunPlan>;

  constructor(
    plans: readonly AutomationRunPlan[],
    private readonly ports: AutomationPorts,
  ) {
    this.#plans = new Map(plans.map((plan) => [plan.ruleId, plan]));
  }

  /** Deliver one trigger occurrence. Replay-safe per (rule, eventId). */
  async start(
    occurrence: AutomationOccurrence,
  ): Promise<AutomationStartResult> {
    const plan = this.#plans.get(occurrence.ruleId);
    if (!plan) return { status: 'refused', reason: 'unknown-rule' };
    if (plan.trigger.recordTypeId !== occurrence.recordTypeId)
      return { status: 'refused', reason: 'record-type-mismatch' };
    let principalId: string | null;
    if (plan.runAs.kind === 'serviceRole') {
      if (occurrence.causedBy !== null)
        return { status: 'refused', reason: 'service-role-for-a-person' };
      principalId = await this.ports.serviceRolePrincipal(
        plan.runAs.roleKey,
        occurrence.legalEntityId,
      );
      if (principalId === null)
        return { status: 'refused', reason: 'service-role-unassigned' };
    } else {
      principalId = occurrence.causedBy;
      if (principalId === null)
        return { status: 'refused', reason: 'no-triggering-person' };
    }
    const actor = principalId;
    const begun = await this.ports.unit(async (unit) => {
      const existing = await unit.findRun(plan.ruleId, occurrence.eventId);
      if (existing) return { status: 'alreadyRan' as const, run: existing };
      const run: AutomationRun = {
        runId: this.ports.newRunId(),
        ruleId: plan.ruleId,
        ruleDigest: plan.digest,
        eventId: occurrence.eventId,
        occurrence,
        principalId: actor,
        status: 'RUNNING',
        nextStep: 0,
        outputs: {},
        failure: null,
      };
      await unit.saveRun(run);
      await unit.audit(entry(run, 'started', null, plan.digest));
      return { status: 'started' as const, run };
    });
    if (begun.status === 'alreadyRan') return begun;
    return {
      status: 'started',
      run: await this.#advance(plan, begun.run.runId),
    };
  }

  /** Resume a step-by-step run from its failed step, with the same keys. */
  async retry(runId: string): Promise<AutomationRun> {
    const run = await this.ports.unit((unit) => unit.readRun(runId));
    if (!run) throw new Error('unknown automation run');
    if (run.status !== 'FAILED') return run;
    const plan = this.#planOf(run);
    await this.ports.unit(async (unit) => {
      const resumed = { ...run, status: 'RUNNING' as const, failure: null };
      await unit.saveRun(resumed);
      await unit.audit(
        entry(resumed, 'retried', run.failure?.stepId ?? null, null),
      );
    });
    return this.#advance(plan, runId);
  }

  /** A holder of the step's role decides a pending approval. */
  async decide(
    runId: string,
    stepId: string,
    deciderId: string,
    decision: 'approved' | 'declined',
  ): Promise<AutomationRun> {
    const run = await this.ports.unit((unit) => unit.readRun(runId));
    if (!run) throw new Error('unknown automation run');
    const plan = this.#planOf(run);
    const step = plan.steps[run.nextStep];
    if (
      run.status !== 'WAITING' ||
      step?.kind !== 'approval' ||
      step.stepId !== stepId
    )
      throw new Error('no pending decision for this step');
    if (
      !(await this.ports.holdsRole(
        deciderId,
        step.roleKey,
        run.occurrence.legalEntityId,
      ))
    )
      throw new Error('the decider does not hold the deciding role');
    const decided = await this.ports.unit(async (unit) => {
      const pending = await unit.readDecision(runId, stepId);
      if (!pending || pending.decision !== null)
        throw new Error('no pending decision for this step');
      await unit.saveDecision({ ...pending, decidedBy: deciderId, decision });
      const next: AutomationRun =
        decision === 'approved'
          ? { ...run, status: 'RUNNING', nextStep: run.nextStep + 1 }
          : { ...run, status: 'DECLINED' };
      await unit.saveRun(next);
      await unit.audit({
        ...entry(next, 'decided', stepId, decision),
        principalId: deciderId,
      });
      return next;
    });
    return decided.status === 'RUNNING' ? this.#advance(plan, runId) : decided;
  }

  #planOf(run: AutomationRun): AutomationRunPlan {
    const plan = this.#plans.get(run.ruleId);
    if (!plan || plan.digest !== run.ruleDigest)
      throw new Error('the rule changed since this run started');
    return plan;
  }

  async #advance(
    plan: AutomationRunPlan,
    runId: string,
  ): Promise<AutomationRun> {
    let run = (await this.ports.unit((unit) => unit.readRun(runId)))!;
    const started: AutomationOccurrence[] = [];
    while (run.status === 'RUNNING' && run.nextStep < plan.steps.length) {
      const step = plan.steps[run.nextStep]!;
      if (step.kind === 'approval') {
        run = await this.#wait(run, step);
        break;
      }
      run =
        plan.execution === 'atomic'
          ? await this.#runUnit(plan, run, started)
          : await this.#runStep(plan, run, started);
    }
    if (run.status === 'RUNNING' && run.nextStep >= plan.steps.length) {
      const finished = run;
      run = await this.ports.unit(async (unit) => {
        const done = { ...finished, status: 'COMPLETED' as const };
        await unit.saveRun(done);
        await unit.audit(entry(done, 'completed', null, null));
        return done;
      });
    }
    // A started rule runs after the step that started it has committed.
    for (const occurrence of started) await this.start(occurrence);
    return run;
  }

  async #wait(
    run: AutomationRun,
    step: Extract<AutomationRunPlan['steps'][number], { kind: 'approval' }>,
  ): Promise<AutomationRun> {
    return this.ports.unit(async (unit) => {
      if (!(await unit.readDecision(run.runId, step.stepId)))
        await unit.saveDecision({
          runId: run.runId,
          stepId: step.stepId,
          roleKey: step.roleKey,
          label: step.label,
          decidedBy: null,
          decision: null,
        });
      const waiting = { ...run, status: 'WAITING' as const };
      await unit.saveRun(waiting);
      await unit.audit(entry(waiting, 'waiting', step.stepId, step.roleKey));
      return waiting;
    });
  }

  /** One step in its own unit, its progress committed with it. */
  async #runStep(
    plan: AutomationRunPlan,
    run: AutomationRun,
    started: AutomationOccurrence[],
  ): Promise<AutomationRun> {
    const step = plan.steps[run.nextStep]!;
    try {
      return await this.ports.unit(async (unit) => {
        const after = await this.#perform(unit, plan, run, step, started);
        await unit.saveRun(after);
        await unit.audit(entry(after, 'stepDone', step.stepId, null));
        return after;
      });
    } catch (error) {
      if (!(error instanceof StepFailure)) throw error;
      return this.#fail(run, step.stepId, error.reason);
    }
  }

  /**
   * Every remaining step up to the next approval (or the end) in ONE unit.
   * Any refusal throws out of the unit, so nothing the unit did is kept.
   */
  async #runUnit(
    plan: AutomationRunPlan,
    run: AutomationRun,
    started: AutomationOccurrence[],
  ): Promise<AutomationRun> {
    const pending: AutomationOccurrence[] = [];
    try {
      const after = await this.ports.unit(async (unit) => {
        let current = run;
        while (current.nextStep < plan.steps.length) {
          const step = plan.steps[current.nextStep]!;
          if (step.kind === 'approval') break;
          try {
            current = await this.#perform(unit, plan, current, step, pending);
          } catch (error) {
            if (error instanceof StepFailure)
              throw new UnitAbort(step.stepId, error.reason);
            throw error;
          }
          await unit.audit(entry(current, 'stepDone', step.stepId, null));
        }
        await unit.saveRun(current);
        return current;
      });
      started.push(...pending);
      return after;
    } catch (error) {
      if (!(error instanceof UnitAbort)) throw error;
      return this.#fail(run, error.stepId, error.reason);
    }
  }

  async #fail(
    run: AutomationRun,
    stepId: string,
    reason: string,
  ): Promise<AutomationRun> {
    return this.ports.unit(async (unit) => {
      const failed = {
        ...run,
        status: 'FAILED' as const,
        failure: { stepId, reason },
      };
      await unit.saveRun(failed);
      await unit.audit(entry(failed, 'stepRefused', stepId, reason));
      await unit.audit(entry(failed, 'failed', stepId, reason));
      return failed;
    });
  }

  async #perform(
    unit: AutomationUnit,
    plan: AutomationRunPlan,
    run: AutomationRun,
    step: AutomationRunPlan['steps'][number],
    started: AutomationOccurrence[],
  ): Promise<AutomationRun> {
    const occurrence = run.occurrence;
    if (step.kind === 'startRule') {
      started.push({
        ...occurrence,
        ruleId: step.ruleId,
        eventId: `${run.runId}:${step.stepId}`,
      });
      return { ...run, nextStep: run.nextStep + 1 };
    }
    if (step.kind !== 'operation')
      throw new StepFailure('not-an-operation-step');
    const allowed = await this.ports.authorize({
      principalId: run.principalId,
      permissionId: step.permissionId,
      operationId: step.operationId,
      legalEntityId: occurrence.legalEntityId,
    });
    if (!allowed) throw new StepFailure('permission-refused');
    const input: Record<string, AutomationJson> = {};
    for (const { key, value } of step.inputs) {
      const resolved = resolveValue(value, occurrence, run.outputs);
      if (resolved === undefined) throw new StepFailure(`no-value-for-${key}`);
      input[key] = resolved;
    }
    const result = await unit.dispatch({
      operationId: step.operationId,
      principalId: run.principalId,
      legalEntityId: occurrence.legalEntityId,
      idempotencyKey: automationStepKey(plan.ruleId, run.eventId, step.stepId),
      input,
    });
    if (result.outcome !== 'succeeded') throw new StepFailure(result.reason);
    return {
      ...run,
      nextStep: run.nextStep + 1,
      outputs: { ...run.outputs, [step.stepId]: result.output },
    };
  }
}

function resolveValue(
  source: ValueSource,
  occurrence: AutomationOccurrence,
  outputs: AutomationRun['outputs'],
): AutomationJson | undefined {
  switch (source.from) {
    case 'value':
      return source.value;
    case 'trigger':
      if (source.field === 'recordId') return occurrence.recordId;
      if (source.field === 'legalEntityId') return occurrence.legalEntityId;
      return occurrence.record[source.field] ?? undefined;
    case 'step':
      return outputs[source.stepId]?.[source.field] ?? undefined;
  }
}

function entry(
  run: AutomationRun,
  event: AutomationAuditEntry['event'],
  stepId: string | null,
  detail: string | null,
): AutomationAuditEntry {
  return {
    runId: run.runId,
    ruleId: run.ruleId,
    recordTypeId: run.occurrence.recordTypeId,
    recordId: run.occurrence.recordId,
    principalId: run.principalId,
    event,
    stepId,
    detail,
  };
}

// ---------------------------------------------------------------------------
// The published operations of a pinned release, as the rule catalog reads them.
// ---------------------------------------------------------------------------

type CatalogKind =
  | 'text'
  | 'integer'
  | 'decimal'
  | 'money'
  | 'quantity'
  | 'boolean'
  | 'date'
  | 'dateTime'
  | 'time'
  | 'choice'
  | 'address'
  | 'recordId';

const FIELD_KINDS: Readonly<
  Record<
    RegisteredOperationInputContract['fields'][number]['fieldKind'],
    CatalogKind
  >
> = {
  addressFieldType: 'address',
  booleanFieldType: 'boolean',
  dateFieldType: 'date',
  dateTimeFieldType: 'dateTime',
  enumFieldType: 'choice',
  exactDecimalFieldType: 'decimal',
  integerFieldType: 'integer',
  moneyFieldType: 'money',
  quantityFieldType: 'quantity',
  textFieldType: 'text',
  timeFieldType: 'time',
};

export interface AutomationCatalogOperationView {
  readonly operationId: string;
  readonly label: string;
  readonly permissionId: string;
  readonly lifecycle: 'active' | 'retired';
  readonly inputs: readonly {
    readonly key: string;
    readonly kind: CatalogKind;
    readonly required: boolean;
  }[];
  readonly outputs: readonly {
    readonly field: string;
    readonly kind: CatalogKind;
  }[];
  readonly effects: readonly (
    | {
        readonly kind: 'transition';
        readonly recordTypeId: string;
        readonly toStateId: string;
      }
    | { readonly kind: 'create'; readonly recordTypeId: string }
    | {
        readonly kind: 'update';
        readonly recordTypeId: string;
        readonly fieldIds: readonly string[];
      }
  )[];
}

/**
 * Each published operation as a rule may use it: its permission, its inputs
 * (fields, links and the record it acts on) and every record effect it
 * declares, including a capability's moves and a transition's linked steps.
 * An operation whose effects cannot be read conservatively (a capability
 * without declared moves) is still offered, with the effects it declares.
 */
export function automationCatalogOperations(
  definitions: readonly RegisteredOperationDefinition[],
): readonly AutomationCatalogOperationView[] {
  const direct = definitions.map(directView);
  const byId = new Map(direct.map((view) => [view.operationId, view]));
  // A confirmed move's linked step also does another operation on the linked
  // record: its effects are this operation's effects too (transitively).
  return direct.map((view, index) => {
    const effects = [...view.effects];
    const seen = new Set([view.operationId]);
    const queue = linkedOperationIds(definitions[index]!);
    for (const id of queue) {
      if (seen.has(id)) continue;
      seen.add(id);
      effects.push(...(byId.get(id)?.effects ?? []));
      const linked = definitions.find(({ operationId }) => operationId === id);
      if (linked) queue.push(...linkedOperationIds(linked));
    }
    return { ...view, effects };
  });
}

function linkedOperationIds(
  definition: RegisteredOperationDefinition,
): string[] {
  return definition.effect.kind === 'transitionStateEffect'
    ? (definition.effect.linkedSteps ?? []).map(
        ({ operationId }) => operationId,
      )
    : [];
}

function directView(
  definition: RegisteredOperationDefinition,
): AutomationCatalogOperationView {
  {
    const contract = definition.inputContract;
    const fields = (contract?.fields ?? []).map((field) => ({
      key: field.fieldId,
      kind: FIELD_KINDS[field.fieldKind],
      required: field.required,
    }));
    const relations = (contract?.relationInputs ?? []).map((relation) => ({
      key: relation.relationId,
      kind: 'recordId' as const,
      required: relation.required,
    }));
    const effects: AutomationCatalogOperationView['effects'][number][] = [];
    let actsOnRecord = false;
    let creates = false;
    const effect = definition.effect;
    if (effect.kind === 'transitionStateEffect') {
      actsOnRecord = true;
      effects.push({
        kind: 'transition',
        recordTypeId: effect.entity.targetId,
        toStateId: effect.toStateId,
      });
    } else if (effect.kind === 'registeredCapabilityEffect') {
      for (const move of effect.moves ?? [])
        effects.push({
          kind: 'transition',
          recordTypeId: move.entityId,
          toStateId: move.toStateId,
        });
      for (const write of effect.gatedWrites ?? [])
        effects.push({
          kind: 'update',
          recordTypeId: write.entityId,
          fieldIds: [write.fieldId],
        });
    } else if (effect.kind === 'createRecordEffect') {
      creates = true;
      effects.push({ kind: 'create', recordTypeId: effect.entity.targetId });
    } else if (effect.kind === 'updateRecordEffect') {
      actsOnRecord = true;
      effects.push({
        kind: 'update',
        recordTypeId: effect.entity.targetId,
        fieldIds: [...fields, ...relations].map(({ key }) => key),
      });
    } else {
      actsOnRecord = true;
    }
    return {
      operationId: definition.operationId,
      label: definition.label ?? definition.operationId,
      permissionId: definition.permissionId,
      lifecycle: definition.lifecycle,
      inputs: [
        ...(actsOnRecord
          ? [{ key: 'recordId', kind: 'recordId' as const, required: true }]
          : []),
        ...fields,
        ...relations,
      ],
      outputs: creates
        ? [{ field: 'recordId', kind: 'recordId' as const }]
        : [],
      effects,
    };
  }
}
