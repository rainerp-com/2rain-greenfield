/**
 * PICK-2: an act on the books of a company, pressed as its page does it today (the
 * page's own half, `company-act-step.ts`) and by its choices
 * (`books-act-behavior.ts`), which end at the operation itself.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { BOOKS_ACTS } from '../../packages/canonical-model/src/books-acts.js';
import {
  chosenForBooksAct,
  operationOf,
  pressBooksAct,
  type BooksActDoors,
  type BooksActKind,
} from '../../packages/postgres-provider/src/books-act-behavior.js';
import { withTrustedRequestCheck } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { id } from './config-made-up.js';
import {
  codeOf,
  Refusal,
  type BehaviorLedger,
} from './ledger-behavior-world.js';

export type Typed = Readonly<Record<string, string>>;
const THING = {
  ...{ entityId: id('entity.legal_entity'), recordId: COMPANY },
  ...{ rowId: null, company: COMPANY },
};

export type BooksActDesk = ReturnType<typeof deskOver>;
/** The desk, for as long as the work at it takes. */
export async function withBooksActDesk(
  ledger: BehaviorLedger,
  design: Row,
  work: (desk: BooksActDesk) => Promise<void>,
): Promise<void> {
  const people = new pg.Pool({
    ...ledger.at.pool.options,
    ...{ user: 'north_star_runtime', max: 1 },
  });
  try {
    await work(deskOver(ledger, design, people));
  } finally {
    await people.end();
  }
}

function deskOver(
  ledger: BehaviorLedger,
  design: Row,
  /** The login of everybody who works here. */
  people: pg.Pool,
) {
  const { at, books, driver, read } = ledger;
  const engine = (kind: BooksActKind) => at.runtime.engines.of(kind)!;
  const look: BooksActDoors<void>['look'] = (through) =>
    driver.owner()(async (view) => {
      const { rows } = await withTrustedRequestCheck(
        people,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{
            told: {
              findings: {
                exceptionCount: number | null;
                digest: string | null;
              } | null;
            } | null;
          }>('SELECT platform.ledger_close_review($1,$2,$3,$4,$5) AS told', [
            COMPANY,
            view.release.releaseId,
            view.pointer.fence,
            view.entryPolicyVersion,
            through,
          ]),
      );
      const found = rows[0]?.told?.findings;
      return found
        ? { missing: found.exceptionCount, digest: found.digest }
        : null;
    });
  const press: BooksActDoors<void>['press'] = async (kind, says) => {
    const { revision } = await at.world.read('legal_entity', COMPANY);
    const said = await driver.invoke(
      driver.owner(),
      String(operationOf(design, kind).operationId),
      {
        ...{ recordId: COMPANY, expectedRevision: revision },
        arguments: says,
      },
      false,
    );
    if (said !== 'succeeded') throw new Refusal(codeOf(said));
  };
  return {
    doors: { read, look, press },
    /** The boxes that its page has now, with what is typed so far. */
    boxes: (kind: BooksActKind, typed: Typed) =>
      driver.owner()(async (view) => {
        const seen = await engine(kind).read(
          view,
          THING,
          { company: COMPANY, ...typed },
          { filled: false, search: {} },
        );
        if (seen.kind !== 'ask') throw new Error(JSON.stringify(seen));
        const closed = Object.keys(seen.closed ?? {});
        return BOOKS_ACTS.find((one) => one.kind === kind)!.asks.flatMap(
          ({ id: box }) => (closed.includes(box) ? [] : [box]),
        );
      }),
    /** Its page is filled in, read over and said yes to. */
    page: (
      kind: BooksActKind,
      typed: Typed,
      /** What happens between the reading and the yes. */
      meanwhile?: () => Promise<unknown>,
    ): Promise<void> =>
      driver.owner()(async (view) => {
        const seen = await engine(kind).read(
          view,
          THING,
          { company: COMPANY, ...typed },
          { filled: true, search: {} },
        );
        await meanwhile?.();
        const done =
          seen.kind === 'review'
            ? await seen.run({
                ...{ requestKey: randomUUID(), proof: null, carry: null },
                stillAgreed: () => true,
              })
            : seen;
        if (done.kind === 'done') return;
        throw new Refusal(
          done.kind === 'ask'
            ? `asks ${String((done as { problemAt?: string }).problemAt)}`
            : done.kind === 'refused'
              ? codeOf(done.named ?? done.reason)
              : done.kind,
        );
      }),
    choices: async (
      kind: BooksActKind,
      given: Typed,
      meanwhile?: () => Promise<unknown>,
    ): Promise<void> => {
      const seen = await chosenForBooksAct(
        ...([{ read, look }, kind, COMPANY, given] as const),
      );
      await meanwhile?.();
      await pressBooksAct<void>({ press }, design, kind, { given, read: seen });
    },
    account: (code: string): Promise<readonly Row[]> =>
      books.trusted([
        `SELECT to_jsonb(a) - ARRAY['account_id','account_code'] AS row FROM platform.ledger_accounts a
          WHERE a.company_id = $1 AND a.account_code = $2`,
        [COMPANY, code],
      ]),
    /** How far the books are closed, and every time that this was changed. */
    closings: (): Promise<readonly Row[]> =>
      books.trusted([
        `SELECT to_jsonb(c) AS books, (SELECT jsonb_agg(to_jsonb(l) - ARRAY['event_id','transaction_id','invocation_id','recorded_at'] ORDER BY l.event_number)
             FROM platform.boundary_lock_events l WHERE l.scope_id = c.company_id) AS events
           FROM platform.ledger_companies c WHERE c.company_id = $1`,
        [COMPANY],
      ]),
    /** The last change of that is undone, as if nobody had made it. */
    unclose: (through: string | null, events: number) =>
      books.trusted(
        ['SET LOCAL session_replication_role = replica', []],
        [
          'DELETE FROM platform.boundary_lock_events WHERE scope_id = $1 AND event_number > $2',
          [COMPANY, events],
        ],
        [
          'UPDATE platform.ledger_companies SET closed_through = $2 WHERE company_id = $1',
          [COMPANY, through],
        ],
      ),
  };
}
