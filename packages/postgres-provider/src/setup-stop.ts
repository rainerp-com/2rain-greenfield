/**
 * STOP-1: a change that brings a proven fault does not go live. It is said before
 * anything is approved, and asked once more in the transaction that moves the live
 * pointer, of the two designs that stand there then.
 *
 * - A fault is what the one check proves (`isFault`). “Not known”, a hint and a
 *   check that broke or ran out of time stop nothing.
 * - It is a fault of THIS change when it does not stand in the live design, as the
 *   review tells it (`toldChange`). One that was live before locks nobody out.
 * - A step back and a recovery are never asked: they are the way out.
 * - What we ship is no company's own design, and no server stops at its start.
 *
 * It names no record type, kind of block or engine.
 */
import type { PoolClient } from 'pg';

import {
  setupStopWords,
  toldChange,
  type CheckedSetUp,
  type ToldFault,
} from '../../canonical-model/src/config-told.js';
import { setUpChecker, type SetUpChecker } from './setup-check.js';
import { workerLogDetail } from './worker-log-detail.js';

/** False: nothing is asked, read or refused, and no word is another one. True only
 * by the owner's own yes, and only where the findings are told
 * (`SETUP_CHECK_TOLD`): what is refused has to be read. */
export const SETUP_FAULT_STOPS: boolean = false;

/** One design as it is stored, and its own digest. */
export interface StoredDesign {
  readonly digest: string;
  readonly design: Uint8Array;
}
export interface SetUpStop {
  /** The faults that `after` brings to `before`; none, or null where nobody knows.
   * Refuses, to be asked again, where it found no turn or no time. */
  readonly brought: (
    before: StoredDesign,
    after: StoredDesign,
    waitMs?: number,
  ) => Promise<readonly ToldFault[] | null>;
}

/** What the set-up does not allow. Its words name nothing, for they are kept and read
 * by people who may not see all of the design; the page of the change says what it is
 * by the measure of who reads. The faults are there for the code. */
export class SetUpFaultRefusal extends Error {
  override readonly name = 'SetUpFaultRefusal';
  readonly code = 'CUSTOMIZE_SETUP_FAULT';
  constructor(readonly faults: readonly ToldFault[]) {
    super(setupStopWords.stopped);
  }
}
/** It is asked again in a moment, and nothing was decided. */
export class SetUpNotAskedYet extends Error {
  override readonly name = 'SetUpNotAskedYet';
  readonly code = 'CUSTOMIZE_SETUP_CHECK_BUSY';
  constructor() {
    super(setupStopWords.busy);
  }
}

/** Two designs, each at most 30 s, and the turn of others before them. */
const WAIT_MS = 90_000;
const PAUSE_MS = 500;

const broke = (error: unknown) =>
  process.stderr.write(`SETUP_STOP_NOT_CHECKED ${workerLogDetail(error)}\n`);
/** One for the process: what was worked out for the yes is there for the switch. */
let own: SetUpChecker | undefined;

export function setUpStop(check?: SetUpChecker): SetUpStop {
  const ask: SetUpChecker = (...of) =>
    (check ?? (own ??= setUpChecker({ broke })))(...of);
  const answerOf = async (
    { digest, design }: StoredDesign,
    left: () => number,
  ): Promise<CheckedSetUp | null> => {
    for (let broken = 0; ;) {
      const said = await ask(digest, () => Promise.resolve(design), left());
      if (said.is === 'checked') return said.design;
      if (said.is === 'tooLong') return null;
      // A break by chance is tried once more, and then nobody knows.
      if (said.is === 'broke' && ++broken > 1) return null;
      if (said.is === 'notInTime' || left() <= PAUSE_MS)
        throw new SetUpNotAskedYet();
      if (said.is === 'busy')
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  };
  return {
    brought: async (before, after, waitMs = WAIT_MS) => {
      if (before.digest === after.digest) return [];
      const end = performance.now() + waitMs;
      const left = () => Math.max(1, end - performance.now());
      const [was, is] = await Promise.all([
        answerOf(before, left),
        answerOf(after, left),
      ]);
      return was && is ? toldChange(was, is).brings : null;
    },
  };
}
/** What stands in every road to live; null while the switch is off. */
export const setUpStopNow = (): SetUpStop | null =>
  SETUP_FAULT_STOPS ? setUpStop() : null;

const pairOf = (before: StoredDesign, after: StoredDesign) =>
  `${before.digest} ${after.digest}`;
/** What nobody could check before the storage of a change was altered, and until
 * when. The switch comes minutes later at most, and does not find out by itself what
 * can only be refused while the storage is as it was. */
const unknownAtTheStorage = new Map<string, number>();
const UNTIL_THE_SWITCH_MS = 600_000;
type SetUpScope = { readonly tenantId: string; readonly environmentId: string };

/** The storage of one approved attempt may already have changed. A design shared
 * with another attempt, tenant or environment is no reason to pass that one. */
const storageKey = (scope: SetUpScope, attemptId: string, pair: string) =>
  JSON.stringify([scope.tenantId, scope.environmentId, attemptId, pair]);

export function nobodyKnewAtTheStorage(
  scope: SetUpScope,
  activationAttemptId: string,
  before: StoredDesign,
  after: StoredDesign,
): void {
  const now = performance.now();
  for (const [pair, until] of unknownAtTheStorage)
    if (until <= now) unknownAtTheStorage.delete(pair);
  unknownAtTheStorage.set(
    storageKey(scope, activationAttemptId, pairOf(before, after)),
    now + UNTIL_THE_SWITCH_MS,
  );
}

/** Asked on the transaction that decides: refuses, or there is nothing in the way. */
export type AskSetUp = (
  client: Pick<PoolClient, 'query'>,
  scope: SetUpScope,
  liveReleaseId: string,
  targetReleaseId: string,
) => Promise<void>;

class NotWorkedOut extends Error {
  constructor(
    readonly pair: string,
    readonly before: StoredDesign,
    readonly after: StoredDesign,
  ) {
    super('The set-up is checked first.');
  }
}

/**
 * Runs a transaction that asks. The check takes seconds, and nobody waits for a lock
 * that long: where the answer for these very two designs is not there, the
 * transaction ends with nothing done, the answer is worked out, and it runs again
 * from its start. So what decides is always read on its own locks. With the switch
 * off there is no `ask`, and nothing more is read.
 */
export async function askingSetUp<T>(
  stop: SetUpStop | null,
  run: (ask?: AskSetUp) => Promise<T>,
  activationAttemptId?: string,
): Promise<T> {
  if (!stop) return run();
  const known = new Map<string, readonly ToldFault[] | null>();
  const ask: AskSetUp = async (client, scope, live, target) => {
    const { rows } = await client.query<{
      release_id: string;
      digest: string;
      design: Buffer;
      theirs: boolean;
    }>(
      `SELECT release.release_id, revision.content_hash AS digest,
              revision.desired_state AS design,
              revision.provenance = 'tenantAuthored' AS theirs
         FROM platform.tenant_releases AS release
         JOIN platform.app_package_revisions AS revision
           ON revision.tenant_id = release.tenant_id
          AND revision.revision_id = release.app_package_revision_id
        WHERE release.tenant_id = $1 AND release.environment_id = $2
          AND release.release_id = ANY($3::uuid[])`,
      [scope.tenantId, scope.environmentId, [live, target]],
    );
    const [before, after] = [live, target].map((id) =>
      rows.find((row) => row.release_id === id),
    );
    if (!before || !after) throw new Error('A design to check is not there.');
    if (!after.theirs) return;
    const pair = pairOf(before, after);
    if (
      activationAttemptId &&
      (unknownAtTheStorage.get(storageKey(scope, activationAttemptId, pair)) ??
        0) > performance.now()
    )
      return;
    if (!known.has(pair)) throw new NotWorkedOut(pair, before, after);
    const faults = known.get(pair);
    if (faults?.length) throw new SetUpFaultRefusal(faults);
  };
  for (;;)
    try {
      return await run(ask);
    } catch (error) {
      if (!(error instanceof NotWorkedOut) || known.has(error.pair))
        throw error;
      known.set(error.pair, await stop.brought(error.before, error.after));
    }
}
