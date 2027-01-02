// postgres-suite: postgres-467 (estimate 107 s)
/**
 * MAKE-STOCK-1: what is refused, in words and with nothing changed; the same
 * press twice; two people at once; a serial number.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { finishWorld, FINISHED, IDS } from '../helpers/finish-world.js';
import { JOB, ns } from '../helpers/part-for-record-designs.js';
import { saidOf } from '../helpers/page-says.js';
import { COMPANY } from '../agent/agent-world.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';

const EVEN = [{ difference: '0', first: null }];

test(
  'MAKE-STOCK-1: refused in words, pressed twice, by two people',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'stock-finish-refused',
      async ({ connection, pool }) => {
        const w = await finishWorld('stock-finish-refused', connection, pool);
        try {
          const set = await w.item('SET');
          const frame = await w.item('FRAME');
          const other = await w.item('OTHER');
          await w.shelf([[set, '20', '10']]);
          const refused = async (id: Promise<string>, words: RegExp) => {
            const document = await id;
            const before = await w.ledger();
            await assert.rejects(w.putIn(document), words);
            assert.deepEqual(await w.ledger(), before);
            assert.equal(
              (await w.world.read(FINISHED, document)).revision,
              2,
              'the refused document moved',
            );
          };
          const confirmed = async (operationId: string, id: string) =>
            w.runtime.entry.run(w.manager, (view) =>
              w.runtime.operationGateway.prepareIssueConfirmation(
                view,
                operationId,
                id,
                COMPANY,
              ),
            );
          type Confirmed = Awaited<ReturnType<typeof confirmed>>;
          const press = (operationId: string, yes: Confirmed, key: string) =>
            w.runtime.entry.run(w.manager, (view) =>
              w.runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: yes.review.input,
                  confirmationGrant: yes.grant,
                  idempotencyKey: key,
                },
                w.runtime.operationMediation.issueInvocation(view, 'UI'),
              ),
            );

          await t.test(
            'WORDS-PLAIN: the button that makes a finish names the boxes that are empty',
            async () => {
              const make = (record: string) =>
                w.press(
                  `${ns}operation.${JOB}_${FINISHED.slice('custom_'.length)}_generate`,
                  {
                    recordId: record,
                    expectedRevision: 1,
                  },
                );
              const job = async (
                values: Record<string, string>,
                links: Record<string, string>,
              ) =>
                (
                  await w.world.create(
                    JOB,
                    { name: 'Job 0', ...values },
                    { customer: w.customer, location: w.main, ...links },
                  )
                ).recordId;
              const two = await saidOf(make(await job({}, {})));
              const one = await saidOf(make(await job({}, { makes: frame })));
              t.diagnostic(two);
              t.diagnostic(one);
              assert.match(
                two,
                /: “[^”]+” and “[^”]+” are empty on this record, and the line that it makes is filled from them\. Nothing was made\. Fill them in first, then press again\.$/u,
              );
              assert.match(
                one,
                /: “[^”]+” is empty on this record, and the line that it makes is filled from it\. Nothing was made\. Fill it in first, then press again\.$/u,
              );
            },
          );

          await t.test('no cost, another item, before the parts', async () => {
            const job = await w.making('Job 1', frame, '2', [[set, '2']]);
            await refused(
              w.finished(job.recordId, frame, '1'),
              /No cost stands on this record/u,
            );
            await w.take(job.recordId);
            await refused(
              w.finished(job.recordId, other, '1'),
              /makes another item/u,
            );
            await refused(
              w.finished(job.recordId, frame, '1', {
                at: w.instant(172_800_000),
              }),
              /A cost of this record is dated \d{4}-\d\d-\d\d\. Date the finish/u,
            );
          });

          await t.test('the same press twice is one finish', async () => {
            const job = await w.making('Job 2', frame, '1', [[set, '3']]);
            await w.take(job.recordId);
            const id = await w.finished(job.recordId, frame, '1');
            const yes = await confirmed(IDS.finish, id);
            const key = '11111111-1111-4111-8111-111111111111';
            const [first, second] = await Promise.all([
              press(IDS.finish, yes, key),
              press(IDS.finish, yes, key),
            ]);
            assert.equal(first.outcome, 'succeeded');
            assert.deepEqual(second.trust, first.trust);
            assert.deepEqual(
              (await press(IDS.finish, yes, key)).trust,
              first.trust,
            );
            assert.deepEqual(await w.held(frame), ['1', '30.00']);
            assert.deepEqual(await w.reconciled(), EVEN);
            // Undone, twice the same: the job holds its 30.00 once.
            const undo = await w.undone(id, '1');
            const back = await confirmed(IDS.undoFinish, undo);
            const other = '22222222-2222-4222-8222-222222222222';
            await Promise.all([
              press(IDS.undoFinish, back, other),
              press(IDS.undoFinish, back, other),
            ]);
            assert.deepEqual(await w.held(frame), ['0', '0.00']);
            assert.deepEqual(await w.reconciled(), EVEN);
            // And finished again, at the same cost.
            await w.putIn(await w.finished(job.recordId, frame, '1'));
            assert.deepEqual(await w.held(frame), ['1', '30.00']);
          });

          await t.test('two people finish the last one at once', async () => {
            const job = await w.making('Job 3', other, '1', [[set, '2']]);
            await w.take(job.recordId);
            const yes = [];
            for (let n = 0; n < 2; n += 1)
              yes.push(
                await confirmed(
                  IDS.finish,
                  await w.finished(job.recordId, other, '1'),
                ),
              );
            const done = await Promise.allSettled(
              yes.map((one, n) =>
                press(
                  IDS.finish,
                  one,
                  `33333333-3333-4333-8333-33333333333${String(n)}`,
                ),
              ),
            );
            assert.deepEqual(done.map((d) => d.status).sort(), [
              'fulfilled',
              'rejected',
            ]);
            assert.match(
              String(
                (
                  done.find((d) => d.status === 'rejected') as
                    PromiseRejectedResult | undefined
                )?.reason,
              ),
              /All 1 of this record are already finished|changed/u,
            );
            assert.deepEqual(await w.held(other), ['1', '20.00']);
            assert.deepEqual(await w.reconciled(), EVEN);
          });

          await t.test(
            'a cost that moved since the look is refused',
            async () => {
              const job = await w.making('Job 4', other, '1', [[set, '1']]);
              await w.take(job.recordId);
              const id = await w.finished(job.recordId, other, '1');
              const yes = await confirmed(IDS.finish, id);
              const bill = await w.outsideBill(job.recordId, '5');
              const before = await w.ledger();
              await assert.rejects(press(IDS.finish, yes, bill), /changed/u);
              assert.deepEqual(await w.ledger(), before);
            },
          );

          await t.test(
            'the database itself compares what the person read',
            async () => {
              const job = await w.making('Job 7', other, '1', [[set, '1']]);
              await w.take(job.recordId);
              const id = await w.finished(job.recordId, other, '1');
              const yes = await confirmed(IDS.finish, id);
              const before = await w.ledger();
              // Another figure than the one read reaches the last step.
              await pool.query(`
                CREATE FUNCTION public.other_figure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                  NEW.reviewed:=jsonb_set(NEW.reviewed,'{gathered}',to_jsonb(repeat('0',64))); RETURN NEW; END $$;
                CREATE TRIGGER other_figure BEFORE INSERT ON platform.inventory_document_grants
                  FOR EACH ROW WHEN (NEW.reviewed ? 'gathered') EXECUTE FUNCTION public.other_figure();`);
              try {
                await assert.rejects(
                  press(
                    IDS.finish,
                    yes,
                    '44444444-4444-4444-8444-444444444444',
                  ),
                  /changed since you looked/u,
                );
              } finally {
                await pool.query('DROP FUNCTION public.other_figure() CASCADE');
              }
              assert.deepEqual(await w.ledger(), before);
            },
          );

          await t.test(
            'an undo is whole, and not after the goods left',
            async () => {
              const job = await w.making('Job 5', other, '2', [[set, '2']]);
              await w.take(job.recordId);
              const id = await w.finished(job.recordId, other, '2');
              await w.putIn(id);
              const books = await w.ledger();
              await assert.rejects(
                w.undone(id, '1').then(w.takeOut),
                /Take all 2 of this finish out again/u,
              );
              const larger = await w.making('Job 6', frame, '1', [
                [other, '1'],
              ]);
              const slip = await w.take(larger.recordId);
              await assert.rejects(
                w.undone(id, '2').then(w.takeOut),
                /Stock of this item left after these goods were finished/u,
              );
              await w.putBack(slip);
              await w.takeOut(await w.undone(id, '2'));
              assert.equal(
                Number((await w.ledger())[1200]),
                Number(books[1200]) - 20,
              );
              assert.deepEqual(await w.reconciled(), EVEN);
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
