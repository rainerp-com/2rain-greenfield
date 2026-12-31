/**
 * OUTSIDE-1, "the door" (migration `outside_door`): an owner's passkey opens
 * what a company shows outside, any owner closes it, and the staff worker
 * writes down what each release that went live shows. SQL decides all of it;
 * nothing here can widen what was signed, and no page is served through it.
 */
import type { Pool, PoolClient } from 'pg';

import { outsideNoteOf } from '../../canonical-model/src/outside-door.js';
import type { OutsideAudience } from '../../canonical-model/src/outside-view.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { formerCostsOf } from './former-starting-values.js';
import {
  withActivationVerifierTransaction,
  withoutReadSnapshot,
  withTrustedRequestTransaction,
} from './request-context.js';

/** The signed decision's kind (0092's registry). */
export const OUTSIDE_DOOR_DECISION = 'openOutside';

export interface OutsideDoorLeftOut {
  readonly item: string;
  readonly label: string;
  /** `waits`: not signed, or not the same any more. `otherDoor`: a button to a
   * page for the other people, whose door does not show it now. `right`: lines,
   * a linked record or an amount on a line that whoever opened the pages may
   * not read now. */
  readonly why:
    'cost' | 'later' | 'otherDoor' | 'right' | 'waits' | 'workedOut';
}
export interface OutsideDoorShown {
  readonly mayOpen: boolean;
  readonly mayClose: boolean;
  readonly door: {
    readonly state: 'live' | 'suspended' | 'ended';
    /** Why nothing goes out by it now; null: it is open. */
    readonly dark:
      | 'closed'
      | 'word'
      | 'restored'
      | 'checking'
      | 'account'
      | 'seat'
      | 'company'
      | 'right'
      | 'archived'
      | null;
    readonly openedAt: string;
    readonly openedBy: string | null;
    readonly stoppedAt: string | null;
    readonly stoppedBy: string | null;
    readonly stopReason:
      | 'owner'
      | 'replaced'
      | 'account'
      | 'seat'
      | 'company'
      | 'right'
      | 'archived'
      | null;
    readonly leftOut: readonly OutsideDoorLeftOut[];
  } | null;
}
/** How many records of each view go out, by the reader's own condition; `open`:
 * now, else by a yes to the design as it is. No part of what is signed. */
export interface OutsideDoorCounts {
  readonly open: boolean;
  readonly views: readonly OutsideCount[];
}
export interface OutsideCount {
  readonly label: string;
  readonly records: number;
}
/** Why a door could not be written down, in the words of the migration. */
export const OUTSIDE_DOOR_REFUSALS = [
  'ownerOnly',
  'notOpenedHere',
  'unavailable',
  'noRestoreNumber',
  'notChecked',
  'nothing',
  'notHeld',
] as const;
export type OutsideDoorRefusal = (typeof OUTSIDE_DOOR_REFUSALS)[number];

export interface OutsideDoorsGateway {
  /** Null: the installer has not opened this, and nothing ever was. */
  shown(
    view: never,
    company: string,
    audience: OutsideAudience,
  ): Promise<OutsideDoorShown | null>;
  /** For an owner who may read them; null for anybody else. It never fails, for
   * the page with "Close now" waits for it: `unknown` when it did not come. */
  counts(
    view: never,
    company: string,
    audience: OutsideAudience,
  ): Promise<OutsideDoorCounts | 'unknown' | null>;
  /** Written down for the owner to sign on Decisions; it opens nothing. */
  prepare(
    view: never,
    company: string,
    audience: OutsideAudience,
  ): Promise<OutsideDoorRefusal | null>;
  close(
    view: never,
    company: string,
    audience: OutsideAudience,
  ): Promise<OutsideDoorRefusal | null>;
}

/**
 * A count beside something that matters more: it waits half a second for a
 * table somebody holds and two in all, in a transaction of its own, and one
 * that fails is left out.
 */
export const countOrUnknown = <T>(
  inTransaction: (
    work: (client: Pick<PoolClient, 'query'>) => Promise<T>,
  ) => Promise<T>,
  count: (client: Pick<PoolClient, 'query'>) => Promise<T>,
): Promise<T | 'unknown'> =>
  inTransaction(async (client) => {
    // Never longer than the request itself has left.
    await client.query(
      `SELECT set_config('lock_timeout','500',true),
              set_config('statement_timeout',least(2000,coalesce(nullif(setting::integer,0),2000))::text,true)
         FROM pg_catalog.pg_settings WHERE name='statement_timeout'`,
    );
    return count(client);
  }).catch(() => 'unknown' as const);

const askDoor =
  <T>(
    does: 'close' | 'counts' | 'prepare' | 'shown',
    company: string,
    audience: OutsideAudience,
  ) =>
  async (client: Pick<PoolClient, 'query'>) =>
    (
      await client.query<{ answer: T }>(
        `SELECT platform.outside_door_${does}($1, $2) AS answer`,
        [company, audience],
      )
    ).rows[0]!.answer;

export const outsideCounts = (
  pool: Pool,
  context: TrustedRequestContext,
  company: string,
  audience: OutsideAudience,
): Promise<OutsideDoorCounts | 'unknown' | null> =>
  countOrUnknown(
    (work) =>
      withoutReadSnapshot(() =>
        withTrustedRequestTransaction(pool, context, work),
      ),
    askDoor<OutsideDoorCounts | null>('counts', company, audience),
  );

export function createOutsideDoorsGateway(pool: Pool): OutsideDoorsGateway {
  const ask = <T>(
    view: never,
    does: 'close' | 'prepare' | 'shown',
    company: string,
    audience: OutsideAudience,
  ) =>
    withoutReadSnapshot(() =>
      withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        askDoor<T>(does, company, audience),
      ),
    );
  const refusalOf = (error: unknown): OutsideDoorRefusal => {
    const found = OUTSIDE_DOOR_REFUSALS.find(
      (one) => error instanceof Error && error.message === `outside.${one}`,
    );
    if (!found) throw error;
    return found;
  };
  const press =
    (does: 'close' | 'prepare'): OutsideDoorsGateway['close'] =>
    (view, company, audience) =>
      ask(view, does, company, audience).then(() => null, refusalOf);
  return {
    shown: (view, company, audience) => ask(view, 'shown', company, audience),
    counts: (view, company, audience) =>
      outsideCounts(
        pool,
        trustedContextForRequestRuntimeView(view),
        company,
        audience,
      ),
    prepare: press('prepare'),
    close: press('close'),
  };
}

/**
 * Staff worker: ends the sessions of the login for people outside that stand
 * open too long (migration `outside_visitor` says how long, and whose). Run as
 * the login that cleans up for the worker, which may end no session itself.
 */
export async function endOutsideSessions(
  workflowWorker: Pick<Pool, 'query'>,
): Promise<number> {
  const { rows } = await workflowWorker.query<{ ended: number }>(
    'SELECT platform.outside_sessions_end() AS ended',
  );
  return rows[0]!.ended;
}

/** Workflow worker: empties the baskets of people outside that nobody used for
 * thirty days, at most so many at a time; how many went. */
export async function emptyOutsideGuests(
  workflowWorker: Pick<Pool, 'query'>,
  atMost = 500,
): Promise<number> {
  const { rows } = await workflowWorker.query<{ emptied: number }>(
    'SELECT platform.outside_guests_empty($1) AS emptied',
    [atMost],
  );
  return rows[0]!.emptied;
}

/** Whole releases are read, so a pass that has many to catch up on goes on in
 * the next one; the site stays dark until the last. */
const NOTES_PER_PASS = 20;

/**
 * Staff worker: writes the note of each release that went live, in turn, and
 * with the last one the plan of each live door. Nothing where the installer's
 * word is not stored. What ever held a cost is asked again for each note.
 */
export async function writeOutsideNotes(
  verifier: Pool,
  runtime: Pool,
  context: TrustedRequestContext,
  designOf: (revisionId: string) => Promise<unknown>,
): Promise<number> {
  const scope = [context.tenantId, context.environmentId];
  for (let written = 0; written < NOTES_PER_PASS; written += 1) {
    const [due] = await withActivationVerifierTransaction(
      verifier,
      context,
      async (client) =>
        (
          await client.query<{ fence: string; design: string }>(
            'SELECT fence, design FROM platform.outside_note_due($1, $2)',
            scope,
          )
        ).rows,
    );
    if (!due) return written;
    const former = await withTrustedRequestTransaction(
      runtime,
      context,
      (client) => formerCostsOf(client, context),
    );
    const note = outsideNoteOf(await designOf(due.design), former);
    await withActivationVerifierTransaction(verifier, context, (client) =>
      client.query('SELECT platform.outside_note_write($1, $2, $3, $4)', [
        ...scope,
        due.fence,
        JSON.stringify(note),
      ]),
    );
  }
  return NOTES_PER_PASS;
}
