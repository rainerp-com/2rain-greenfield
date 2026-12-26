/**
 * LOST-SAYS-1: a list of steps says what really happened. On `LOST_TOLD_STEPS`,
 * over HTTP as a browser sends it, one slow step or one held lock at a time.
 */
import assert from 'node:assert/strict';

import type { LostCase } from './lost-unit-cases.js';
import { pages } from './lost-unit-page-cases.js';
import type { LostWorld } from './lost-unit-world.js';
import { TYPES } from './three-in-one-setup.js';

const RENTAL = TYPES.rental;
const LONG = /This took too long, so nothing was done; try again\./u;
const CHANGED = /Something changed|changed since|changed; check/u;

/** Every journal entry waits so long, or only the first `times` of them: a
 * sequence keeps its count when a review is undone. */
export async function slowly<T>(
  w: LostWorld,
  seconds: number,
  times: number,
  run: () => Promise<T>,
): Promise<T> {
  await w.admin.query(
    `CREATE SEQUENCE public.slow_turns;
     GRANT USAGE ON SEQUENCE public.slow_turns TO PUBLIC;
     CREATE FUNCTION public.slow_step() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
       IF nextval('public.slow_turns')<=${String(times)} THEN PERFORM pg_sleep(${String(seconds)}); END IF; RETURN NEW; END $$;
     CREATE TRIGGER slow_step BEFORE INSERT ON platform.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.slow_step()`,
  );
  try {
    return await run();
  } finally {
    await w.admin.query(
      `DROP TRIGGER slow_step ON platform.ledger_entries; DROP FUNCTION public.slow_step(); DROP SEQUENCE public.slow_turns`,
    );
  }
}

export const REASON_CASES: readonly LostCase[] = [
  {
    name: 'one slow step ends a review once: it is tried again by itself, and the drafts stand on the page once',
    async run(w) {
      const rental = await w.out('Slow once', await w.unit('Loader S1'), 10);
      await pages(w, async ({ review }) => {
        const before = await w.stock();
        const page = await slowly(w, 6, 1, () => review(rental, 'report_lost'));
        assert.equal(page.status, 200, page.said);
        assert.doesNotMatch(page.said, CHANGED);
        const drafts = [...page.html.matchAll(/data-step-draft="[^"]+"/gu)];
        const again = await review(rental, 'report_lost');
        assert.equal(
          drafts.length,
          [...again.html.matchAll(/data-step-draft="[^"]+"/gu)].length,
        );
        assert.deepEqual(await w.stock(), before);
      });
    },
  },
  {
    name: 'a step that is always too slow is told as that, never as a change, and leaves nothing behind',
    async run(w) {
      const rental = await w.out('Slow', await w.unit('Loader S2'), 10);
      const known = (await w.bills()).length;
      await pages(w, async ({ review }) => {
        const page = await slowly(w, 11, 99, () =>
          review(rental, 'report_lost'),
        );
        assert.equal(page.status, 422, page.said);
        assert.match(page.said, LONG);
        assert.doesNotMatch(page.said, CHANGED);
        assert.equal((await w.bills()).length, known);
        assert.equal(await w.state(RENTAL, rental), 'agreed');
      });
    },
  },
];
