// postgres-suite: postgres-753 (estimate 100 s)
/**
 * PAY-FILE-1, point 2, through the pages: who pays is told who changed the
 * account of a supplier and when, also where they may not read it; an Issue and
 * an action of a made-up type are stopped by the same fact.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import {
  BULK_SAYS,
  BulkJobs,
} from '../../packages/postgres-provider/src/bulk-jobs.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { PARTY, PARTY_ACCOUNT } from '../helpers/bank-file-designs.js';
import { field, relation } from '../helpers/bill-control-designs.js';
import { formWith, withBillControl } from '../helpers/bill-control-world.js';
import { NS, today } from '../helpers/monthly-books-world.js';
import {
  MEADOW,
  payControl,
  REED,
  REED_FEE,
  reedFee,
  WARNING,
} from '../helpers/pay-file-designs.js';

const OLD = '00-1111111-11';
const NEW = '00-2222222-22';

test(
  'PAY-FILE-1: who pays is told who changed the account of a supplier, and never the account',
  { timeout: 900_000 },
  async (t) => {
    await withBillControl(
      'field-changed',
      async (w) => {
        const revisions = new Map<string, number>();
        const change = async (recordId: string, patch: object) => {
          const expectedRevision = revisions.get(recordId) ?? 1;
          const done = await w.world.invoke('party_update', {
            recordId,
            expectedRevision,
            patch,
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          revisions.set(recordId, expectedRevision + 1);
        };
        const issued = async (who: string, name: string, amount: string) => {
          const id = await w.draft({
            name,
            supplier: who,
            lines: [{ amount }],
          });
          await w.confirm(id, await w.pressIssue(id));
          return id;
        };
        /** As if every change of this record had been made so many days ago. */
        const longAgo = (recordId: string, days: number) =>
          // A document is never changed; this is a test's own way back in time.
          w.asOwner(
            `DO $$ BEGIN PERFORM set_config('session_replication_role','replica',true);
               UPDATE platform.trust_business_change_documents
                  SET recorded_at = recorded_at - make_interval(days => ${String(days)}) WHERE record_id = '${recordId}'; END $$`,
          );
        const bills = w.listUrl('custom_office_bill');
        const bank = w.accounts.get(`${COMPANY} 1010`)!;
        const review = async (
          visit: (
            at: string,
            form?: Record<string, string>,
          ) => Promise<{
            readonly html: string;
            readonly text?: string;
          }>,
          ids: readonly string[],
        ) => {
          const open = await visit(bills);
          const ticks = Object.fromEntries(
            ids.map((id) => [
              `tick_${id}`,
              new RegExp(
                `name="tick_${id}" type="checkbox" value="([^"]+)"`,
                'u',
              ).exec(open.html)?.[1] ?? '1',
            ]),
          );
          const page = await visit(bills, {
            ...ticks,
            tickButton: 'Pay the ticked bills',
            ask_date: today(),
            ask_account: bank,
            tickStep: 'review',
          });
          return page.html
            .replaceAll(/<[^>]+>/gu, ' ')
            .replaceAll('&#39;', "'");
        };
        const asManager = (at: string, form?: Record<string, string>) =>
          w.visit(at, form);
        const asPayer = (at: string, form?: Record<string, string>) =>
          w.visitAs(w.people.also!, at, form);

        const calm = await w.supplier('Calm supplier');
        const moved = await w.supplier('Moved supplier');
        for (const one of [calm, moved])
          await change(one, { [PARTY_ACCOUNT]: OLD });
        // The demo's people have no sign-in, so no name; the manager gets one.
        await w.asOwner(
          `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             SELECT DISTINCT tenant_id, environment_id, execution_principal_id, sha256('pay-file'::bytea), 'Mona Manager', 'attended', 'active'
               FROM platform.trust_business_change_documents WHERE record_id = $1`,
          [moved],
        );
        await longAgo(calm, 20);
        await longAgo(moved, 20);

        await t.test(
          'nothing is said while no account was changed in these days',
          async () => {
            const page = await review(asManager, [
              await issued(calm, 'One', '10'),
              await issued(moved, 'Two', '20'),
            ]);
            assert.match(page, /20\.00/u);
            assert.doesNotMatch(page, /was changed/u);
          },
        );

        await t.test(
          'the changed one is named with who and when, to who may not read it as well, and the number to neither',
          async () => {
            await change(moved, { [PARTY_ACCOUNT]: NEW });
            const ids = [
              await issued(calm, 'Three', '10'),
              await issued(moved, 'Four', '20'),
            ];
            for (const [visit, name] of [
              [asManager, 'Supplier Moved supplier (MOVED-SUPPLIER)'],
              // This role is not shown what a supplier is called either.
              [asPayer, 'the Supplier of this record'],
            ] as const) {
              const page = await review(visit, ids);
              const said = [
                ...page.matchAll(
                  /“Bank account” of ([^.]+?) was changed on (\S+) \S+(?: UTC)? by ([^.]+)\. You can still confirm\./gu,
                ),
              ];
              assert.deepEqual(
                said.map(([, who]) => who),
                [name],
                `PAY-FILE-1 changed: ${page}`,
              );
              assert.equal(said[0]![3], 'Mona Manager');
              assert.ok(
                !page.includes(OLD) && !page.includes(NEW),
                'PAY-FILE-1 changed: the account itself is told',
              );
            }
          },
        );

        await t.test(
          'an Issue that is refused by it says so before the yes, and again when it was changed after the review',
          async () => {
            const bill = await w.draft({
              name: 'Held',
              supplier: calm,
              lines: [{ amount: '5' }],
            });
            const read = await w.pressIssue(bill);
            assert.match(read.html, /confirmationGrant/u);
            await change(calm, { [WARNING]: 'Do not pay' });
            const late = await w.confirm(bill, read);
            assert.match(
              late.text,
              /“Warning” of the Supplier of this record was changed on/u,
              'PAY-FILE-1 changed: issued although it was changed since',
            );
            assert.equal(await w.stateOf(bill), 'none draft');
            const again = await w.pressIssue(bill);
            assert.match(
              again.text,
              /“Warning” of Supplier Calm supplier \(CALM-SUPPLIER\) was changed on/u,
            );
            assert.doesNotMatch(again.text, /Do not pay/u);
            assert.doesNotMatch(again.html, /confirmationGrant/u);
            await longAgo(calm, 4);
            await w.confirm(bill, await w.pressIssue(bill));
            assert.notEqual(await w.stateOf(bill), 'none draft');
          },
        );

        await t.test(
          'a made-up type: made with the value is no change; a first value and another one are',
          async () => {
            const make = async (name: string, meadow: string | null) => {
              const recordId = randomUUID();
              const done = await w.world.invoke('custom_reed_dues_create', {
                recordId,
                legalEntityId: COMPANY,
                relations: {},
                values: {
                  [field('custom_reed_dues_name')]: name,
                  [field('custom_reed_dues_currency')]: 'CAD',
                  [MEADOW]: meadow,
                },
              } as never);
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              return recordId;
            };
            const cut = (recordId: string, expectedRevision: number) =>
              w.world
                .invoke('custom_reed_dues_action_cut_it', {
                  recordId,
                  expectedRevision,
                } as never)
                .then(
                  ({ outcome }) => outcome as string,
                  (error: unknown) => String((error as Error).message),
                );
            assert.equal(
              await cut(await make('Made so', 'East'), 1),
              'succeeded',
            );
            const later = await make('Filled later', null);
            const done = await w.world.invoke('custom_reed_dues_update', {
              recordId: later,
              expectedRevision: 1,
              patch: { [MEADOW]: 'West' },
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.match(
              await cut(later, 2),
              /“Meadow” of the Reed dues of this record was changed on|“Meadow” of Reed dues Filled later was changed on/u,
            );
            await longAgo(later, 8);
            assert.equal(await cut(later, 2), 'succeeded');
            assert.ok(REED && PARTY && formWith);
          },
        );

        // AI-WARNS-1: nobody reads the review of a plan or of a job.
        const own = (local: string) => field(`${REED_FEE}_${local}`);
        const fee = async (customer: string, name: string) => {
          const recordId = randomUUID();
          for (const [local, input] of [
            [
              `${REED_FEE}_create`,
              {
                recordId,
                legalEntityId: COMPANY,
                values: {
                  [own('name')]: name,
                  [own('currency')]: 'CAD',
                  [own('document_date')]: today(),
                },
                relations: { [relation(`${REED_FEE}_customer`)]: customer },
              },
            ],
            [
              `${REED_FEE}_lines_create`,
              {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [own('lines_line_number')]: '1',
                  [own('lines_item')]: 'Reeds',
                  [own('lines_amount')]: '100',
                },
                relations: { [relation(`${REED_FEE}_lines_parent`)]: recordId },
              },
            ],
          ] as const) {
            const done = await w.world.invoke(local, input as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          }
          return recordId;
        };
        const payment = async (supplier: string, name: string) => {
          const recordId = randomUUID();
          const at = (local: string) => field(`custom_office_payment_${local}`);
          const done = await w.world.invoke('custom_office_payment_create', {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [at('name')]: name,
              [at('currency')]: 'CAD',
              [at('document_date')]: today(),
              [at('amount')]: '100',
            },
            relations: {
              [relation('custom_office_payment_supplier')]: supplier,
            },
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const ISSUE = `${NS}:operation.${REED_FEE}_action_issue`;
        const stage = async (id: string) =>
          (await w.documents(`${NS}:entity.${REED_FEE}`)).find(
            (one) => one.id === id,
          )?.state;
        const steady = await w.supplier('Steady reeds');
        const shifted = await w.supplier('Shifted reeds');
        const later = await w.supplier('Later reeds');
        for (const one of [steady, shifted, later])
          await change(one, { [PARTY_ACCOUNT]: OLD });
        for (const one of [steady, shifted, later]) await longAgo(one, 20);
        await change(shifted, { [PARTY_ACCOUNT]: NEW });
        const CHANGED =
          /“Bank account” of .* was changed on .* You can still confirm\./u;
        const { runtime } = w.app;
        const person = <T>(
          work: (
            view: Parameters<Parameters<typeof runtime.entry.run>[1]>[0],
          ) => Promise<T>,
        ) =>
          runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            work,
          );

        await t.test(
          'AI-WARNS-1: every posting of this design that can warn says so in the field of its review, not in its text alone',
          async () => {
            // One maker for each; a new posting that warns has none and is red.
            const makers: Record<string, () => Promise<string>> = {
              [ISSUE]: () => fee(shifted, 'Walked'),
              [`${NS}:operation.custom_office_payment_action_issue`]: () =>
                payment(shifted, 'Walked'),
            };
            await person(async (view) => {
              const warns = parsePinnedOperationCatalog(
                view.projections.operation.payload,
              ).flatMap((one) =>
                'issueConditions' in one &&
                one.issueConditions?.conditions.some(
                  ({ otherwise }) => otherwise === 'warn',
                )
                  ? [one.operationId]
                  : [],
              );
              assert.deepEqual(warns.sort(), Object.keys(makers).sort());
              for (const id of warns) {
                const { review } =
                  await runtime.operationGateway.prepareIssueConfirmation(
                    view,
                    id,
                    await makers[id]!(),
                    COMPANY,
                    undefined,
                    id === ISSUE ? undefined : bank,
                  );
                assert.match(review.summary, CHANGED);
                assert.equal(
                  review.warnings?.length,
                  1,
                  `AI-WARNS-1: ${id} warns in its text alone`,
                );
                assert.ok(review.summary.endsWith(review.warnings[0]!));
              }
            });
          },
        );

        await t.test(
          'AI-WARNS-1: the assistant issues what warns of nothing at once; with a warning its plan waits and shows the words',
          async () => {
            const session = new OperationsAgentSession({
              runtime,
              companyId: COMPANY,
              personHeaders: { cookie: 'northstar-demo-actor=manager' },
              immediateEdits: [],
              approve: () => Promise.resolve(false),
              // As the kept runs, in a company without a limit on its AI.
              keeper: {
                chat: 'none',
                hears: () => Promise.resolve(null),
                limits: () => Promise.resolve([]),
                may: () => Promise.resolve({ may: 'do' }),
                begin: ({ input }) =>
                  Promise.resolve({ key: randomUUID(), input, showed: [] }),
                ended: (_, result) => Promise.resolve(result),
              },
            });
            const plan = async (id: string) => {
              await session.call('erp_query', {
                queryId: `${NS}:query.${REED_FEE}_get`,
                arguments: { recordId: id },
              });
              const said = await session.call('erp_plan', {
                intents: [{ operationId: ISSUE, target: id }],
              });
              assert.ok(!said.isError, JSON.stringify(said));
              const { planId, waits } = said.content as unknown as {
                planId: string;
                waits: boolean;
              };
              return { waits, shown: session.keptPlan(planId)!.shown };
            };
            const calmly = await plan(await fee(steady, 'Alone, steady'));
            assert.equal(calmly.waits, false);
            assert.equal(calmly.shown.steps[0]!.warnings, undefined);
            const warned = await plan(await fee(shifted, 'Alone, shifted'));
            assert.equal(
              warned.waits,
              true,
              'AI-WARNS-1: a plan with a warning did not wait for a person',
            );
            assert.match(warned.shown.steps[0]!.warnings!.join(' '), CHANGED);
            assert.match(warned.shown.reasons!.join(' '), CHANGED);
          },
        );

        await t.test(
          'AI-WARNS-1: a job leaves out what warns, with the words, and goes on with the others',
          async () => {
            const jobs = runtime.bulkJobs!;
            const really = BulkJobs.prototype.advance.bind(jobs);
            // Only the test says when a piece is done, not the server's worker.
            jobs.advance = (view, companyId, jobId) =>
              jobs.look(view, companyId, jobId);
            const ids = {
              one: await fee(steady, 'Job one'),
              two: await fee(shifted, 'Job two'),
              three: await fee(later, 'Job three'),
              four: await fee(steady, 'Job four'),
            };
            const { job, amounts } = await person((view) =>
              jobs.prepare(view, COMPANY, {
                operationId: ISSUE,
                queryId: `${NS}:query.${REED_FEE}_list`,
                list: {
                  [`${NS}:parameter.${REED_FEE}_list_legal_entity_scope`]:
                    COMPANY,
                  list: { search: 'Job ' },
                },
                change: {},
              }),
            );
            const why = async (state: 'skipped' | 'failed') =>
              (
                await person((view) =>
                  jobs.records(view, COMPANY, job.jobId, [state], 0, 10),
                )
              ).map((one) => [one.recordId, one.why ?? ''] as const);
            assert.deepEqual(
              [job.total, job.skipped, amounts],
              [4, 1, { CAD: '300.00' }],
              'AI-WARNS-1: what warns is in the job',
            );
            const [[left, words] = ['', '']] = await why('skipped');
            assert.equal(left, ids.two);
            assert.ok(words.startsWith(BULK_SAYS.needsAPerson), words);
            assert.match(words, CHANGED);
            // One more was changed between the preview and its own turn.
            await change(later, { [PARTY_ACCOUNT]: NEW });
            await person((view) =>
              jobs.begin(view, COMPANY, job.jobId, randomUUID()),
            );
            const done = await person((view) =>
              really(view, COMPANY, job.jobId, 60_000),
            );
            assert.deepEqual(
              [done.state, done.done, done.skipped, done.failed],
              ['done', 2, 1, 1],
              'AI-WARNS-1: a warning of its turn was passed',
            );
            const [[late, told] = ['', '']] = await why('failed');
            assert.equal(late, ids.three);
            assert.match(told, CHANGED);
            assert.deepEqual(await Promise.all(Object.values(ids).map(stage)), [
              'open',
              'draft',
              'draft',
              'open',
            ]);
          },
        );
      },
      [...payControl(), ...reedFee()],
      { name: 'Pia Payer', role: 'Payer' },
    );
  },
);
