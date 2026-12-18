/**
 * WORKFLOW-ACTIONS-1: the runner of a compiled automation rule
 * (packages/customization/src/automation-rule.ts compiles it).
 *
 * The runner owns the rules that keep a run safe; the ports own storage and
 * the real operations:
 *
 *  - one run per (rule, occurrence): the unit's `insertRun` refuses a second
 *    run for the same (rule, eventId) (a unique key in storage), so two
 *    deliveries, even concurrent ones, make one run; a redelivered trigger
 *    whose run is still RUNNING (the process died, a connection dropped)
 *    RESUMES it, and every step's idempotency key makes that replay-safe;
 *  - every operation step is authorized, before it is dispatched, for the
 *    person who caused the trigger, or for the service role the owner named on
 *    a date rule; a started rule inherits its starter's principal, stored on
 *    the run and never re-resolved; the run never borrows anyone else's
 *    authority;
 *  - each unit re-reads the run (storage locks it) and the triggering record
 *    as the run's principal: a step's inputs are the record as it is when the
 *    step runs, never a snapshot from when the trigger fired;
 *  - an atomic rule runs all its operation steps inside ONE unit: a refused
 *    or failing step aborts the unit, so nothing it did is kept; the failure
 *    is then recorded in a unit of its own; a failure that is not a refusal
 *    (a dropped connection, a serialization failure) is recorded as an
 *    `infrastructure` failure the same way, and the run can be retried;
 *  - a step-by-step rule commits each step with its progress; a failed step
 *    stops the run at that step, and `retry` resumes there;
 *  - "start another rule" writes the started run in the SAME unit as the step
 *    that starts it, so it cannot be lost; a refused start fails the step;
 *  - chains are bounded: a run started by another run, or by a record change
 *    an automation step made, carries a chain depth, refused past
 *    AUTOMATION_MAX_CHAIN_DEPTH (the run-time backstop of the compile-time
 *    loop check);
 *  - an approval step leaves a pending decision for a role; only a holder of
 *    that role decides, never the person whose action the run carries out,
 *    and who decided is recorded;
 *  - every start, refused start, step, refusal, decision, retry, cancel and
 *    completion is an audit entry on the triggering record.
 */
import { createHash } from 'node:crypto';

import type {
  RegisteredOperationDefinition,
  RegisteredOperationInputContract,
} from './semantic-operation-gateway.js';

/** The run-time bound on rule A starting rule B starting rule C ... */
export const AUTOMATION_MAX_CHAIN_DEPTH = 8;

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
          /** An optional input whose source is empty is left out. */
          readonly required: boolean;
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
  /** The triggering record's stored values when the trigger fired (audit). */
  readonly record: Readonly<Record<string, AutomationJson>>;
  /**
   * How many automation runs stand behind this occurrence: 0 for a person's
   * own action or a date; n+1 when a step of a run at depth n made the change.
   */
  readonly chainDepth?: number;
}

export type AutomationRunStatus =
  'RUNNING' | 'WAITING' | 'COMPLETED' | 'FAILED' | 'DECLINED' | 'CANCELLED';

export interface AutomationRun {
  readonly runId: string;
  readonly ruleId: string;
  readonly ruleDigest: string;
  readonly eventId: string;
  readonly occurrence: AutomationOccurrence;
  /** Whose authority every step uses (resolved once, at the start). */
  readonly principalId: string;
  readonly chainDepth: number;
  /** The run whose startRule step started this one, if any. */
  readonly parentRunId: string | null;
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
  /** Null only for a start that was refused before any run existed. */
  readonly runId: string | null;
  readonly ruleId: string;
  readonly eventId: string;
  readonly recordTypeId: string;
  readonly recordId: string;
  readonly principalId: string | null;
  readonly event:
    | 'started'
    | 'startRefused'
    | 'stepDone'
    | 'stepRefused'
    | 'waiting'
    | 'decided'
    | 'completed'
    | 'failed'
    | 'retried'
    | 'cancelled';
  readonly stepId: string | null;
  readonly detail: string | null;
}

export type AutomationDispatchResult =
  | {
      readonly outcome: 'succeeded';
      readonly output: Readonly<Record<string, AutomationJson>>;
    }
  | { readonly outcome: 'refused'; readonly reason: string };

/** Thrown by `insertRun` when (ruleId, eventId) already has a run. */
export class AutomationRunConflict extends Error {
  constructor(
    readonly ruleId: string,
    readonly eventId: string,
  ) {
    super(`automation rule ${ruleId} already has a run for ${eventId}`);
  }
}

/**
 * The storage and operations one unit (one transaction) sees.
 *
 * Contract: (ruleId, eventId) is unique across runs. `insertRun` of a run
 * whose (ruleId, eventId) already exists, committed or concurrently inserted,
 * MUST raise AutomationRunConflict (or make the unit raise it when it
 * commits); `saveRun` only updates an existing run. `readRun` locks the run
 * for the rest of the unit.
 */
export interface AutomationUnit {
  findRun(ruleId: string, eventId: string): Promise<AutomationRun | null>;
  readRun(runId: string): Promise<AutomationRun | null>;
  insertRun(run: AutomationRun): Promise<void>;
  saveRun(run: AutomationRun): Promise<void>;
  readDecision(
    runId: string,
    stepId: string,
  ): Promise<AutomationPendingDecision | null>;
  saveDecision(decision: AutomationPendingDecision): Promise<void>;
  audit(entry: AutomationAuditEntry): Promise<void>;
  /** Whether a refused start of (ruleId, eventId) is already on record. */
  startRefusalRecorded(ruleId: string, eventId: string): Promise<boolean>;
  /**
   * The triggering record's stored values now, as `principalId` may read
   * them; null when it no longer exists or is not visible to them.
   */
  readRecord(request: {
    readonly recordTypeId: string;
    readonly recordId: string;
    readonly legalEntityId: string;
    readonly principalId: string;
  }): Promise<Readonly<Record<string, AutomationJson>> | null>;
  holdsRole(
    principalId: string,
    roleKey: string,
    legalEntityId: string,
  ): Promise<boolean>;
  /** The published operation, through the same gateway a request uses. */
  dispatch(request: {
    readonly operationId: string;
    readonly principalId: string;
    readonly legalEntityId: string;
    readonly idempotencyKey: string;
    readonly input: Readonly<Record<string, AutomationJson>>;
    /** Stamped on any occurrence the operation's writes cause. */
    readonly chainDepth: number;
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
  newRunId(): string;
}

export type AutomationStartResult =
  | { readonly status: 'started'; readonly run: AutomationRun }
  | { readonly status: 'resumed'; readonly run: AutomationRun }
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

/** A failure that is not a refusal: recorded, then rethrown to the caller. */
class InfrastructureFailure extends Error {
  constructor(
    readonly stepId: string,
    readonly original: unknown,
  ) {
    super(original instanceof Error ? original.message : String(original));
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

/** The eventId of the run a startRule step starts (one per parent step). */
export function automationStartedEventId(
  parentRunId: string,
  stepId: string,
): string {
  return `${parentRunId}:${stepId}`;
}

const TERMINAL: ReadonlySet<AutomationRunStatus> = new Set([
  'COMPLETED',
  'DECLINED',
  'CANCELLED',
]);

type Step = AutomationRunPlan['steps'][number];
type RecordValues = Readonly<Record<string, AutomationJson>>;

export class AutomationRuleRunner {
  readonly #plans: ReadonlyMap<string, AutomationRunPlan>;

  constructor(
    plans: readonly AutomationRunPlan[],
    private readonly ports: AutomationPorts,
  ) {
    this.#plans = new Map(plans.map((plan) => [plan.ruleId, plan]));
  }

  /**
   * Deliver one trigger occurrence. Replay-safe per (rule, eventId): a
   * finished or waiting run is answered `alreadyRan`; a run still RUNNING
   * (interrupted) is resumed.
   */
  async start(
    occurrence: AutomationOccurrence,
  ): Promise<AutomationStartResult> {
    const plan = this.#plans.get(occurrence.ruleId);
    if (!plan) return this.#refuseStart(occurrence, 'unknown-rule');
    if (plan.trigger.recordTypeId !== occurrence.recordTypeId)
      return this.#refuseStart(occurrence, 'record-type-mismatch');
    if (plan.trigger.kind === 'ruleStarted')
      return this.#refuseStart(occurrence, 'started-only-by-a-rule');
    const depth = occurrence.chainDepth ?? 0;
    if (depth > AUTOMATION_MAX_CHAIN_DEPTH)
      return this.#refuseStart(occurrence, 'chain-too-deep');
    let principalId: string | null;
    if (plan.runAs.kind === 'serviceRole') {
      if (occurrence.causedBy !== null)
        return this.#refuseStart(occurrence, 'service-role-for-a-person');
      principalId = await this.ports.serviceRolePrincipal(
        plan.runAs.roleKey,
        occurrence.legalEntityId,
      );
      if (principalId === null)
        return this.#refuseStart(occurrence, 'service-role-unassigned');
    } else {
      principalId = occurrence.causedBy;
      if (principalId === null)
        return this.#refuseStart(occurrence, 'no-triggering-person');
    }
    const actor = principalId;
    let begun: { status: 'started' | 'existing'; run: AutomationRun };
    try {
      begun = await this.ports.unit(async (unit) => {
        const existing = await unit.findRun(plan.ruleId, occurrence.eventId);
        if (existing) return { status: 'existing' as const, run: existing };
        const run: AutomationRun = {
          runId: this.ports.newRunId(),
          ruleId: plan.ruleId,
          ruleDigest: plan.digest,
          eventId: occurrence.eventId,
          occurrence: { ...occurrence, chainDepth: depth },
          principalId: actor,
          chainDepth: depth,
          parentRunId: null,
          status: 'RUNNING',
          nextStep: 0,
          outputs: {},
          failure: null,
        };
        await unit.insertRun(run);
        await unit.audit(entry(run, 'started', null, plan.digest));
        return { status: 'started' as const, run };
      });
    } catch (error) {
      // A concurrent delivery inserted the run first: this one is a replay.
      if (!(error instanceof AutomationRunConflict)) throw error;
      const existing = await this.ports.unit((unit) =>
        unit.findRun(plan.ruleId, occurrence.eventId),
      );
      if (!existing) throw error;
      begun = { status: 'existing', run: existing };
    }
    if (begun.status === 'started')
      return { status: 'started', run: await this.#advance(begun.run.runId) };
    if (begun.run.status === 'RUNNING')
      return { status: 'resumed', run: await this.#advance(begun.run.runId) };
    return { status: 'alreadyRan', run: begun.run };
  }

  /**
   * Resume a run: a FAILED run from its failed step, or a RUNNING run that
   * was interrupted (the sweeper calls this for runs left RUNNING past its
   * staleness bound). Same step keys, so nothing done is done again.
   */
  async retry(runId: string): Promise<AutomationRun> {
    const run = await this.ports.unit((unit) => unit.readRun(runId));
    if (!run) throw new Error('unknown automation run');
    if (run.status === 'RUNNING') return this.#advance(runId);
    if (run.status !== 'FAILED') return run;
    this.#planOf(run);
    const resumed = await this.ports.unit(async (unit) => {
      const current = await unit.readRun(runId);
      if (!current || current.status !== 'FAILED') return current;
      const next = { ...current, status: 'RUNNING' as const, failure: null };
      await unit.saveRun(next);
      await unit.audit(
        entry(next, 'retried', current.failure?.stepId ?? null, null),
      );
      return next;
    });
    if (!resumed || resumed.status !== 'RUNNING') return resumed ?? run;
    return this.#advance(runId);
  }

  /**
   * Take a run that will not finish off the queue (its rule changed, or the
   * owner gives up on it). Allowed for the run's principal, the person who
   * caused it, or a holder of its service role; works when the rule changed.
   */
  async cancel(runId: string, by: string): Promise<AutomationRun> {
    return this.ports.unit(async (unit) => {
      const run = await unit.readRun(runId);
      if (!run) throw new Error('unknown automation run');
      if (TERMINAL.has(run.status)) return run;
      const plan = this.#plans.get(run.ruleId);
      const allowed =
        by === run.principalId ||
        by === run.occurrence.causedBy ||
        (plan?.runAs.kind === 'serviceRole' &&
          (await unit.holdsRole(
            by,
            plan.runAs.roleKey,
            run.occurrence.legalEntityId,
          )));
      if (!allowed) throw new Error('only the run’s own people may cancel it');
      const cancelled = { ...run, status: 'CANCELLED' as const };
      await unit.saveRun(cancelled);
      await unit.audit({
        ...entry(cancelled, 'cancelled', run.failure?.stepId ?? null, null),
        principalId: by,
      });
      return cancelled;
    });
  }

  /**
   * A holder of the step's role decides a pending approval. Everything is
   * checked inside the deciding unit (the run is locked there), and the
   * person whose authority the run uses, or who caused it, never decides it.
   */
  async decide(
    runId: string,
    stepId: string,
    deciderId: string,
    decision: 'approved' | 'declined',
  ): Promise<AutomationRun> {
    const decided = await this.ports.unit(async (unit) => {
      const run = await unit.readRun(runId);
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
        deciderId === run.principalId ||
        deciderId === run.occurrence.causedBy
      )
        throw new Error('a person never decides their own approval');
      if (
        !(await unit.holdsRole(
          deciderId,
          step.roleKey,
          run.occurrence.legalEntityId,
        ))
      )
        throw new Error('the decider does not hold the deciding role');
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
    return decided.status === 'RUNNING' ? this.#advance(runId) : decided;
  }

  async #refuseStart(
    occurrence: AutomationOccurrence,
    reason: string,
  ): Promise<AutomationStartResult> {
    await this.ports.unit(async (unit) => {
      if (
        await unit.startRefusalRecorded(occurrence.ruleId, occurrence.eventId)
      )
        return;
      await unit.audit({
        runId: null,
        ruleId: occurrence.ruleId,
        eventId: occurrence.eventId,
        recordTypeId: occurrence.recordTypeId,
        recordId: occurrence.recordId,
        principalId: occurrence.causedBy,
        event: 'startRefused',
        stepId: null,
        detail: reason,
      });
    });
    return { status: 'refused', reason };
  }

  #planOf(run: AutomationRun): AutomationRunPlan {
    const plan = this.#plans.get(run.ruleId);
    if (!plan || plan.digest !== run.ruleDigest)
      throw new Error('the rule changed since this run started');
    return plan;
  }

  async #advance(runId: string): Promise<AutomationRun> {
    let run = (await this.ports.unit((unit) => unit.readRun(runId)))!;
    const plan = this.#planOf(run);
    const started: string[] = [];
    try {
      while (run.status === 'RUNNING' && run.nextStep < plan.steps.length) {
        const at = run.nextStep;
        const step = plan.steps[at]!;
        if (step.kind === 'approval') {
          run = await this.#wait(runId, at, step);
          break;
        }
        run =
          plan.execution === 'atomic'
            ? await this.#runUnit(plan, runId, at, started)
            : await this.#runStep(plan, runId, at, started);
      }
      if (run.status === 'RUNNING' && run.nextStep >= plan.steps.length)
        run = await this.ports.unit(async (unit) => {
          const current = (await unit.readRun(runId))!;
          if (current.status !== 'RUNNING') return current;
          const done = { ...current, status: 'COMPLETED' as const };
          await unit.saveRun(done);
          await unit.audit(entry(done, 'completed', null, null));
          return done;
        });
    } catch (error) {
      if (!(error instanceof InfrastructureFailure)) throw error;
      await this.#fail(runId, error.stepId, `infrastructure: ${error.message}`);
      throw error.original;
    }
    // The started runs are already stored with their parent's step; driving
    // them here is a convenience (a crash leaves them RUNNING for a resume).
    for (const childId of started) await this.#advance(childId);
    return run;
  }

  async #wait(
    runId: string,
    at: number,
    step: Extract<Step, { kind: 'approval' }>,
  ): Promise<AutomationRun> {
    return this.ports.unit(async (unit) => {
      const run = (await unit.readRun(runId))!;
      if (run.status !== 'RUNNING' || run.nextStep !== at) return run;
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
    runId: string,
    at: number,
    started: string[],
  ): Promise<AutomationRun> {
    const step = plan.steps[at]!;
    const pending: string[] = [];
    try {
      const after = await this.ports.unit(async (unit) => {
        const run = (await unit.readRun(runId))!;
        // Another resumer already ran this step: nothing to do here.
        if (run.status !== 'RUNNING' || run.nextStep !== at) return run;
        const record = await this.#record(unit, run);
        const done = await this.#perform(
          unit,
          plan,
          run,
          record,
          step,
          pending,
        );
        await unit.saveRun(done);
        await unit.audit(entry(done, 'stepDone', step.stepId, null));
        return done;
      });
      started.push(...pending);
      return after;
    } catch (error) {
      if (error instanceof StepFailure)
        return this.#fail(runId, step.stepId, error.reason);
      throw new InfrastructureFailure(step.stepId, error);
    }
  }

  /**
   * Every remaining step up to the next approval (or the end) in ONE unit.
   * Any refusal throws out of the unit, so nothing the unit did is kept.
   */
  async #runUnit(
    plan: AutomationRunPlan,
    runId: string,
    at: number,
    started: string[],
  ): Promise<AutomationRun> {
    const pending: string[] = [];
    let stepId = plan.steps[at]!.stepId;
    try {
      const after = await this.ports.unit(async (unit) => {
        let current = (await unit.readRun(runId))!;
        if (current.status !== 'RUNNING' || current.nextStep !== at)
          return current;
        const record = await this.#record(unit, current);
        while (current.nextStep < plan.steps.length) {
          const step = plan.steps[current.nextStep]!;
          if (step.kind === 'approval') break;
          stepId = step.stepId;
          try {
            current = await this.#perform(
              unit,
              plan,
              current,
              record,
              step,
              pending,
            );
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
      if (error instanceof UnitAbort)
        return this.#fail(runId, error.stepId, error.reason);
      throw new InfrastructureFailure(stepId, error);
    }
  }

  async #record(
    unit: AutomationUnit,
    run: AutomationRun,
  ): Promise<RecordValues | null> {
    return unit.readRecord({
      recordTypeId: run.occurrence.recordTypeId,
      recordId: run.occurrence.recordId,
      legalEntityId: run.occurrence.legalEntityId,
      principalId: run.principalId,
    });
  }

  async #fail(
    runId: string,
    stepId: string,
    reason: string,
  ): Promise<AutomationRun> {
    return this.ports.unit(async (unit) => {
      const run = (await unit.readRun(runId))!;
      if (TERMINAL.has(run.status) || run.status === 'FAILED') return run;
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
    record: RecordValues | null,
    step: Step,
    started: string[],
  ): Promise<AutomationRun> {
    const occurrence = run.occurrence;
    if (step.kind === 'startRule') {
      started.push(await this.#startChild(unit, run, step));
      return { ...run, nextStep: run.nextStep + 1 };
    }
    if (step.kind !== 'operation')
      throw new StepFailure('not-an-operation-step');
    if (record === null) throw new StepFailure('record-not-found');
    const allowed = await this.ports.authorize({
      principalId: run.principalId,
      permissionId: step.permissionId,
      operationId: step.operationId,
      legalEntityId: occurrence.legalEntityId,
    });
    if (!allowed) throw new StepFailure('permission-refused');
    const input: Record<string, AutomationJson> = {};
    for (const { key, required, value } of step.inputs) {
      const resolved = resolveValue(value, occurrence, record, run.outputs);
      if (resolved === undefined) {
        if (!required) continue;
        throw new StepFailure(`no-value-for-${key}`);
      }
      input[key] = resolved;
    }
    const result = await unit.dispatch({
      operationId: step.operationId,
      principalId: run.principalId,
      legalEntityId: occurrence.legalEntityId,
      idempotencyKey: automationStepKey(plan.ruleId, run.eventId, step.stepId),
      input,
      chainDepth: run.chainDepth + 1,
    });
    if (result.outcome !== 'succeeded') throw new StepFailure(result.reason);
    return {
      ...run,
      nextStep: run.nextStep + 1,
      outputs: { ...run.outputs, [step.stepId]: result.output },
    };
  }

  /**
   * Store the started run in the starting step's unit, as RUNNING at step 0,
   * with the starter's principal (never re-resolved). A start that cannot be
   * made fails the starting step, with the reason on the record.
   */
  async #startChild(
    unit: AutomationUnit,
    run: AutomationRun,
    step: Extract<Step, { kind: 'startRule' }>,
  ): Promise<string> {
    const plan = this.#plans.get(step.ruleId);
    if (!plan) throw new StepFailure('start-refused: unknown-rule');
    if (
      plan.trigger.kind !== 'ruleStarted' ||
      plan.trigger.recordTypeId !== run.occurrence.recordTypeId
    )
      throw new StepFailure('start-refused: not-a-startable-rule');
    const depth = run.chainDepth + 1;
    if (depth > AUTOMATION_MAX_CHAIN_DEPTH)
      throw new StepFailure('start-refused: chain-too-deep');
    const eventId = automationStartedEventId(run.runId, step.stepId);
    const existing = await unit.findRun(plan.ruleId, eventId);
    if (existing) return existing.runId;
    const child: AutomationRun = {
      runId: this.ports.newRunId(),
      ruleId: plan.ruleId,
      ruleDigest: plan.digest,
      eventId,
      occurrence: {
        ...run.occurrence,
        ruleId: plan.ruleId,
        eventId,
        chainDepth: depth,
      },
      principalId: run.principalId,
      chainDepth: depth,
      parentRunId: run.runId,
      status: 'RUNNING',
      nextStep: 0,
      outputs: {},
      failure: null,
    };
    await unit.insertRun(child);
    await unit.audit(
      entry(child, 'started', null, `started by ${run.ruleId}/${step.stepId}`),
    );
    return child.runId;
  }
}

function resolveValue(
  source: ValueSource,
  occurrence: AutomationOccurrence,
  record: RecordValues,
  outputs: AutomationRun['outputs'],
): AutomationJson | undefined {
  switch (source.from) {
    case 'value':
      return source.value;
    case 'trigger':
      if (source.field === 'recordId') return occurrence.recordId;
      if (source.field === 'legalEntityId') return occurrence.legalEntityId;
      return record[source.field] ?? undefined;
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
    eventId: run.eventId,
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

/**
 * What a number means beyond its kind: its decimals, the unit a quantity is
 * counted in, the currency an amount is in (fixed, or read from a stored
 * currency field beside it). Mapping checks the pair as document generation
 * does (`automationValuePairProblem` in the rule compiler).
 */
export interface AutomationValueFacts {
  readonly scale?: number;
  readonly baseUnit?: string;
  readonly currency?:
    | { readonly kind: 'fixed'; readonly code: string }
    | { readonly kind: 'stored'; readonly fieldId: string };
  /** A choice's option IDs. */
  readonly options?: readonly string[];
}

export type AutomationCatalogEffect =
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
  /** Effects that cannot be enumerated: treated as firing every trigger. */
  | { readonly kind: 'unknown' };

export interface AutomationCatalogOperationView {
  readonly operationId: string;
  readonly label: string;
  readonly permissionId: string;
  readonly lifecycle: 'active' | 'retired';
  readonly inputs: readonly ({
    readonly key: string;
    readonly kind: CatalogKind;
    readonly required: boolean;
  } & AutomationValueFacts)[];
  readonly outputs: readonly {
    readonly field: string;
    readonly kind: CatalogKind;
  }[];
  readonly effects: readonly AutomationCatalogEffect[];
}

/** What a capability operation inserts, as `capabilityInserts` reads it. */
export type AutomationCapabilityInserts =
  | { readonly kind: 'none' }
  | { readonly kind: 'entities'; readonly ids: readonly string[] }
  | { readonly kind: 'unknown' };

export interface AutomationCatalogOptions {
  /**
   * The record types a capability operation creates (canonical-model
   * `capabilityInserts` over the release: docgen's target and its lines, a
   * read-back type and its lines, or none). Absent or `unknown`: the
   * operation is marked `unknown` and fires every trigger (fail closed).
   */
  readonly capabilityInserts?: (
    definition: RegisteredOperationDefinition,
  ) => AutomationCapabilityInserts;
  /** Unit and currency facts of a field, by field ID. */
  readonly fieldFacts?: (fieldId: string) => AutomationValueFacts | undefined;
}

/**
 * Each published operation as a rule may use it: its permission, its inputs
 * (fields, links and the record it acts on, with their decimals, unit and
 * currency) and every record effect it can have: a transition's own move and
 * the fields its input writes, a capability's moves, gated writes and the
 * record types it creates, and a confirmed move's linked steps. A capability
 * whose creations are not known is marked `unknown` (it fires every trigger).
 */
export function automationCatalogOperations(
  definitions: readonly RegisteredOperationDefinition[],
  options: AutomationCatalogOptions = {},
): readonly AutomationCatalogOperationView[] {
  const direct = definitions.map((definition) =>
    directView(definition, options),
  );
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
      const linked = byId.get(id);
      // A linked step to an operation the catalog does not hold: unknown.
      effects.push(...(linked?.effects ?? [{ kind: 'unknown' as const }]));
      const definition = definitions.find(
        ({ operationId }) => operationId === id,
      );
      if (definition) queue.push(...linkedOperationIds(definition));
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
  options: AutomationCatalogOptions,
): AutomationCatalogOperationView {
  const contract = definition.inputContract;
  const fields = (contract?.fields ?? []).map((field) => {
    const kind = FIELD_KINDS[field.fieldKind];
    const facts = options.fieldFacts?.(field.fieldId) ?? {};
    return {
      key: field.fieldId,
      kind,
      required: field.required,
      ...(field.bounds.scale !== null && field.bounds.scale !== undefined
        ? { scale: field.bounds.scale }
        : {}),
      ...(kind === 'choice' ? { options: [...field.enumOptionIds] } : {}),
      ...facts,
    };
  });
  const relations = (contract?.relationInputs ?? []).map((relation) => ({
    key: relation.relationId,
    kind: 'recordId' as const,
    required: relation.required,
  }));
  const written = [...fields, ...relations].map(({ key }) => key);
  const effects: AutomationCatalogEffect[] = [];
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
    // A transition that also takes fields writes them: a field-change or
    // date trigger on one of them is fired by it.
    if (written.length > 0)
      effects.push({
        kind: 'update',
        recordTypeId: effect.entity.targetId,
        fieldIds: written,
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
    const inserts = options.capabilityInserts?.(definition) ?? {
      kind: 'unknown' as const,
    };
    if (inserts.kind === 'unknown') effects.push({ kind: 'unknown' });
    else if (inserts.kind === 'entities') {
      creates = true;
      for (const recordTypeId of inserts.ids)
        effects.push({ kind: 'create', recordTypeId });
    }
  } else if (effect.kind === 'createRecordEffect') {
    creates = true;
    effects.push({ kind: 'create', recordTypeId: effect.entity.targetId });
  } else if (effect.kind === 'updateRecordEffect') {
    actsOnRecord = true;
    effects.push({
      kind: 'update',
      recordTypeId: effect.entity.targetId,
      fieldIds: written,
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
    outputs: creates ? [{ field: 'recordId', kind: 'recordId' as const }] : [],
    effects,
  };
}
