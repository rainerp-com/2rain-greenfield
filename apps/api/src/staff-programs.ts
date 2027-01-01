import pg from 'pg';
import { survivePoolClientErrors } from '@north-star/postgres-provider/pool-client-errors';
import { INVENTORY_WRITE_INVARIANTS } from '@north-star/postgres-provider/inventory-write-invariants';
import {
  startWorkflowScheduler,
  type WorkflowSchedulerConfig,
} from '@north-star/postgres-provider/workflow-worker';
import { companyCodePlace } from '../../../packages/postgres-provider/src/company-code-place.js';
import { readProgramsHere } from '../../../packages/postgres-provider/src/programs-here.js';
import { assertPilotDatabase, type StaffRealm } from './staff-protocol.js';
import { assertExactLogin } from './staff-publisher.js';

/** Named, so that whoever starts it reads what is missing and nothing else. */
export class StaffProgramsRefusal extends Error {
  override readonly name = 'StaffProgramsRefusal';
}

/** How often it looks whether programs were opened or shut. */
const LOOKS_EVERY_MILLISECONDS = 30_000;

/**
 * PROGRAMS-SIGNED-1: `staff programs`, the process that starts a company's
 * workflows in a store with the real sign-in and carries them on. Nothing ran
 * them there before. It holds two logins: the workflow worker's, and the pages'
 * own, with which a step acts as the robot of its workflow and never as a
 * person. It has no login that publishes a design, signs or changes a right.
 *
 * - The programs themselves run in the room of CODE-ROOM-1. Without one it does
 *   not start: beside these logins there is no other place for them.
 * - Whether anything may run is the database's one word, asked at each pass.
 *   While it is shut nothing is started or carried on, it says so once, and no
 *   setting changes that. When the word is opened it begins by itself.
 */
export async function openStaffPrograms({
  realm,
  workerDatabaseUrl,
  runtimeDatabaseUrl,
  report,
  businessClock,
  looksEvery = LOOKS_EVERY_MILLISECONDS,
}: {
  readonly realm: StaffRealm;
  readonly workerDatabaseUrl: string;
  readonly runtimeDatabaseUrl: string;
  readonly report: (line: string) => void;
  /** A test's own clock. */
  readonly businessClock?: WorkflowSchedulerConfig['businessClock'];
  readonly looksEvery?: number;
}) {
  if (typeof companyCodePlace() === 'string')
    throw new StaffProgramsRefusal(
      'STAFF_PROGRAMS_NO_ROOM the programs of a company run in a room of their own (staff room); name its socket in CODE_ROOM_SOCKET',
    );
  const worker = survivePoolClientErrors(
    new pg.Pool({ connectionString: workerDatabaseUrl, max: 1 }),
  );
  const runtime = survivePoolClientErrors(
    new pg.Pool({ connectionString: runtimeDatabaseUrl, max: 1 }),
  );
  let said: boolean | undefined;
  const look = async () => {
    const { open } = await readProgramsHere(worker);
    if (open === said) return;
    said = open;
    report(
      open
        ? 'STAFF_PROGRAMS_OPEN the workflows of this company run'
        : 'STAFF_PROGRAMS_CLOSED programs of a company are not open in this store; none is started or carried on',
    );
  };
  try {
    await assertExactLogin(worker, 'north_star_workflow_worker');
    await assertPilotDatabase(runtime, 'north_star_runtime', realm);
    await look();
  } catch (error) {
    await worker.end();
    throw error;
  } finally {
    await runtime.end();
  }
  const scheduler = startWorkflowScheduler(
    {
      workerDatabaseUrl,
      runtimeDatabaseUrl,
      ...(businessClock && { businessClock }),
      // This server narrows no query, as the ERP beside it says (staff-main.ts).
      narrowsNoQuery: true,
    },
    () => report('STAFF_PROGRAMS_PASS_FAILED'),
    [],
    INVENTORY_WRITE_INVARIANTS,
  );
  const timer = setInterval(() => {
    look().catch(() => report('STAFF_PROGRAMS_LOOK_FAILED'));
  }, looksEvery);
  return {
    /** One pass, for a test that does not wait for the clock. */
    worker: scheduler.worker,
    async close() {
      clearInterval(timer);
      await scheduler.close();
      await worker.end();
    },
  };
}
