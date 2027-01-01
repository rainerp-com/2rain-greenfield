import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

import {
  canonicalize,
  COMPANY_CODE_LIMITS,
  COMPANY_CODE_PLACES,
  givesWay,
  isCompanyRule,
  isDrawing,
  LOGIC_BLOCK_LIMITS,
  logicBlockExamplePassed,
  logicBlockShown,
  logicBlockValuesProblem,
  looksUp,
  PICTURE_LIMITS,
  projectLogicBlockInput,
  type LogicBlockDefinition,
} from '@north-star/canonical-model';

import { exampleRingProblem } from './code-ring-held.js';
import {
  COMPANY_CODE_NO_ROOM,
  companyCodePlace,
  CompanyCodeNoRoom,
  type LogicBlockLimits,
  type LogicBlockRun,
  type RoomAsker,
} from './company-code-place.js';

/**
 * SANDBOXED-LOGIC-2: the serving-process half of a logic block. It runs an
 * executable the platform compiled and checked at drafting and approval
 * (`LogicBlockDefinition.compiled`); it never loads the TypeScript compiler
 * (test/architecture/logic-block-authority.test.ts holds that). A block holds
 * no authority: it receives only its declared inputs, projected from what the
 * caller can already read; it runs in a fresh, instruction-, memory- and
 * time-bounded isolate with no clock, randomness or host object; it runs
 * twice and both outputs must be identical; and it returns plain, typed,
 * frozen values. The platform alone decides what a value is used for.
 */
/**
 * Guest interrupt ticks a block may use. QuickJS calls the interrupt handler
 * about once per ten thousand guest operations, so 128 ticks is roughly 1.3
 * million operations: far more than a pricing calculation over a record's
 * fields uses (the rental example uses none). Measured on an idle 4-core
 * lane host, an endless loop spends it in about 10 ms of guest time (1024
 * ticks took about 170 ms, and a reviewer's host at load 7 took over 1 s,
 * which the watchdog reached first). At 128 the budget, not the clock, stops
 * a loop on a host ten times slower than idle; the 1 s watchdog stays the
 * backstop for the one thing the count does not meter: a single long native
 * call inside the budget (an `indexOf` over a large string, a big sort).
 */
export const LOGIC_BLOCK_INSTRUCTION_BUDGET = 128;
export const LOGIC_BLOCK_MAXIMUM_OUTPUT_BYTES = 64 * 1024;
const MAXIMUM_INPUT_BYTES = 128 * 1024;

export const CALCULATION_LIMITS: LogicBlockLimits = Object.freeze({
  instructionBudget: LOGIC_BLOCK_INSTRUCTION_BUDGET,
  wallMs: 1_000,
  heapBytes: 4 * 1024 * 1024,
  inputBytes: MAXIMUM_INPUT_BYTES,
  outputBytes: LOGIC_BLOCK_MAXIMUM_OUTPUT_BYTES,
  rows: LOGIC_BLOCK_LIMITS.rows,
  depth: 8,
});
/**
 * CODE-READ-1: a company's own query is handed up to 5,000 rows, so it gets
 * more room than a calculation on one save: the same engine and the same walls,
 * inside the same fixed 16 MiB of the isolate. It holds no lock and no
 * connection while it runs.
 */
export const COMPANY_QUERY_LIMITS: LogicBlockLimits = Object.freeze({
  instructionBudget: COMPANY_CODE_LIMITS.ticks,
  wallMs: COMPANY_CODE_LIMITS.runMs,
  heapBytes: COMPANY_CODE_LIMITS.heapBytes,
  inputBytes: COMPANY_CODE_LIMITS.inputBytes,
  outputBytes: COMPANY_CODE_LIMITS.outputBytes,
  rows: COMPANY_CODE_LIMITS.rowsOfARead,
  depth: 8,
});
/** CODE-SCREEN-1: a drawing gets the rows of one view and gives back a picture,
 * within the same figures. Its reader is told to narrow the view. */
export const DRAWING_LIMITS: LogicBlockLimits = Object.freeze({
  ...COMPANY_QUERY_LIMITS,
  outputBytes: PICTURE_LIMITS.bytes,
  rows: PICTURE_LIMITS.rows,
  // An element and its list of children are two levels.
  depth: 2 * PICTURE_LIMITS.depth + 4,
});
/** The kind of the block alone decides its limits, wherever it runs: its
 * examples at drafting, at approval and at release, and the run itself. */
export const logicBlockLimits = (block: {
  readonly looksUp?: unknown;
  readonly draws?: LogicBlockDefinition['draws'];
}): LogicBlockLimits =>
  looksUp(block)
    ? COMPANY_QUERY_LIMITS
    : isDrawing(block)
      ? DRAWING_LIMITS
      : CALCULATION_LIMITS;

export type { LogicBlockLimits, LogicBlockRun } from './company-code-place.js';

export type LogicBlockExecutor = (
  executable: string,
  input: string,
) => Promise<LogicBlockRun>;

export interface LogicBlockOptions {
  /** Test seam: replaces one isolated evaluation. */
  readonly execute?: LogicBlockExecutor;
  /** CODE-ROOM-1: who asks. Left out, a calculation and a rule are a save. */
  readonly company?: string;
  readonly rank?: RoomAsker['rank'];
  readonly patience?: RoomAsker['patience'];
}

/** One evaluation in a fresh worker and QuickJS context. */
export async function runLogicBlockIsolate(
  executable: string,
  input: string,
  options: {
    readonly rows?: number;
    readonly depth?: number;
    readonly instructionBudget?: number;
    readonly wallMs?: number;
    readonly heapBytes?: number;
    readonly inputBytes?: number;
    readonly outputBytes?: number;
    /** Test seam: the engine module the worker loads. */
    readonly engine?: string;
  } = {},
): Promise<LogicBlockRun> {
  const maximumOutputBytes =
    options.outputBytes ?? CALCULATION_LIMITS.outputBytes;
  // Whoever states the limit is told when it was passed.
  const overSize =
    options.outputBytes === undefined ? 'invalid-output' : 'too-large';
  if (
    Buffer.byteLength(input) >
    (options.inputBytes ?? CALCULATION_LIMITS.inputBytes)
  )
    throw new Error('Logic block input exceeds the byte limit');
  const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js';
  const worker = new Worker(
    new URL(`./logic-block-isolate-worker.${extension}`, import.meta.url),
    {
      env: {},
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 32, stackSizeMb: 2 },
      workerData: {
        instructionBudget:
          options.instructionBudget ?? CALCULATION_LIMITS.instructionBudget,
        engine:
          options.engine ??
          (typeof import.meta.resolve === 'function'
            ? import.meta.resolve('quickjs-emscripten')
            : pathToFileURL(
                createRequire(import.meta.url).resolve('quickjs-emscripten'),
              ).href),
        executable,
        input,
        heapBytes: options.heapBytes ?? CALCULATION_LIMITS.heapBytes,
        maximumOutputBytes,
        overSize,
        maximumDepth: options.depth ?? CALCULATION_LIMITS.depth,
      },
    },
  );
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let startup: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<LogicBlockRun>((resolve, reject) => {
      startup = setTimeout(
        () => reject(new Error('Logic block isolate startup expired')),
        10_000,
      );
      worker.on(
        'message',
        (message: { kind: 'ready' } | { kind: 'outcome'; outcome: string }) => {
          if (message.kind === 'ready' && !watchdog) {
            clearTimeout(startup);
            // The isolate's own deadline stops a loop; this stops the worker
            // if the engine itself ever fails to.
            watchdog = setTimeout(
              () => resolve({ kind: 'time-limit' }),
              options.wallMs ?? CALCULATION_LIMITS.wallMs,
            );
          } else if (message.kind === 'outcome' && watchdog) {
            const run = JSON.parse(message.outcome) as LogicBlockRun;
            // SANDBOXED-LOGIC-2: the output limit counts UTF-8 bytes.
            resolve(
              run.kind === 'done' &&
                Buffer.byteLength(run.output) > maximumOutputBytes
                ? { kind: overSize }
                : run,
            );
          } else {
            reject(new Error('Unexpected logic block isolate response'));
          }
        },
      );
      // SANDBOXED-LOGIC-2: an engine abort (for example deep nesting that
      // fails while the runtime is freed) is a typed failure, not a throw.
      // A clean exit can be seen before the outcome message is, so only an
      // abnormal one decides; a clean exit without an outcome meets the
      // watchdog.
      const ended = () =>
        resolve({ kind: watchdog ? 'execution-failed' : 'not-started' });
      worker.once('error', ended);
      worker.once('exit', (code) => {
        if (code !== 0) ended();
      });
    });
  } finally {
    clearTimeout(startup);
    clearTimeout(watchdog);
    await worker.terminate();
  }
}

export type CompanyProgramKind = 'calculation' | 'rule' | 'query' | 'drawing';
/**
 * The ONE place where a company's program is run, whatever kind it is
 * (ADR-0096, condition 10; ADR-0073 "Pure compute while a person waits"): a
 * thread of this process where that holds no customer's login, else a room of
 * its own (CODE-ROOM-1). There is no way from the second to the first.
 */
export async function runCompanyCode(
  kind: CompanyProgramKind,
  program: string,
  input: string,
  limits: LogicBlockLimits,
  asker: RoomAsker = { rank: 'save', patience: { leftMs: 5_000 } },
): Promise<LogicBlockRun> {
  void kind;
  const place = companyCodePlace();
  if (place === 'here') return runLogicBlockIsolate(program, input, limits);
  if (place === 'nowhere') return { kind: 'no-room' };
  return place.run(asker, program, input, limits);
}
const programKind = (block: {
  readonly looksUp?: unknown;
  readonly uses?: LogicBlockDefinition['uses'];
  readonly draws?: LogicBlockDefinition['draws'];
}): CompanyProgramKind =>
  looksUp(block)
    ? 'query'
    : isDrawing(block)
      ? 'drawing'
      : isCompanyRule(block)
        ? 'rule'
        : 'calculation';

export type LogicBlockRefusalCode =
  | 'LOGIC_BLOCK_BUSY'
  | 'LOGIC_BLOCK_NO_ROOM'
  | 'LOGIC_BLOCK_COMPILE_REFUSED'
  | 'LOGIC_BLOCK_INPUT_INVALID'
  | 'LOGIC_BLOCK_EXECUTION_FAILED'
  | 'LOGIC_BLOCK_NOT_STARTED'
  | 'LOGIC_BLOCK_OUTPUT_INVALID'
  | 'LOGIC_BLOCK_OUTPUT_TOO_LARGE'
  | 'LOGIC_BLOCK_LIMIT_EXCEEDED'
  | 'LOGIC_BLOCK_NONDETERMINISTIC';

export type LogicBlockEvaluation =
  | {
      readonly status: 'evaluated';
      readonly values: Readonly<Record<string, unknown>>;
    }
  | {
      readonly status: 'refused';
      readonly code: LogicBlockRefusalCode;
      readonly message: string;
    };

export function refusedLogicBlock(
  code: LogicBlockRefusalCode,
  message: string,
): LogicBlockEvaluation {
  return Object.freeze({ status: 'refused', code, message });
}

export function deepFreezeLogicBlockValue<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const entry of Object.values(value)) deepFreezeLogicBlockValue(entry);
    Object.freeze(value);
  }
  return value;
}

export async function evaluateCompiledLogicBlock(
  block: Pick<
    LogicBlockDefinition,
    'inputs' | 'outputs' | 'looksUp' | 'uses' | 'draws'
  >,
  executable: string,
  readable: Readonly<Record<string, unknown>>,
  options: LogicBlockOptions,
): Promise<LogicBlockEvaluation> {
  const limits = logicBlockLimits(block);
  const input = projectLogicBlockInput(block.inputs, readable);
  const inputProblem = logicBlockValuesProblem(
    block.inputs,
    input,
    limits.rows,
  );
  if (inputProblem)
    return refusedLogicBlock(
      'LOGIC_BLOCK_INPUT_INVALID',
      `Input ${inputProblem}.`,
    );
  const encoded = canonicalize(input);
  if (Buffer.byteLength(encoded) > limits.inputBytes)
    return refusedLogicBlock(
      'LOGIC_BLOCK_INPUT_INVALID',
      'The input is larger than a calculation may read.',
    );
  const kind = programKind(block);
  // Both runs wait for their places out of one patience.
  const asker: RoomAsker = {
    ...(options.company === undefined ? {} : { company: options.company }),
    rank:
      options.rank ??
      (kind === 'query' || kind === 'drawing' ? 'page' : 'save'),
    patience: options.patience ?? {
      leftMs: LOGIC_BLOCK_EVALUATION_LIMITS.waitMs,
    },
  };
  const execute: LogicBlockExecutor =
    options.execute ??
    ((program, given) => runCompanyCode(kind, program, given, limits, asker));
  // Same inputs, same outputs: every evaluation is repeated in a fresh
  // isolate and the two canonical outputs must be identical.
  const first = await execute(executable, encoded);
  // Where nothing ran there is nothing to repeat.
  const second =
    first.kind === 'no-room' ? first : await execute(executable, encoded);
  for (const run of [first, second]) {
    if (run.kind === 'no-room')
      return refusedLogicBlock('LOGIC_BLOCK_NO_ROOM', COMPANY_CODE_NO_ROOM);
    if (run.kind === 'cpu-limit' || run.kind === 'time-limit')
      return refusedLogicBlock(
        'LOGIC_BLOCK_LIMIT_EXCEEDED',
        'The calculation ran longer than allowed and was stopped.',
      );
    // A calculation keeps the one refusal it always had for both.
    if (run.kind === 'too-large' && givesWay(block))
      return refusedLogicBlock(
        'LOGIC_BLOCK_OUTPUT_TOO_LARGE',
        'The program returned more than it may.',
      );
    if (run.kind === 'invalid-output' || run.kind === 'too-large')
      return refusedLogicBlock(
        'LOGIC_BLOCK_OUTPUT_INVALID',
        'The calculation returned something other than plain values.',
      );
    if (run.kind !== 'done')
      return refusedLogicBlock(
        run.kind === 'not-started'
          ? 'LOGIC_BLOCK_NOT_STARTED'
          : 'LOGIC_BLOCK_EXECUTION_FAILED',
        'The calculation stopped with an error.',
      );
  }
  if (
    first.kind !== 'done' ||
    second.kind !== 'done' ||
    first.output !== second.output
  )
    return refusedLogicBlock(
      'LOGIC_BLOCK_NONDETERMINISTIC',
      'The calculation gave different results for the same inputs.',
    );
  const output: unknown = JSON.parse(first.output);
  const outputProblem = logicBlockValuesProblem(
    block.outputs,
    output,
    limits.rows,
  );
  if (outputProblem)
    return refusedLogicBlock(
      'LOGIC_BLOCK_OUTPUT_INVALID',
      `Output ${outputProblem}.`,
    );
  return deepFreezeLogicBlockValue({
    status: 'evaluated',
    values: output as Record<string, unknown>,
  });
}

/**
 * SANDBOXED-LOGIC-2 (review, exhaustion): evaluations on records are capped
 * per tenant and per process. Each evaluation is two fresh workers (32 MB
 * heap, 16 MB WASM memory each, one after the other) and runs inside the
 * record's write, holding its connection and row lock, so the cap bounds both
 * memory (at most `process` x 48 MB of isolates) and how many writes one
 * tenant's calculations can hold open. A save waits at most `waitMs` for a
 * slot, behind at most `waiting` others of its tenant; past either it is
 * refused, never queued without bound. The bound is per serving process.
 * Review announce item (pool): a waiting save holds its pooled connection
 * and row lock, so one tenant's calculation writes hold at most
 * `perTenant + waiting` = 4 connections of its runtime's 6 (each for at most
 * `waitMs` plus one evaluation), leaving 2 for everything else.
 */
export const LOGIC_BLOCK_EVALUATION_LIMITS = Object.freeze({
  perTenant: 2,
  process: 8,
  waiting: 2,
  waitMs: 5_000,
});

interface SlotWaiter {
  readonly tenant: string;
  readonly person: string | undefined;
  readonly grant: () => void;
}

/**
 * CODE-READ-1 (security read, 6): ONE ceiling of the server over calculations,
 * rules and queries together, so that three sets of places do not add up. An
 * isolate takes its fixed memory and its thread's heap.
 */
export class IsolateCeiling {
  readonly #sets = new Set<() => void>();
  #running = 0;
  constructor(readonly most: number) {}
  join(wake: () => void): void {
    this.#sets.add(wake);
  }
  /** `spare`: places this set leaves to the others. */
  room(spare: number): boolean {
    return this.#running + spare < this.most;
  }
  take(): void {
    this.#running += 1;
  }
  leave(): void {
    this.#running -= 1;
    for (const wake of this.#sets) wake();
  }
}
export const ISOLATE_CEILING = new IsolateCeiling(
  Math.floor(
    COMPANY_CODE_PLACES.serverMegabytes / COMPANY_CODE_PLACES.megabytes,
  ),
);

export class LogicBlockEvaluationSlots {
  readonly #active = new Map<string, number>();
  readonly #waiters: SlotWaiter[] = [];
  #total = 0;
  /** When a waiting customer was last served, by turn. */
  readonly #served = new Map<string, number>();
  #turn = 0;

  constructor(
    readonly limits: {
      readonly perTenant: number;
      readonly process: number;
      readonly waiting: number;
      readonly waitMs: number;
      /** Places under the ceiling this set never takes. */
      readonly spare?: number;
    } = LOGIC_BLOCK_EVALUATION_LIMITS,
    readonly ceiling?: IsolateCeiling,
  ) {
    ceiling?.join(() => this.#wake());
  }

  /** Evaluations of `tenant` running now (test seam and diagnostics). */
  active(tenant: string): number {
    return this.#active.get(tenant) ?? 0;
  }

  #free(tenant: string): boolean {
    return (
      this.#total < this.limits.process &&
      this.active(tenant) < this.limits.perTenant &&
      (this.ceiling?.room(this.limits.spare ?? 0) ?? true)
    );
  }

  /** By turns between customers: who was served longest ago comes first. */
  #wake(): void {
    const next = this.#waiters
      .filter(({ tenant }) => this.#free(tenant))
      .sort(
        (a, b) =>
          (this.#served.get(a.tenant) ?? 0) - (this.#served.get(b.tenant) ?? 0),
      )[0];
    if (!next) return;
    this.#waiters.splice(this.#waiters.indexOf(next), 1);
    next.grant();
  }

  #take(tenant: string): () => void {
    this.#total += 1;
    this.#active.set(tenant, this.active(tenant) + 1);
    this.ceiling?.take();
    this.#served.delete(tenant);
    this.#served.set(tenant, (this.#turn += 1));
    // Only the order of the latest matters; the map does not grow for ever.
    if (this.#served.size > 1_000)
      this.#served.delete(this.#served.keys().next().value!);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.#total -= 1;
      const left = this.active(tenant) - 1;
      if (left) this.#active.set(tenant, left);
      else this.#active.delete(tenant);
      if (this.ceiling) this.ceiling.leave();
      else this.#wake();
    };
  }

  /** A release function, or null when no slot came free in time. */
  acquire(tenant: string, person?: string): Promise<(() => void) | null> {
    // Another tenant's waiter blocked only by its own cap does not hold this
    // one back; one of the same tenant goes first.
    if (this.#free(tenant) && !this.#waiters.some((w) => w.tenant === tenant))
      return Promise.resolve(this.#take(tenant));
    if (
      this.#waiters.filter((w) => w.tenant === tenant).length >=
        this.limits.waiting ||
      // One person never fills the places where their colleagues wait.
      (person !== undefined &&
        this.#waiters.some((w) => w.tenant === tenant && w.person === person))
    )
      return Promise.resolve(null);
    return new Promise((resolve) => {
      const waiter: SlotWaiter = {
        tenant,
        person,
        grant: () => {
          clearTimeout(timer);
          resolve(this.#take(tenant));
        },
      };
      const timer = setTimeout(() => {
        const at = this.#waiters.indexOf(waiter);
        if (at >= 0) this.#waiters.splice(at, 1);
        resolve(null);
      }, this.limits.waitMs);
      this.#waiters.push(waiter);
    });
  }
}

/** The serving process's one set of slots. */
export const LOGIC_BLOCK_EVALUATION_SLOTS = new LogicBlockEvaluationSlots(
  LOGIC_BLOCK_EVALUATION_LIMITS,
  ISOLATE_CEILING,
);

/**
 * Evaluate an approved block in the serving process: only the executable the
 * platform compiled at drafting (and re-checked at approval) runs; a block
 * without one is refused, never compiled here. With `tenant`, the evaluation
 * takes one of that tenant's slots first.
 */
export async function evaluateApprovedLogicBlock(
  block: Pick<
    LogicBlockDefinition,
    'inputs' | 'outputs' | 'compiled' | 'looksUp' | 'uses' | 'draws'
  >,
  readable: Readonly<Record<string, unknown>>,
  options: LogicBlockOptions & {
    readonly tenant?: string;
    readonly slots?: LogicBlockEvaluationSlots;
  } = {},
): Promise<LogicBlockEvaluation> {
  if (!block.compiled)
    return refusedLogicBlock(
      'LOGIC_BLOCK_COMPILE_REFUSED',
      'The calculation has no approved program.',
    );
  const came = performance.now();
  const release =
    options.tenant === undefined
      ? () => undefined
      : await (options.slots ?? LOGIC_BLOCK_EVALUATION_SLOTS).acquire(
          options.tenant,
        );
  if (!release)
    return refusedLogicBlock(
      'LOGIC_BLOCK_BUSY',
      'Too many calculations are running for this workspace right now. Try again.',
    );
  try {
    return await evaluateCompiledLogicBlock(
      block,
      block.compiled.executable,
      readable,
      options.tenant === undefined
        ? options
        : {
            company: options.tenant,
            // What was waited here is not waited once more in the room.
            patience: {
              leftMs:
                LOGIC_BLOCK_EVALUATION_LIMITS.waitMs -
                (performance.now() - came),
            },
            ...options,
          },
    );
  } finally {
    release();
  }
}

/**
 * SANDBOXED-LOGIC-2 (owner ruling 3): release verification runs every logic
 * block of a release against each of its own examples, through the stored
 * program the serving process will run (never the compiler). The issues are
 * empty when every example returns exactly its declared output; a release
 * with any issue is not admitted, so a block that fails its own examples can
 * never go live, however it got there.
 *
 * One that gives way is left out (CODE-READ-1, CODE-SCREEN-1): it decides nothing that is saved,
 * and an example that passes the time limit on a busy server must not stop a
 * change to something else. A new or changed one is proved when it is drafted and
 * when it is approved (`changedLogicBlockIssues`). The staff worker proves none:
 * it must, before `saveLogicBlock` leaves `STAFF_KINDS_NEVER_OPENED`.
 */
export async function releaseLogicBlockIssues(
  definition: object,
  options: LogicBlockOptions = {},
): Promise<string[]> {
  const blocks =
    ('logicBlocks' in definition
      ? (definition.logicBlocks as readonly LogicBlockDefinition[] | undefined)
      : undefined) ?? [];
  const issues: string[] = [];
  for (const block of blocks.filter((one) => !givesWay(one)))
    for (const example of block.examples) {
      const evaluation = await evaluateApprovedLogicBlock(
        block,
        example.input,
        { rank: 'background', ...options },
      );
      // Nothing ran, so nothing was found out about the release.
      if (
        evaluation.status === 'refused' &&
        (evaluation.code === 'LOGIC_BLOCK_NO_ROOM' ||
          evaluation.code === 'LOGIC_BLOCK_NOT_STARTED')
      )
        throw new CompanyCodeNoRoom();
      if (evaluation.status !== 'evaluated')
        issues.push(
          `“${block.label}”, example “${example.label}”: ${evaluation.message}`,
        );
      else if (!logicBlockExamplePassed(block, example, evaluation.values))
        issues.push(
          `“${block.label}”, example “${example.label}”: gave ${canonicalize(logicBlockShown(block, example.input, evaluation.values))}, expected ${canonicalize(example.output)}.`,
        );
      else {
        const problem = exampleRingProblem(block, evaluation.values);
        if (problem)
          issues.push(`Example “${example.label}”: ${problem.message}`);
      }
    }
  return issues;
}

/** A release whose logic blocks do not pass their own examples. */
export class LogicBlockReleaseRefusal extends Error {
  readonly code = 'RELEASE_LOGIC_BLOCK_EXAMPLE_FAILED';
  constructor(readonly issues: readonly string[]) {
    super(
      `A calculation in this release did not pass its own examples: ${issues.join(' ')}`,
    );
    this.name = 'LogicBlockReleaseRefusal';
  }
}
