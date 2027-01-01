// postgres-suite: postgres-926 (estimate 280 s)
/**
 * STANDING-YES-1, slice 4, on PostgreSQL: a bill to a customer, on types that no code
 * names, issued by a company's own program under a standing yes. It is counted by its
 * total, dated on a day that was signed, and the books say who did it and who answers.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { actedByButton } from '../../packages/postgres-provider/src/program-app-did.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { note, NOTE } from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { standingBooks } from '../helpers/standing-yes-books-world.js';
import type { YesTerms } from '../helpers/standing-yes-world.js';
import { ISSUE, J } from '../helpers/workflow-prepared-world.js';

/** “Up to 100.00 each, and 150.00 and 5 a day.” */
const BILLS: YesTerms = {
  most_count: 5,
  measure: 'total',
  currency: 'CAD',
  most_one: 10_000,
  most_day: 15_000,
};

test(
  'a bill is issued by itself up to what was signed, and a person has the rest',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'standing-yes-books',
      async ({ connection, pool }) => {
        const { booked, desk, done, draft, reads, y } = await standingBooks(
          connection,
          pool,
          () => ({ issue: { act: ISSUE } }),
          {
            more: [{ kind: 'declareChangeHistory', entity: NOTE, show: true }],
          },
        );
        try {
          /** Who the books say did it, and who answers. */
          const grants = async (record: string) =>
            (
              await pool.query<{ place: string; robot: boolean; ask: boolean }>(
                `SELECT g.place, EXISTS (SELECT FROM platform.standing_authorities a WHERE (a.robot_principal_id,a.holder_principal_id)=(g.principal_id,g.human_id)) AS robot, g.standing_ask IS NOT NULL AS ask
                   FROM (SELECT 'ledger' AS place,principal_id,human_id,standing_ask,input,invocation_id FROM platform.ledger_approval_grants
                     UNION ALL SELECT 'item',principal_id,human_id,standing_ask,input,invocation_id FROM platform.open_item_approval_grants) g
                  WHERE g.input->>'recordId'=$1 AND g.invocation_id IS NOT NULL ORDER BY 1`,
                [record],
              )
            ).rows;
          // What the owner reads before they sign, on the one page for all such acts.
          const page = J(
            await y.form(
              {
                what: `workflow:nudges ${ISSUE}`,
                howMany: '5',
                mostOne: '100',
                mostDay: '150',
                currency: 'CAD',
                daysBack: '1',
              },
              true,
            ),
          );
          assert.match(page, /"kind":"review"/u);
          assert.match(page, /CAD 100\.00 each, CAD 150\.00 and 5 a day/u);
          assert.match(page, /Today, or up to 1 days back/u);
          assert.match(page, /What is counted is its total, with its tax/u);
          assert.doesNotMatch(page, /It is a draft/u);
          await y.signed(ISSUE, BILLS);

          // 85.00 and its tax of 5%: what is counted is what the customer owes.
          const first = await draft('85');
          const review = reads(ISSUE);
          const owner = await review.owners(first);
          const one = await done('issue', first);
          assert.equal(one.seen?.state, 'done', J(one.seen));
          // Its review as the program has the words and figures of the owner's; the accounts
          // are told to who may read all journals, and the program did not sign for that.
          const untold = { ...owner, columns: [], rows: [] };
          assert.deepEqual(review.said, [untold]);
          assert.deepEqual([one.seen.figure, one.seen.sum], ['8925', '8925']);
          assert.deepEqual(await booked(first), [
            'receivable D 8925',
            'revenue C 8500',
            'tax_payable C 425',
          ]);
          // Nobody confirmed it: the grant names the program, the owner and the use.
          assert.deepEqual(await grants(first), [
            { place: 'item', robot: true, ask: true },
          ]);

          // 96.00 is within the limit, and with its tax it is not.
          const above = await draft('96');
          const waits = await done('issue', above);
          assert.equal(waits.seen?.state, 'waits', J(waits.seen));
          assert.equal(
            waits.seen.why,
            'CAD 100.80 is above 100.00, the most for one.',
          );
          assert.deepEqual(await booked(above), []);
          assert.equal(await y.status(waits.at), 'open');

          // The day is counted by what was issued.
          const more = await done('issue', await draft('60'));
          assert.equal(more.seen?.state, 'waits', J(more.seen));
          assert.match(
            more.seen.why!,
            /^CAD 152\.25 that day would be above 150\.00/u,
          );

          // Of another day, and in another currency, it is a person's.
          const old = await draft('10', { back: 1 });
          const late = await done('issue', old);
          assert.equal(late.seen?.state, 'waits', J(late.seen));
          assert.equal(
            late.seen.why,
            'It is dated on another day than the standing yes allows.',
          );
          assert.deepEqual(await booked(old), []);
          await y.signed(ISSUE, { ...BILLS, most_day: 90_000, days_back: 1 });
          const again = await done('issue', await draft('10', { back: 1 }));
          assert.equal(again.seen?.state, 'done', J(again.seen));
          await y.signed(ISSUE, { ...BILLS, currency: 'USD' });
          const abroad = await draft('10');
          const other = await done('issue', abroad);
          assert.equal(other.seen?.state, 'waits', J(other.seen));
          assert.equal(other.seen.why, 'Its amount is in another currency.');
          assert.deepEqual(await booked(abroad), []);

          await y.signed(ISSUE, { ...BILLS, most_day: 90_000 });
          // Taken is what is done: where somebody saves the paper between the two, it waits.
          const saved = await draft('20');
          const { operationGateway: gateway } = y.host;
          // Somebody else's request: it has nothing of the program's transaction.
          const moment = Promise.withResolvers<void>();
          const saving = moment.promise.then(() =>
            desk.world.invoke('custom_fee_note_update', {
              recordId: saved,
              expectedRevision: 1,
              patch: { [note('name')]: 'Another visit' },
            } as never),
          );
          Object.assign(y.host, {
            operationGateway: {
              invoke: gateway.invoke.bind(gateway),
              previewMoveWarnings: gateway.previewMoveWarnings.bind(gateway),
              prepareIssueConfirmation: async (
                ...of: Parameters<typeof gateway.prepareIssueConfirmation>
              ) => {
                moment.resolve();
                assert.equal((await saving).outcome, 'succeeded');
                return gateway.prepareIssueConfirmation(...of);
              },
            },
          });
          const meanwhile = await y.nudge('issue', saved);
          try {
            await y.pass();
          } finally {
            Object.assign(y.host, { operationGateway: gateway });
          }
          // The database has its own check too. A generic failure there must
          // never replace the explanation the person needs at this step.
          const waiting = await y.ask(meanwhile);
          assert.equal(
            waiting?.why,
            'Somebody changed its record at the moment the program did it.',
          );
          assert.equal(waiting?.state, 'waits', J(waiting));
          const faults = y.faults.splice(0);
          assert.equal(faults.length, 0, String((faults[0] as Error)?.stack));
          assert.deepEqual(await booked(saved), []);

          // A grant that names another use than the one this transaction took posts nothing.
          await pool.query(`
            CREATE FUNCTION public.another_use() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET session_replication_role='replica' AS $$ BEGIN
              UPDATE platform.open_item_approval_grants SET standing_ask=gen_random_uuid() WHERE grant_id=NEW.grant_id; RETURN NULL; END $$;
            CREATE TRIGGER zz_another_use AFTER INSERT ON platform.open_item_approval_grants FOR EACH ROW EXECUTE FUNCTION public.another_use();`);
          const forged = await draft('20');
          const at = await y.nudge('issue', forged);
          await y.pass();
          const wrong = await y.ask(at);
          await pool.query(
            'DROP TRIGGER zz_another_use ON platform.open_item_approval_grants; DROP FUNCTION public.another_use();',
          );
          assert.equal(wrong?.state, 'waits', J(wrong));
          assert.equal(y.faults.splice(0).length, 1);
          assert.deepEqual(await booked(forged), []);

          // What a person issues leaves the row it always left.
          const own = await draft('30');
          await y.as('manager', async (_, view) => {
            const { runtime } = desk;
            const read =
              await runtime.operationGateway.prepareIssueConfirmation(
                view as never,
                ISSUE,
                own,
                COMPANY,
              );
            await runtime.operationGateway.invoke(
              view as never,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: ISSUE,
                input: read.review.input,
                idempotencyKey: randomUUID(),
                confirmationGrant: read.grant,
              },
              runtime.operationMediation.issueInvocation(
                view as never,
                'UI',
                COMPANY,
              ),
            );
          });
          assert.deepEqual(await grants(own), [
            { place: 'item', robot: false, ask: false },
          ]);
          assert.equal((await booked(own)).length, 3);

          // Who did it, and what takes it back, in words.
          const told = J(
            await y.as('manager', (_, view) =>
              desk.runtime.recordChanges(view, COMPANY, {
                entityId: NOTE,
                recordId: first,
              }),
            ),
          );
          assert.match(told, /by itself, under the standing yes/u);
          assert.match(told, /This one: CAD 89\.25/u);
          assert.match(
            await y.as('manager', (_, view) =>
              Promise.resolve(
                actedByButton(view, { operation: ISSUE })!('“Visit”'),
              ),
            ),
            /^It issued “Visit”: it stands in the books and is owed\. Undo does not take that back/u,
          );

          // The books open by a word of their own.
          const text = (
            await pool.query<{ text: string }>(
              "SELECT pg_get_functiondef('north_star_internal.code_open(text)'::regprocedure) AS text",
            )
          ).rows[0]!.text;
          await pool.query(
            text.replace(
              /WHEN 'aloneBooks' THEN .*$/mu,
              "WHEN 'aloneBooks' THEN false",
            ),
          );
          const closed = await draft('5');
          const none = await done('issue', closed);
          assert.equal(none.seen, undefined);
          await assert.rejects(y.prepare(ISSUE, BILLS), /standingYes\.closed/u);
          assert.deepEqual(await booked(closed), []);
        } finally {
          await y.close();
        }
      },
      { ...LINEAGE_INSTALL_VOLUME },
    );
  },
);

test(
  'its tax is worked out for the program as for its owner, also where nothing is booked',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'standing-yes-books-tax',
      async ({ connection, pool }) => {
        const { done, draft, reads, y } = await standingBooks(
          connection,
          pool,
          () => ({ issue: { act: ISSUE } }),
          { posting: false },
        );
        try {
          await y.signed(ISSUE, BILLS);
          const record = await draft('85');
          const review = reads(ISSUE);
          const owner = await review.owners(record);
          const one = await done('issue', record);
          assert.equal(one.seen?.state, 'done', J(one.seen));
          assert.deepEqual(review.said, [owner]);
          assert.match(J(owner), /ca\.gst/u);
          assert.equal(one.seen.figure, '8925');
          // Without books it is the day of the paper itself that counts.
          const old = await done('issue', await draft('10', { back: 1 }));
          assert.equal(old.seen?.state, 'waits', J(old.seen));
          assert.equal(
            old.seen.why,
            'It is dated on another day than the standing yes allows.',
          );
        } finally {
          await y.close();
        }
      },
      { ...LINEAGE_INSTALL_VOLUME },
    );
  },
);

const TURN_BACK = 'northstar.steps:act.turn_back';
const JOURNAL = 'northstar.app:entity.bookkeeping_draft';
test(
  'a journal is turned back by itself, by the operation that also posts one, and by nothing else',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'standing-yes-books-entry',
      async ({ connection, pool }) => {
        const { booked, desk, done, journal, y } = await standingBooks(
          connection,
          pool,
          (day) => ({
            back: { act: TURN_BACK, of: JOURNAL, answers: { day } },
          }),
        );
        try {
          const form = J(await y.form());
          assert.match(form, /"label":"nudges: Turn back this journal"/u);
          assert.doesNotMatch(form, /stay a person’s/u);
          await y.signed(TURN_BACK, BILLS);
          const small = await journal('100');
          const one = await done('back', small);
          assert.equal(one.seen?.state, 'done', J(one.seen));
          assert.deepEqual([one.seen.figure, one.seen.sum], ['10000', '10000']);
          assert.deepEqual(await booked(small), [
            'expense C 10000',
            'expense D 10000',
            'revenue C 10000',
            'revenue D 10000',
          ]);
          const { rows } = await pool.query(
            `SELECT g.principal_id=a.robot_principal_id AS robot, g.human_id=a.holder_principal_id AS owner, i.channel, i.approving_human_id AS approver
               FROM platform.ledger_approval_grants g JOIN platform.standing_yes_asks q ON q.used_lease=g.standing_ask JOIN platform.standing_authorities a USING (authority_id)
               JOIN platform.trust_action_invocations i ON i.invocation_id=g.invocation_id`,
          );
          assert.deepEqual(rows, [
            { robot: true, owner: true, channel: 'SYSTEM', approver: null },
          ]);

          // A cent above, and it stays in the books.
          const above = await journal('100.01');
          const waits = await done('back', above);
          assert.equal(
            waits.seen?.why,
            'CAD 100.01 is above 100.00, the most for one.',
          );
          assert.equal((await booked(above)).length, 2);

          // The same Post posts a journal. Who took over the pages presses that under this
          // yes, and the day refuses it: it is another act than the signed one.
          const { prepared } = y.host;
          const ready = await journal('5', { ready: true });
          Object.assign(y.host, {
            prepared: {
              read: async (view: never) => ({
                kind: 'review',
                parts: [],
                stated: [],
                dropped: [],
                answers: {},
                agreed: null,
                revision: 2,
                locks: null,
                run: async () => {
                  const operationId =
                    'northstar.app:operation.bookkeeping_draft_post';
                  const input = { recordId: ready, expectedRevision: 2 };
                  const { operationGateway, operationMediation } = desk.runtime;
                  await operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId,
                      input,
                      idempotencyKey: at,
                      confirmationGrant:
                        operationMediation.issueConfirmationGrant(
                          view,
                          operationId,
                          input,
                        ),
                    },
                    operationMediation.issueInvocation(view, 'UI', COMPANY),
                  );
                  return { kind: 'done', says: [] };
                },
              }),
            },
          });
          const at = await y.nudge('back', ready);
          await y.pass();
          assert.deepEqual(y.faults, []);
          const other = await y.ask(at);
          assert.equal(other?.state, 'waits', J(other));
          assert.equal(
            other.why,
            'It would also do something that was not signed.',
          );
          assert.deepEqual(await booked(ready), []);
          Object.assign(y.host, { prepared });

          // Posted once, turned back once: asked again, it waits and nothing is booked twice.
          const twice = await done('back', small);
          assert.match(String(twice.seen?.why), /^The act itself refused/u);
          assert.equal((await booked(small)).length, 4);
        } finally {
          await y.close();
        }
      },
      { ...LINEAGE_INSTALL_VOLUME },
    );
  },
);
