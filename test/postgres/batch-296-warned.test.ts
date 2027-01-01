// postgres-suite: postgres-348 (estimate 40 s)
/**
 * BATCH-296: a rule makes a record and does its next move (BANK-RULES-1), and the
 * company wants a person warned before that move (AI-WARNS-1). Who presses for one row
 * reads the words before the yes; where many rows go at once nobody would, so the row
 * stays. A harbour log and a berth check, which no code names. Everything is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { rowMakePages } from '../helpers/row-make-pages.js';
import {
  BY_HAND,
  CHECK,
  CHECKS,
  engineButton,
  LINES,
  LOG,
  MADE,
  rowRuleChain,
  typeOf,
} from '../helpers/row-rule-designs.js';

/** A check is reported by its own action, and best with a line that says what was seen. */
const reported: readonly Json[] = [
  {
    kind: 'addLineTable',
    entity: typeOf(CHECK),
    label: 'Findings',
    fields: [{ label: 'Seen', type: 'text' }],
  },
  {
    kind: 'declareLifecycle',
    entity: typeOf(CHECK),
    initial: 'Found',
    states: [{ label: 'Found' }, { label: 'Reported' }],
    transitions: [{ label: 'Report', from: 'Found', to: 'Reported' }],
  },
  {
    kind: 'guardMove',
    entity: typeOf(CHECK),
    action: 'Report',
    requires: {
      kind: 'hasLine',
      lines: `${NS}:relation.${CHECK}_lines_parent`,
    },
    otherwise: 'warn',
  },
];
const WARNED = /Findings/u;

test(
  'a rule never does a move past a warning that nobody read',
  { timeout: 600_000 },
  async (t) => {
    const chain = rowRuleChain(
      [{ ...CHECKS, then: 'Report' }, BY_HAND],
      reported,
    );
    const LOGS = `${NS}:surface.${LOG}_list`;
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    const one = engineButton(
      chain,
      `${NS}:surface.${LOG}_detail`,
      'makeFromRow',
    );
    const all = engineButton(chain, LOGS, 'bookByRules');
    await withMonthlyBooks(
      'batch-296-warned',
      [...chain, ...([book, undo, one, all] as unknown as Json[])],
      async (w) => {
        const { http, text, pathOf, yes } = await rowMakePages(w, {
          book,
          undo,
        });
        const recordId = randomUUID();
        const done = await w.world.invoke(`${LOG}_create`, {
          recordId,
          legalEntityId: COMPANY,
          relations: {},
          values: { [`${NS}:field.${LOG}_place`]: 'North pier' },
        } as never);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        const makes = async () =>
          Number(
            (
              await w.asOwner<{ n: string }>(
                'SELECT count(*)::text AS n FROM platform.row_makes WHERE live',
              )
            )[0]!.n,
          );

        await t.test(
          'of many rows it is left out, with the words, and nothing of it stays',
          async () => {
            const at = await pathOf(LOGS);
            const { html } = await http().post(at, {
              stepButton: all.actionId,
              stepStage: 'review',
            });
            assert.match(html, /data-step-review/u, text(html).slice(-1500));
            const said = await yes(at, html);
            assert.match(said, /Nothing was booked/u, said.slice(-1500));
            assert.match(said, /A person has to read a warning first/u);
            assert.match(said, WARNED);
            assert.equal(await makes(), 0);
          },
        );

        await t.test(
          'at the row itself the words stand before the yes, and the yes is to them',
          async () => {
            const at = await pathOf(`${NS}:surface.${LOG}_detail`, {
              record: recordId,
            });
            const seen = await http().review(at, one.actionId, {
              rule: `${NS}:rowrule.custom_loose_moorings`,
            });
            assert.match(seen.html, /data-step-review/u, text(seen.html));
            assert.match(text(seen.html), WARNED);
            assert.doesNotMatch(text(seen.html), /A person has to read/u);
            assert.equal(await makes(), 0);
            const said = await yes(at, seen.html);
            assert.match(said, /It is made\. Nothing is booked/u);
            assert.equal(await makes(), 1);
          },
        );
      },
    );
  },
);
