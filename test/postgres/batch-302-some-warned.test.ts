// postgres-suite: postgres-918 (estimate 45 s)
/**
 * BATCH-302: a rule makes a record and does its next move (BANK-RULES-1), and the
 * company wants a person warned before that move only of some records (OUTSIDE-1-A1).
 * Of many rows the one it is asked of stays, with the words; the other one goes. A
 * harbour log and a berth check, which no code names. Everything is invented.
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
    askedWhen: {
      kind: 'hasWords',
      schemaVersion: 'v6',
      operand: {
        kind: 'field',
        schemaVersion: 'v6',
        fieldId: `${NS}:field.${CHECK}_berth`,
        select: 'value',
      },
      words: 'north',
    },
  },
  // OUTSIDE-1-A4: and words, which only a person on its page agrees to.
  {
    kind: 'guardMove',
    entity: typeOf(CHECK),
    action: 'Report',
    requires: {
      kind: 'wordsAgreed',
      title: 'Harbour rule',
      text: 'Whoever reports a berth has been there.',
    },
    askedWhen: {
      kind: 'hasWords',
      schemaVersion: 'v6',
      operand: {
        kind: 'field',
        schemaVersion: 'v6',
        fieldId: `${NS}:field.${CHECK}_berth`,
        select: 'value',
      },
      words: 'west',
    },
  },
];
const WARNED = /Findings/u;
const NOBODY = /Nobody has agreed to “Harbour rule”/u;

test(
  'a rule does the move of a record that the warning is not asked of, and never past one that it is',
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
      'batch-302-some-warned',
      [...chain, ...([book, undo, one, all] as unknown as Json[])],
      async (w) => {
        const { http, text, pathOf, yes } = await rowMakePages(w, {
          book,
          undo,
        });
        const log = async (place: string) => {
          const recordId = randomUUID();
          const done = await w.world.invoke(`${LOG}_create`, {
            recordId,
            legalEntityId: COMPANY,
            relations: {},
            values: { [`${NS}:field.${LOG}_place`]: place },
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const recordId = await log('North pier');
        await log('South pier');
        const west = await log('West pier');
        const makes = async () =>
          Number(
            (
              await w.asOwner<{ n: string }>(
                'SELECT count(*)::text AS n FROM platform.row_makes WHERE live',
              )
            )[0]!.n,
          );

        await t.test(
          'of many rows only the one it is asked of is left out, with the words',
          async () => {
            const at = await pathOf(LOGS);
            const { html } = await http().post(at, {
              stepButton: all.actionId,
              stepStage: 'review',
            });
            assert.match(html, /data-step-review/u, text(html).slice(-1500));
            const said = await yes(at, html);
            assert.match(said, /A person has to read a warning first/u);
            assert.match(said, WARNED);
            assert.match(said, NOBODY, said.slice(-1500));
            assert.equal(await makes(), 1, said.slice(-1500));
          },
        );

        await t.test(
          'where it asks to agree to words, the row says so and offers no yes',
          async () => {
            const at = await pathOf(`${NS}:surface.${LOG}_detail`, {
              record: west,
            });
            const seen = await http().review(at, one.actionId, {
              rule: `${NS}:rowrule.custom_loose_moorings`,
            });
            assert.match(text(seen.html), NOBODY);
            assert.doesNotMatch(seen.html, /data-step-review/u);
            assert.equal(await makes(), 1);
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
            assert.equal(await makes(), 1);
            const said = await yes(at, seen.html);
            assert.match(said, /It is made\. Nothing is booked/u);
            assert.equal(await makes(), 2);
          },
        );
      },
    );
  },
);
