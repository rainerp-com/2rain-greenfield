// postgres-suite: postgres-202 (estimate 102 s)
/**
 * BOOKS-PROOF-1: the lists of the trail are placed and taken off in Customize
 * and the proof is kept all the same; what posts is turned back from its row on
 * a day; and erasing a chat empties what its answers read, not the proof of an
 * act.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { TRAIL_ACTS_SOURCE } from '../../packages/canonical-model/src/ai-trail-source.js';
import { pinnedCatalog } from '../../packages/operations-agent/src/catalog.js';
import { backWords } from '../../packages/postgres-provider/src/agent-trail-words.js';
import { KETTLE, KETTLES, kettle } from '../helpers/books-ask-design.js';
import { fill, person } from '../helpers/books-ask-world.js';
import {
  DID,
  does,
  opened,
  placed,
  TRAIL_LISTS,
  trailReaders,
  withKettles,
} from '../helpers/books-proof-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const NS = 'northstar.app';

test(
  'BOOKS-PROOF-1: taken back in the books, emptied with its chat, placed and taken off',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'books-proof-back',
      'bill',
      async (w) => {
        const { company } = await fill(w);
        const customize = await placed(w, 'books-proof-back');
        const app = await opened(w, 'books-proof-back');
        const { runtime } = app;
        const { list, ofRecord, as } = trailReaders(runtime);
        const contents = async (proofId?: string) =>
          (
            await w.pool.query<{ body: unknown; proof_id: string }>(
              'SELECT proof_id,body FROM platform.agent_trail_contents WHERE $1::uuid IS NULL OR proof_id=$1 ORDER BY recorded_at',
              [proofId ?? null],
            )
          ).rows;
        const runs = <T>(
          work: (
            chats: ReturnType<
              NonNullable<typeof runtime.agentRuns>['ofPerson']
            >,
          ) => Promise<T>,
        ) =>
          as('manager', (view) =>
            work(runtime.agentRuns!.ofPerson(view as never, company)),
          );

        await t.test('nothing appears by itself; placed, it does', async () => {
          await assert.rejects(list(DID, company), /no list/u);
          const authored = w.authored as never;
          await person({ app: runtime } as never, company).query(KETTLES);
          await customize.live(TRAIL_LISTS.acts(authored));
          assert.equal((await list(DID, company)).length, 1);
        });

        await t.test('erasing a chat empties its answers alone', async () => {
          const chats: string[] = [];
          for (const acts of [false, true]) {
            const runId = randomUUID();
            chats.push(runId);
            await runs((mine) =>
              mine.begin(
                { runId, limit: null, mayWrite: true, title: 'A chat' },
                [{ what: 'text', body: 'How are the kettles?' }],
              ),
            );
            const { session, query } = person(
              { app: runtime } as never,
              company,
              { runId, approve: () => Promise.resolve(true) },
            );
            session.noteRequest('How are the kettles?');
            const all = await query(KETTLES);
            assert.equal(all.noProof, undefined);
            const one = all.records.find((found: object) =>
              JSON.stringify(found).includes('Kettle 2'),
            );
            if (acts)
              await does(session, [
                {
                  operationId: `${NS}:operation.custom_kettle_update`,
                  target: one.recordId,
                  patch: { [kettle('price')]: '99' },
                },
              ]);
          }
          // Its worker, which takes no chat here (`opened`), would have ended both.
          await w.pool.query(
            "UPDATE platform.agent_runs SET status='stopped' WHERE run_id=ANY($1)",
            [chats],
          );
          await runs(async (mine) => {
            for (const runId of chats) await mine.erase(runId);
          });
          const { rows } = await w.pool.query<{
            run_id: string;
            kind: string;
            left: boolean;
          }>(
            `SELECT t.run_id,t.kind,bool_and(x.body IS NOT NULL) AS left FROM platform.agent_trail t
               JOIN platform.agent_trail_contents x USING (tenant_id,environment_id,proof_id)
              WHERE t.run_id=ANY($1) GROUP BY 1,2`,
            [chats],
          );
          const left = (at: number, kind: string) =>
            rows.find((one) => one.run_id === chats[at] && one.kind === kind)
              ?.left;
          assert.equal(left(0, 'answer'), false, 'the answer was not emptied');
          assert.equal(left(1, 'act'), true, 'the proof of an act was emptied');
          assert.equal(left(1, 'answer'), true);
        });

        await t.test('each step says what takes it back', async () => {
          const said = await as('manager', (view) =>
            Promise.resolve(
              Object.fromEntries(
                pinnedCatalog(view).operations.map(({ operationId }) => [
                  operationId.split(':operation.')[1]!,
                  backWords(view, { operationId, many: false } as never),
                ]),
              ),
            ),
          );
          assert.equal(
            said.bookkeeping_draft_post,
            'Turned back in the books, on a day you name',
          );
          assert.equal(
            said.custom_kettle_update,
            'The old values are written again',
          );
          assert.match(
            said.custom_fee_note_action_issue!,
            /^On the page of the record, by “/u,
          );
          // A payment put on a bill, and the step that takes it off.
          assert.match(
            said.custom_receipt_application_create!,
            /^On the page of the record, by “/u,
          );
          assert.equal(said.custom_kettle_archive, 'By “Restore: Kettle”');
          assert.match(said.stock_count_post!, /^No one press/u);
        });

        await t.test('taken off, the proof is kept all the same', async () => {
          const before = (await contents()).length;
          assert.equal((await customize.rollback()).status, 'rolledBack');
          await assert.rejects(list(DID, company), /no list/u);
          assert.equal(
            await ofRecord(
              TRAIL_ACTS_SOURCE,
              company,
              KETTLE,
              randomUUID(),
            ).catch(() => null),
            null,
          );
          const { query } = person({ app: runtime } as never, company);
          await query(KETTLES);
          assert.equal((await contents()).length, before + 1);
        });
        await app.close();
        await customize.close();
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      withKettles,
    );
  },
);
