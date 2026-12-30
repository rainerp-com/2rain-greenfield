// postgres-suite: postgres-877 (estimate 80 s)
/**
 * BANK-RULES-1: rules on a harbour log that no code names, for people who are not shown
 * every column of it; and the note that somebody was shown what a rule would have done,
 * which is written when all of the page is ready, for what is on it. Everything is
 * invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { recordSource } from '../../packages/canonical-model/src/record-sources.js';
import { rowRulesIn } from '../../packages/canonical-model/src/row-rule.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { rowMakePages } from '../helpers/row-make-pages.js';
import {
  CHECK,
  CHECKS,
  engineButton,
  harbour,
  LINES,
  LOG,
  MADE,
  RENT,
  rowRuleChain,
  typeOf,
} from '../helpers/row-rule-designs.js';

const LOGS = `${NS}:surface.${LOG}_list`;
const [STAND, SKIPPER] = ['custom_crane_stand', 'custom_skipper'];
/** A log says at which stand it was, and who was there: records with rights of their own. */
const linked = (type: string, label: string): readonly Json[] => [
  {
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  { kind: 'addLink', entity: typeOf(LOG), label, target: typeOf(type) },
];
/** The column of the list that shows the name of what a log is linked to. */
const nameOf = (chain: readonly Json[], type: string): string => {
  const found = recordSource(
    booksAuthored(chain),
    String(CHECKS.source),
  )!.columns.find(
    ({ rests }) => rests?.fieldIds?.[0] === `${NS}:field.${type}_name`,
  );
  assert.ok(found, `the list of logs has no column of ${type}`);
  return found.columnId;
};
/** It goes by a column that only who reads the stands is shown. */
const cranes = (chain: readonly Json[]): Json => ({
  ...CHECKS,
  label: 'Crane seen',
  when: {
    ...(CHECKS.when as Json),
    operand: {
      ...((CHECKS.when as Json).operand as Json),
      valueId: nameOf(chain, STAND),
    },
    words: 'crane',
  },
});

test(
  'a column that is kept from a person hides no rule from them, and no look is noted that was not whole',
  { timeout: 900_000 },
  async (t) => {
    const types = [
      ...linked(STAND, 'Crane stand'),
      ...linked(SKIPPER, 'Skipper'),
    ];
    const chain = rowRuleChain([
      ...types,
      CHECKS,
      cranes([...harbour, ...types]),
      { ...CHECKS, rule: `${NS}:rowrule.custom_loose_moorings`, alone: 'yes' },
      RENT,
    ]);
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    const all = engineButton(chain, LOGS, 'bookByRules');
    await withMonthlyBooks(
      'row-make-kept',
      [...chain, ...([book, undo, all] as unknown as Json[])],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const p = await rowMakePages(w, { book, undo });
        const { http, text, yes } = p;
        const logs = await p.pathOf(LOGS);
        const made = async (
          type: string,
          values: Json,
          relations: Json = {},
          company: string = COMPANY,
        ) => {
          const recordId = randomUUID();
          await g.done(`${type}_create`, {
            recordId,
            legalEntityId: company,
            relations,
            values,
          });
          return recordId;
        };
        const log = async (
          place: string,
          links: Readonly<Record<string, string>> = {},
          company: string = COMPANY,
        ) => {
          const relations: Json = {};
          for (const [type, name] of Object.entries(links))
            relations[`${NS}:relation.${LOG}_${type.replace('custom_', '')}`] =
              await made(type, { [`${NS}:field.${type}_name`]: name });
          return made(
            LOG,
            { [`${NS}:field.${LOG}_place`]: place },
            relations,
            company,
          );
        };
        /** The buyer may do all but read one of the two linked types. */
        const buyerSeesNo = (type: string) =>
          g.holds('buyer', null, [`${NS}:permission.${type}_read`]);
        const look = async (actor = 'manager') => {
          const { html } = await http(actor).post(logs, {
            stepButton: all.actionId,
            stepStage: 'review',
          });
          return { html, text: text(html) };
        };
        const makes = async () =>
          Number(
            (
              await w.asOwner<{ n: string }>(
                'SELECT count(*)::text AS n FROM platform.row_makes',
              )
            )[0]!.n,
          );
        const looks = async () =>
          (
            await w.asOwner<{ company: string }>(
              'SELECT company_id AS company FROM platform.row_rule_looks ORDER BY 1',
            )
          ).map(({ company }) => company);
        const live = async (actor = 'manager') =>
          text(
            await (
              await fetch(new URL('/?customize&ruleRows=live', w.app.baseUrl), {
                headers: { cookie: `northstar-demo-actor=${actor}` },
              })
            ).text(),
          );

        await t.test(
          'two rules fit: who is not shown the column of one is told the list is not whole',
          async () => {
            await log('North pier 7', { [STAND]: 'Crane is stuck' });
            await log('South pier 2', { [SKIPPER]: 'Captain Fog' });
            const whole = await look();
            assert.match(
              whole.text,
              /this row[\s\S]*South pier 2[\s\S]*It leaves[\s\S]*North pier 7[\s\S]*2 of your rules fit: “Crane seen”, “Loose moorings”/u,
              whole.text.slice(0, 1500),
            );
            await buyerSeesNo(STAND);
            const theirs = await look('buyer');
            assert.doesNotMatch(
              theirs.html,
              /data-step-review/u,
              theirs.text.slice(0, 1500),
            );
            assert.match(
              theirs.text,
              /is not shown to you whole: one of its rules goes by a column that is kept from you, so nothing of it was looked at/u,
              theirs.text.slice(0, 1500),
            );
            assert.doesNotMatch(theirs.text, /Crane is stuck/u);
          },
        );

        await t.test(
          'nor is it noted that such a person was shown what the rule would have done',
          async () => {
            const said = await live('buyer');
            assert.match(
              said,
              /In this company the rule does not go by itself, because not all of it could be looked at/u,
              said.slice(0, 1500),
            );
            assert.match(said, /it may fit others too/u);
            assert.deepEqual(await looks(), []);
          },
        );

        await t.test(
          'a kept column that no rule goes by stops nothing',
          async () => {
            await buyerSeesNo(SKIPPER);
            const seen = await look('buyer');
            assert.match(
              seen.text,
              /this row[\s\S]*South pier 2/u,
              seen.text.slice(0, 1500),
            );
            assert.doesNotMatch(seen.text, /not shown to you whole/u);
            const said = await live('buyer');
            assert.match(said, /the rule may go by itself in this company/u);
            assert.doesNotMatch(said, /it may fit others too/u);
            assert.deepEqual(await looks(), [COMPANY]);
          },
        );

        await t.test(
          'a company that came later is looked at again, and only with a row to look at; a fault notes nothing',
          async () => {
            const later = await f.company('LATER', 'Later company');
            const third = await f.company('THIRD', 'Third company');
            assert.match(
              await live(),
              /Loose moorings, Later company[\s\S]*because there is no row yet to look at/u,
            );
            assert.deepEqual(await looks(), [COMPANY]);
            await log('East pier', {}, later);
            await log('West pier', {}, third);
            // One of the notes fails, so none is written.
            await w.asOwner(`CREATE FUNCTION platform.test_no_look() RETURNS trigger LANGUAGE plpgsql AS
              $f$ BEGIN IF NEW.company_id = '${third}' THEN RAISE EXCEPTION 'test'; END IF; RETURN NEW; END $f$`);
            await w.asOwner(
              'CREATE TRIGGER test_no_look BEFORE INSERT ON platform.row_rule_looks FOR EACH ROW EXECUTE FUNCTION platform.test_no_look()',
            );
            assert.match(await live(), /could not be worked out just now/u);
            assert.deepEqual(await looks(), [COMPANY]);
            await w.asOwner(
              'DROP TRIGGER test_no_look ON platform.row_rule_looks',
            );
            assert.match(await live(), /it fits 1\b/u);
            assert.deepEqual(await looks(), [COMPANY, later, third].sort());
          },
        );

        await t.test(
          'the database notes no look for a company that is not there, or by who may not read what is made',
          async () => {
            const [rule] = rowRulesIn(booksAuthored(chain)).filter(
              (one) => one.alone,
            );
            const looked = (actor: string, company: string) =>
              w.app.runtime.entry.run(
                { headers: { cookie: `northstar-demo-actor=${actor}` } },
                (view) =>
                  w.app.runtime.ruleTrial.looked(view, [
                    { company, rule: { ...rule!, label: 'Another' } },
                  ]),
              );
            const before = await looks();
            await assert.rejects(
              looked('manager', randomUUID()),
              /rowMake\.refused/u,
            );
            await g.holds('buyer', null, [`${NS}:permission.${CHECK}_read`]);
            await assert.rejects(looked('buyer', COMPANY), /rowMake\.refused/u);
            assert.deepEqual(await looks(), before);
            await looked('manager', COMPANY);
            assert.equal((await looks()).length, before.length + 1);
          },
        );

        await t.test(
          'a design that changed between the look and the yes books nothing',
          async () => {
            const seen = await look();
            assert.match(seen.html, /data-step-review/u);
            const { html } = await http().post('/?customize', {
              action: 'draft',
              suggested: JSON.stringify({
                ...CHECKS,
                rule: `${NS}:rowrule.custom_loose_moorings`,
                fields: 'Berth = Place\nReason = "Somebody said so"',
                alone: 'yes',
              }),
            });
            const patchId = /data-patch-id="([^"]+)"/u.exec(html)?.[1];
            assert.ok(patchId, text(html).slice(-1500));
            for (const action of ['approve', 'activate'])
              assert.doesNotMatch(
                (await http().post('/?customize', { action, patchId })).html,
                /data-customize-result="refused"/u,
              );
            const before = await makes();
            assert.doesNotMatch(await yes(logs, seen.html), /is booked/u);
            assert.equal(await makes(), before);
            assert.match(
              await yes(logs, (await look()).html),
              /One row is booked/u,
            );
            // A rule that may go alone is live, so the changes lead to its look.
            const home = await (
              await fetch(new URL('/?customize', w.app.baseUrl), {
                headers: { cookie: 'northstar-demo-actor=manager' },
              })
            ).text();
            assert.match(home, /ruleRows=live">Look again at the rules/u);
          },
        );
      },
    );
  },
);
