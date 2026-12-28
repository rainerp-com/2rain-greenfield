/**
 * SMART-LIST-1: “Journals that repeat” as a company makes it, with one press on
 * its ready-made design, and as a person who may see the journals reads it.
 */
import {
  REPEATS,
  REPEATS_SOURCE,
} from '../../packages/canonical-model/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { booksAuthored, repeats } from './monthly-books-designs.js';
import type { withMonthlyBooks } from './monthly-books-world.js';
import { readSourceView, readyList } from './source-lists.js';

type World = Parameters<Parameters<typeof withMonthlyBooks>[2]>[0];

/** The part, and the list over its months. */
export const repeatsWithList = () => [
  repeats(),
  readyList(REPEATS_SOURCE)(booksAuthored([repeats()])) as never,
];

export const repeatMonthsOf =
  (w: World) =>
  async (label = 'Every month') => {
    const { rows } = await w.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        readSourceView(
          w.app.runtime.queryGateway,
          view as never,
          `${NS}:surface.custom_journals_that_repeat_list`,
          label,
          COMPANY,
        ),
    );
    return rows.map(({ recordId, text }) => ({
      recordId,
      name: text[REPEATS.name],
      month: text[REPEATS.month],
      amount: text[REPEATS.amount],
      state: text[REPEATS.state],
      note: text[REPEATS.note],
    }));
  };
