// postgres-suite: postgres-956 (estimate 200 s)
/**
 * STANDING-YES-1, slice 1, on PostgreSQL. A workflow of a company prepares, on
 * types that no code names, an act that posts to the books, one that an engine
 * does behind its button, and one that sends. A person reads the act's own review
 * and does it by their own press: once, exactly as it was read, or not at all.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { StepAnswer } from '../../packages/postgres-provider/src/step-engines.js';
import { COMPANY } from '../agent/agent-world.js';
import { engineGateway } from '../helpers/engine-press.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  EMAIL,
  ISSUE,
  J,
  MARK,
  nudgeDesign,
  nudges,
  sayYesOn,
  STATED_ADDRESS,
} from '../helpers/workflow-prepared-world.js';
import { field } from '../helpers/workflow-flow-world.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import {
  line,
  note,
  NOTE_ACCOUNT,
  NOTE_LINES_PARENT,
} from '../helpers/open-item-fixture.js';

test(
  'an act that posts, and one of an engine, are prepared by code and done by a person, once',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-prepared-acts',
      async ({ connection, pool }) => {
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const desk = await flowDesk(
          connection,
          pool,
          'prepared',
          ['nudge', 'fee_note'],
          [],
          nudgeDesign as never,
          undefined,
          { documentDemoScanner: true },
        );
        try {
          await desk.automate(nudges);
          const placed = sayYesOn('fee_note');
          for (const change of placed.changes) await desk.publish(change);
          const buttons = engineGateway(desk.runtime);
          const { world } = desk;
          const account = randomUUID();
          await world.invoke('custom_account_create', {
            recordId: account,
            relations: {},
            values: {
              [field('account_name')]: 'Ona',
              [field('account_email')]: 'ona@harbour.test',
            },
          });
          const draft = async (amount: string) => {
            const recordId = randomUUID();
            await world.invoke('custom_fee_note_create', {
              recordId,
              legalEntityId: COMPANY,
              values: { [note('name')]: 'Visit', [note('currency')]: 'CAD' },
              relations: { [NOTE_ACCOUNT]: account },
            });
            await world.invoke('custom_fee_note_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [line('line_number')]: '1',
                [line('item')]: 'Service',
                [line('amount')]: amount,
              },
              relations: { [NOTE_LINES_PARENT]: recordId },
            });
            return recordId;
          };
          const as = <T>(
            act: (view: Parameters<typeof buttons.read>[0]) => Promise<T>,
          ) => desk.as('manager', (_, view) => act(view));
          /** The workflow is told what to prepare on which note. */
          const prepared = async (what: string, recordId: string) => {
            await world.create('custom_nudge', { name: `${what} ${recordId}` });
            await desk.work();
            const open = (
              await desk.as('manager', (answers, view) =>
                answers.open(view, { record: recordId }),
              )
            ).rows;
            return open.at(-1)!;
          };
          const press = (recordId: string, rowId: string) => ({
            surfaceId: placed.page,
            actionId: placed.actionId,
            company: COMPANY,
            recordId,
            rowId,
          });
          const review = (answer: StepAnswer | null) => {
            assert.equal(answer?.kind, 'review', J(answer));
            return answer as Extract<StepAnswer, { kind: 'review' }>;
          };
          const noteNow = async (id: string) =>
            (await world.read('custom_fee_note', id)).values;
          const issuedTimes = async (id: string) =>
            (
              await pool.query(
                'SELECT 1 FROM platform.trust_business_change_documents WHERE record_id=$1 AND action_id=$2',
                [id, ISSUE],
              )
            ).rows.length;

          await t.test('issue: its own figures, then once', async () => {
            const id = await draft('85');
            const asked = await prepared('issue', id);
            assert.equal(asked.act, ISSUE, J(asked));
            const at = press(id, asked.proposalId);
            const seen = review(
              await as((view) => buttons.read(view, at, null)),
            );
            assert.match(J(seen.parts), /85\.00/u);
            assert.equal(await issuedTimes(id), 0, 'reading does nothing');
            const both = await Promise.all(
              [0, 1].map(() => as((view) => buttons.agree(view, at, {}, seen))),
            );
            assert.ok(
              both.some((one) => one?.kind === 'done'),
              J(both),
            );
            assert.equal(await issuedTimes(id), 1);
            assert.match(J(await noteNow(id)), /85\.00/u);
            // The same yes again does nothing a second time.
            await as((view) => buttons.agree(view, at, {}, seen));
            assert.equal(await issuedTimes(id), 1);
            await desk.work();
          });

          await t.test('the amount changed after it was read', async () => {
            const id = await draft('10');
            const asked = await prepared('issue', id);
            const at = press(id, asked.proposalId);
            const seen = review(
              await as((view) => buttons.read(view, at, null)),
            );
            await world.invoke('custom_fee_note_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [line('line_number')]: '2',
                [line('item')]: 'More',
                [line('amount')]: '990',
              },
              relations: { [NOTE_LINES_PARENT]: id },
            });
            const said = await as((view) => buttons.agree(view, at, {}, seen));
            assert.equal(said?.kind, 'refused', J(said));
            assert.equal(await issuedTimes(id), 0);
            const again = review(
              await as((view) => buttons.read(view, at, null)),
            );
            assert.match(J(again.parts), /1000\.00|1,000\.00/u);
          });

          await t.test('an engine’s act: its reading, and once', async () => {
            const id = await draft('20');
            const issue = press(id, (await prepared('issue', id)).proposalId);
            const first = review(
              await as((view) => buttons.read(view, issue, null)),
            );
            await as((view) => buttons.agree(view, issue, {}, first));
            const asked = await prepared('mark', id);
            assert.equal(asked.act, MARK, J(asked));
            const at = press(id, asked.proposalId);
            // What the program stated stands there to be changed, and the box
            // it left empty as well.
            const form = await as((view) => buttons.read(view, at, null));
            assert.ok(form?.kind === 'ask', J(form));
            const start = Object.fromEntries(
              form.asks.flatMap((ask) =>
                ask.type === 'lines' ? [] : [[ask.id, ask.value]],
              ),
            );
            assert.equal(start.way, 'email');
            assert.equal(start.sentTo, 'ona@harbour.test');
            assert.match(start.sentOn!, /^\d{4}-\d{2}-\d{2}$/u);
            const typed = { ...start, sentTo: 'the front desk' };
            const seen = review(
              await as((view) => buttons.read(view, at, typed)),
            );
            assert.match(J(seen.parts), /the front desk/u);
            const done = await as((view) =>
              buttons.agree(view, at, typed, seen),
            );
            assert.equal(done?.kind, 'done', J(done));
            const sends = async () =>
              (
                await pool.query(
                  'SELECT 1 FROM platform.open_item_sends WHERE record_id=$1',
                  [id],
                )
              ).rows.length;
            assert.equal(await sends(), 1);
            await as((view) => buttons.agree(view, at, typed, seen));
            assert.equal(await sends(), 1);
            const { rows } = await pool.query<{ status: string }>(
              'SELECT status FROM platform.workflow_proposals WHERE proposal_id=$1',
              [asked.proposalId],
            );
            assert.equal(rows[0]!.status, 'done');

            // And back again. The reason is a person's: code cannot give one.
            const undo = press(id, (await prepared('unmark', id)).proposalId);
            const why = await as((view) => buttons.read(view, undo, null));
            assert.ok(why?.kind === 'ask', J(why));
            const reason = why.asks.find(({ id }) => id === 'reason')!;
            assert.equal('value' in reason && reason.value ? 1 : 0, 0);
            const said = { reason: 'It came back.' };
            const read = review(
              await as((view) => buttons.read(view, undo, said)),
            );
            const back = await as((view) =>
              buttons.agree(view, undo, said, read),
            );
            assert.equal(back?.kind, 'done', J(back));
            await as((view) => buttons.agree(view, undo, said, read));
            const { rows: withdrawn } = await pool.query<{ reason: string }>(
              'SELECT * FROM platform.open_item_send_withdrawals WHERE record_id=$1',
              [id],
            );
            assert.equal(withdrawn.length, 1);
          });

          await t.test('what sends: read whole, queued once', async () => {
            const id = await draft('40');
            const issue = press(id, (await prepared('issue', id)).proposalId);
            const first = review(
              await as((view) => buttons.read(view, issue, null)),
            );
            await as((view) => buttons.agree(view, issue, {}, first));
            const asked = await prepared('mail', id);
            assert.equal(asked.act, EMAIL, J(asked));
            const at = press(id, asked.proposalId);
            const form = await as((view) => buttons.read(view, at, null));
            assert.ok(form?.kind === 'ask', J(form));
            const typed = Object.fromEntries(
              form.asks.flatMap((ask) =>
                ask.type === 'lines' ? [] : [[ask.id, ask.value]],
              ),
            );
            assert.equal(typed.address, 'ona@harbour.test');
            const seen = review(
              await as((view) => buttons.read(view, at, typed)),
            );
            const waiting = async () =>
              (
                await pool.query(
                  'SELECT 1 FROM platform.document_emails WHERE record_id=$1',
                  [id],
                )
              ).rows.length;
            assert.equal(await waiting(), 0);
            const done = await as((view) =>
              buttons.agree(view, at, typed, seen),
            );
            assert.equal(done?.kind, 'done', J(done));
            await as((view) => buttons.agree(view, at, typed, seen));
            assert.equal(await waiting(), 1);
          });

          await t.test(
            'what the program stated is told as stated, until somebody changes it',
            async () => {
              const id = await draft('45');
              const issue = press(id, (await prepared('issue', id)).proposalId);
              const first = review(
                await as((view) => buttons.read(view, issue, null)),
              );
              await as((view) => buttons.agree(view, issue, {}, first));
              const at = press(id, (await prepared('mailto', id)).proposalId);
              const form = await as((view) => buttons.read(view, at, null));
              assert.ok(form?.kind === 'ask', J(form));
              const told =
                /Stated by the workflow: [^"]+","value":"someone@else\.test"/u;
              assert.match(J(form.parts), told);
              const left = Object.fromEntries(
                form.asks.flatMap((ask) =>
                  ask.type === 'lines' ? [] : [[ask.id, ask.value]],
                ),
              );
              assert.equal(left.address, STATED_ADDRESS);
              const seen = J(
                review(await as((view) => buttons.read(view, at, left))).parts,
              );
              assert.match(seen, told);
              assert.match(
                seen,
                /Stated by the program, not the address of Ona/u,
              );
              assert.doesNotMatch(seen, /Typed by you/u);
              const own = J(
                review(
                  await as((view) =>
                    buttons.read(view, at, {
                      ...left,
                      address: 'desk@harbour.test',
                    }),
                  ),
                ).parts,
              );
              assert.doesNotMatch(own, /Stated by/u);
              assert.match(own, /Typed by you/u);
            },
          );

          await t.test('a refusal inside leaves nothing', async () => {
            const id = await draft('30');
            // It is not issued, so there is nothing to mark as sent.
            const asked = await prepared('mark', id);
            const said = await as((view) =>
              buttons.read(view, press(id, asked.proposalId), null),
            );
            assert.equal(said?.kind, 'refused', J(said));
            const { rows } = await pool.query<{ status: string }>(
              'SELECT status FROM platform.workflow_proposals WHERE proposal_id=$1',
              [asked.proposalId],
            );
            assert.equal(rows[0]!.status, 'open');
          });
          await t.test(
            'closed in a signed-in store by a word of its own',
            async () => {
              const id = await draft('60');
              const asked = await prepared('issue', id);
              // Say that answering what a workflow proposes were open there: every
              // question of that kind is taken out, and this word stands alone.
              await pool.query(`DO $$ DECLARE f oid; BEGIN
                FOR f IN SELECT p.oid FROM pg_proc p WHERE p.proname LIKE 'workflow\\_%' AND p.prosrc LIKE '%mode=''pilot''%' LOOP
                  EXECUTE replace(pg_get_functiondef(f),'mode=''pilot''','mode=''nowhere''');
                END LOOP;
                SET LOCAL session_replication_role='replica';
                DELETE FROM north_star_internal.staff_store_mode;
                INSERT INTO north_star_internal.staff_store_mode(mode) VALUES ('pilot'); END $$`);
              const at = press(id, asked.proposalId);
              const seen = review(
                await as((view) => buttons.read(view, at, null)),
              );
              const said = await as((view) =>
                buttons.agree(view, at, {}, seen),
              );
              assert.ok(said?.kind === 'refused', J(said));
              assert.equal(said.reason, 'closed');
              assert.equal(await issuedTimes(id), 0);
              // Nor is another one put on the list.
              const late = await draft('61');
              await world.create('custom_nudge', { name: `issue ${late}` });
              await desk.work();
              const { rows: listed } = await pool.query(
                'SELECT 1 FROM platform.workflow_proposals WHERE record_id=$1',
                [late],
              );
              assert.equal(listed.length, 0);
              const more = async (act: string) =>
                (
                  await pool.query<{ more: boolean }>(
                    `SELECT north_star_internal.workflow_prepares_more($1::uuid,$2::uuid,$3) AS more
                       FROM set_config('north_star.tenant_id',$1::text,true) t, set_config('north_star.environment_id',$2::text,true) e`,
                    [desk.tenantId, desk.environmentId, act],
                  )
                ).rows[0]!.more;
              for (const [act, is] of [
                [ISSUE, true],
                [MARK, true],
                ['northstar.app:operation.nowhere', true],
                ['northstar.app:operation.custom_fee_note_update', false],
                ['northstar.app:operation.custom_fee_note_archive', false],
              ] as const)
                assert.equal(await more(act), is, act);
            },
          );
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
