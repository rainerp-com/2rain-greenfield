/**
 * PROGRAMS-SIGNED-1: whether a company's own programs (its workflows, and the
 * apps of others) are open in this store. The database says it, by one word
 * (`code_open('programs')`, migration `*_programs_word.sql`), and refuses by
 * itself; what stands here only says so to a person, instead of an empty list
 * or "not found". Nothing here opens or shuts anything.
 */
import type { Pool, PoolClient } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { EngineRelation } from './engine-source-reads.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type { StepEngine } from './step-engines.js';

export interface ProgramsHere {
  readonly open: boolean;
  /** What a workflow does itself after a yes, and going on after a new version,
   * is decided with the passkey on Decisions, never by a press on a page. */
  readonly signs: boolean;
}

export const PROGRAMS_CLOSED =
  'Workflows and apps of your company are not open here yet. Nothing was done.';
/** A step that a workflow does itself; the same for its yes and its no. */
export const PROGRAMS_SIGNED =
  'The workflow does this itself once somebody said yes. That takes your passkey: answer it on Decisions. Nothing was done here.';
export const GOING_ON_SIGNED =
  'Letting it go on after a new version takes your passkey: do it on Decisions. Nothing was done here.';

export const GOES_ON_SIGNED =
  'It can go on where it stood. That takes your passkey: choose it on Decisions, under Retry suspended workflow.';

export async function readProgramsHere(
  db: Pick<Pool | PoolClient, 'query'>,
): Promise<ProgramsHere> {
  const { rows } = await db.query<ProgramsHere>(
    'SELECT open, signs FROM platform.programs_here()',
  );
  return rows[0]!;
}

/** Asked once for each request of a person. */
export function programsHereOf(pool: Pool) {
  const asked = new WeakMap<RequestRuntimeView, Promise<ProgramsHere>>();
  return (view: RequestRuntimeView): Promise<ProgramsHere> => {
    let here = asked.get(view);
    if (!here)
      asked.set(
        view,
        (here = withTrustedRequestTransaction(
          pool,
          trustedContextForRequestRuntimeView(view),
          readProgramsHere,
        )),
      );
    return here;
  };
}

/** These acts, each of which says so where programs are closed: also on a page
 * that was open since before. */
export const whereProgramsAre = (
  here: (view: RequestRuntimeView) => Promise<ProgramsHere>,
  engines: readonly StepEngine[],
): readonly StepEngine[] =>
  engines.map((engine) => ({
    ...engine,
    // A row that somebody still sees gets the words; no list offers the act.
    may: async (view, thing, answers) =>
      (await here(view)).open
        ? engine.may(view, thing, answers)
        : thing.rowId !== null,
    read: async (view, thing, answers, given) =>
      (await here(view)).open
        ? engine.read(view, thing, answers, given)
        : { kind: 'refused', reason: 'closed', sentence: PROGRAMS_CLOSED },
  }));

/** What a list of them tells there. */
export const PROGRAMS_CLOSED_LIST: EngineRelation = Object.freeze({
  kind: 'refused',
  why: 'Workflows and apps of your company are not open here yet.',
  notYet: true,
});
