/**
 * CODE-ROOM-1: WHERE a company's program runs, said once by the program that
 * starts (ADR-0096, condition 10; ADR-0073, A6). `here` is this very process
 * and is only for one that holds no customer's login: the local demo, the
 * forked child of a check there, and the tests. Every signed-in process says a
 * room or `nowhere` before it does anything else, and can never say `here`
 * after that. Whoever says nothing runs nothing: silence is no.
 *
 * This file knows no socket and no process, so what runs a program can import
 * it (test/architecture/logic-block-authority.test.ts).
 */
import type { LogicBlockDefinition } from '@north-star/canonical-model';

export type LogicBlockRun =
  | { readonly kind: 'done'; readonly output: string }
  | {
      readonly kind:
        | 'execution-failed'
        | 'invalid-output'
        /** Plain values, but more of them than may leave the isolate. */
        | 'too-large'
        | 'cpu-limit'
        | 'time-limit'
        /** The worker ended before the program ran: no fault of the program. */
        | 'not-started'
        /** No room, none free in time, or none that answered: nothing ran. */
        | 'no-room';
    };

/** What one evaluation may use. */
export interface LogicBlockLimits {
  readonly instructionBudget: number;
  readonly wallMs: number;
  readonly heapBytes: number;
  readonly inputBytes: number;
  readonly outputBytes: number;
  readonly rows: number;
  /** How deep plain values may be nested on their way out. */
  readonly depth: number;
}

/**
 * Who waits for a run: a person who saves or presses, holding a row and a
 * connection; a page; or nobody (examples, a workflow). The last two never take
 * the places that are kept for the first.
 */
export type RoomRank = 'save' | 'page' | 'background';
export interface RoomAsker {
  /** The customer whose program it is; only counts places. */
  readonly company?: string;
  readonly rank: RoomRank;
  /** What is left of the time that all runs of one act may wait for a place. */
  readonly patience: { leftMs: number };
}

export interface WorkflowStepAsk {
  readonly executable: string;
  readonly input: string;
  readonly cpuMs: number;
  readonly legacyWait: boolean;
  readonly traceMethods?: readonly string[];
}
export type CompanyCodeCompile =
  | {
      readonly what: 'logicBlock';
      readonly block: Pick<LogicBlockDefinition, 'inputs' | 'outputs' | 'body'>;
    }
  | {
      readonly what: 'workflow';
      readonly body: string;
      readonly declarations: string;
    };

/** A room of its own for each run. Each throws `CompanyCodeNoRoom` or answers. */
export interface CompanyCodeRoom {
  run(
    asker: RoomAsker,
    program: string,
    input: string,
    limits: LogicBlockLimits,
  ): Promise<LogicBlockRun>;
  /** One step of a workflow: the isolate's own words, not yet believed. */
  step(
    asker: RoomAsker,
    ask: WorkflowStepAsk,
  ): Promise<
    | { readonly kind: 'outcome'; readonly outcome: string }
    | { readonly kind: 'time-limit' | 'ended' }
  >;
  /** Compiles, and runs nothing of the company. */
  compile(
    asker: RoomAsker,
    ask: CompanyCodeCompile,
    wallMs: number,
  ): Promise<
    | { readonly kind: 'outcome'; readonly outcome: string }
    | { readonly kind: 'time-limit' | 'ended' }
  >;
}

/**
 * There was no room to run in: none is set up, none was free in time, or it did
 * not answer. Nothing ran, so nothing is known about the program: it is never
 * told as the program's fault, costs no attempt, and clears by itself.
 */
export class CompanyCodeNoRoom extends Error {
  override readonly name = 'CompanyCodeNoRoom';
  readonly code = 'COMPANY_CODE_NO_ROOM';
  constructor(options?: ErrorOptions) {
    super(COMPANY_CODE_NO_ROOM, options);
  }
}
/** What a person reads then. */
export const COMPANY_CODE_NO_ROOM =
  'Programs of a company cannot run right now. Nothing was changed. Try again in a moment.';

export type CompanyCodePlace = 'here' | 'nowhere' | CompanyCodeRoom;
let place: CompanyCodePlace = 'nowhere';
let besideLogins = false;

/** Said once at the start of every process that may hold a login. */
export function companyCodeRunsIn(room: CompanyCodeRoom | 'nowhere'): void {
  besideLogins = true;
  place = room;
}
/** Said by a process that holds no customer's login: the local demo, a test. */
export function companyCodeRunsHere(): void {
  if (besideLogins)
    throw new Error('A program of a company never runs beside a login');
  place = 'here';
}
export const companyCodePlace = (): CompanyCodePlace => place;
