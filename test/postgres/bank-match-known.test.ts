// postgres-suite: postgres-348 (estimate 47 s)
/**
 * BANK-MATCH-1, slice 3: that a record is matched with the bank is known and happened. On types
 * a company made: takings with a posting rule of their own, and the trip they are of. The trip is
 * closed only when the bank showed the money of all its takings, and each change is one
 * occurrence a workflow can start on. Invented figures.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { bankedLinksOf } from '../../packages/canonical-model/src/bank-matched.js';
import { RECORD_FACT_ANSWERS } from '../../packages/postgres-provider/src/record-facts.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  ORDER_OF,
  orderWaitsForTheBank,
  ORDERS,
  ordersType,
  TAKINGS,
  TRIP_OF,
  TRIPS,
  takingsField,
  takingsRule,
  takingsType,
  waitsForTheBank,
} from '../helpers/bank-known-design.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import {
  booksAuthored,
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import {
  mooringInvoice,
  mooringPayment,
  PAID,
} from '../helpers/write-off-designs.js';
import { needsBeside } from '../helpers/needs-beside.js';

// OUTSIDE-1-A2: before each press the page says what it still needs.
needsBeside(['bankMatched']);

const before = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const DAY = before(20);

// A record that links the other way, to the takings it waits for.
const CHECKS = 'custom_deposit_checks';
const checkType = `${NS}:entity.${CHECKS}`;
const takingOf = `${NS}:relation.${CHECKS}_taking`;
const depositChecks: Json = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Deposit checks',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity: checkType,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Closed' }],
      transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }],
    },
    {
      kind: 'addLink',
      entity: checkType,
      label: 'Taking',
      target: `${NS}:entity.${TAKINGS}`,
    },
  ],
};

test(
  'an action waits until the bank showed what its record booked, and that it did is an event',
  { timeout: 400_000 },
  async (t) => {
    const invoices = mooringInvoice();
    const payments = mooringPayment([invoices]);
    const chain = [
      takingsType,
      takingsRule(booksAuthored([takingsType]) as Json),
      waitsForTheBank,
      invoices,
      payments,
      ordersType,
      orderWaitsForTheBank,
      depositChecks,
      {
        kind: 'guardMove',
        entity: checkType,
        action: 'Close',
        requires: { kind: 'bankMatched', link: takingOf },
      },
    ];
    const authored = booksAuthored(chain);
    await withMonthlyBooks(
      'bank-match-known',
      chain,
      async (w) => {
        const g = booksGaps(w);
        for (const [kind, code] of [
          ['cash', '1010'],
          ['revenue', '4000'],
        ] as const)
          await w.asOwner(
            `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
               VALUES (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),$1,$2,$3)`,
            [
              COMPANY,
              `northstar.ledger:role.${kind}`,
              w.accounts.get(`${COMPANY} ${code}`)!,
            ],
          );
        const recordId = randomUUID();
        const trip = randomUUID();
        const opened = await w.world.invoke(`${TRIPS}_create`, {
          recordId: trip,
          legalEntityId: COMPANY,
          relations: {},
          values: { [`${NS}:field.${TRIPS}_name`]: 'Morning' },
        } as never);
        assert.equal(opened.outcome, 'succeeded', JSON.stringify(opened));
        const made = await w.world.invoke(`${TAKINGS}_create`, {
          recordId,
          legalEntityId: COMPANY,
          relations: { [TRIP_OF]: trip },
          values: {
            [takingsField('name')]: 'Low tide',
            [takingsField('currency')]: 'CAD',
            [takingsField('taken_on')]: DAY,
            [takingsField('amount')]: '312.5',
          },
        } as never);
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        const move = async (type: string, id: string, action: string) => {
          const { revision } = await w.world.read(type, id);
          return w.world
            .invoke(`${type}_action_${action}`, {
              recordId: id,
              expectedRevision: revision,
              ...(type === PAID && { arguments: {} }),
            } as never)
            .then(
              (done) => done.outcome,
              (error: unknown) => String((error as Error).message),
            );
        };
        const happened = () =>
          w
            .asOwner<{ told: string }>(
              `SELECT record_type || ' ' || subject_revision || ' ' || split_part(from_state, 'value.', 2) || ' ' || split_part(to_state, 'value.', 2) AS told
                 FROM platform.record_creation_occurrences
                WHERE fact_id='northstar.bank:fact.matched' AND record_id=$1 AND company_id=$2 ORDER BY subject_revision`,
              [recordId, COMPANY],
            )
            .then((rows) => rows.map((row) => row.told));
        /** As the page of the company does it, with the entry by its number. */
        const matching = async (args: Json) => {
          const { rows } = await w.pool.query<{ revision: number }>(
            `SELECT revision::int AS revision FROM ${w.table(`${NS}:entity.legal_entity`).name} WHERE record_id=$1`,
            [COMPANY],
          );
          const done = await w.world.invoke('bookkeeping_bank_match', {
            recordId: COMPANY,
            expectedRevision: rows[0]!.revision,
            arguments: args,
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };

        type Entry = { readonly id: string; readonly line: number };
        /** The entries of a record on an account, the first written first. */
        const entriesOf = (id: string, account = '1010') =>
          w.asOwner<Entry>(
            `SELECT x.entry_id AS id, l.line_number AS line FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
              WHERE x.record_id=$1 AND l.account_id=$2 ORDER BY x.entry_number`,
            [id, w.accounts.get(`${COMPANY} ${account}`)!],
          );
        /** A line of the bank, matched with this entry; the match. */
        const matchTo = async (
          entry: Entry,
          amount: number,
          onLine?: string,
          account = '1010',
        ) => {
          const lineId =
            onLine ??
            (
              await w.asOwner<{ id: string }>(
                `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
                     first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
                   SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'CAD','file','bank.csv',repeat(replace(gen_random_uuid()::text,'-',''),2),$3,$3,false,
                     1,0,gen_random_uuid(),gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$4 RETURNING *)
                 INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
                   SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'CAD',i.import_id,1,$3,$5,'TAKINGS' FROM i RETURNING line_id AS id`,
                [
                  COMPANY,
                  w.accounts.get(`${COMPANY} ${account}`)!,
                  DAY,
                  w.releaseId,
                  amount,
                ],
              )
            )[0]!.id;
          await matching({
            act: 'match',
            parts: [
              {
                lineId,
                entryId: entry.id,
                lineNumber: entry.line,
                amount,
              },
            ],
          });
          const [set] = await w.asOwner<{ id: string }>(
            `SELECT match_set AS id FROM platform.bank_reconciliation_matches WHERE line_id=$1 AND live`,
            [lineId],
          );
          return set!.id;
        };
        /** Takings of 312.50 of a trip of its own, banked. */
        const bankedTrip = async () => {
          const [id, of] = [randomUUID(), randomUUID()];
          for (const [type, input] of [
            [
              TRIPS,
              {
                recordId: of,
                relations: {},
                values: { [`${NS}:field.${TRIPS}_name`]: 'Evening' },
              },
            ],
            [
              TAKINGS,
              {
                recordId: id,
                relations: { [TRIP_OF]: of },
                values: {
                  [takingsField('name')]: 'High tide',
                  [takingsField('currency')]: 'CAD',
                  [takingsField('taken_on')]: DAY,
                  [takingsField('amount')]: '312.5',
                },
              },
            ],
          ] as const) {
            const done = await w.world.invoke(`${type}_create`, {
              legalEntityId: COMPANY,
              ...input,
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          }
          assert.equal(await move(TAKINGS, id, 'bank_it'), 'succeeded');
          return { id, of };
        };
        const order = async () => {
          const id = randomUUID();
          await g.done(`${ORDERS}_create`, {
            recordId: id,
            legalEntityId: COMPANY,
            relations: {},
            values: { [`${NS}:field.${ORDERS}_name`]: 'Mooring ropes' },
          });
          return id;
        };
        /** A payment of 500.00 on an order, booked on an account; its entry there. */
        const paid = async (of: string, account: string) => {
          const id = randomUUID();
          const own = (local: string) => `${NS}:field.${PAID}_${local}`;
          await g.done(`${PAID}_create`, {
            recordId: id,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'Paid',
              [own('currency')]: 'CAD',
              [own('document_date')]: DAY,
              [own('amount')]: '500',
            },
            relations: {
              [`${NS}:relation.${PAID}_customer`]: member,
              [ORDER_OF]: of,
            },
          });
          await w.issue(PAID, id, w.accounts.get(`${COMPANY} ${account}`));
          const [entry] = await entriesOf(id, account);
          assert.ok(entry, 'the payment is not on its account');
          return { id, entry };
        };
        const member = await w.supplier('Miller Boats');

        await t.test(
          'nothing is booked yet, then not matched: refused in words',
          async () => {
            assert.equal(await move(TAKINGS, recordId, 'bank_it'), 'succeeded');
            assert.match(
              await move(TRIPS, trip, 'close'),
              /its Harbour takings is not matched with the bank yet/u,
            );
            assert.deepEqual(await happened(), []);
          },
        );

        await t.test(
          'half of the money is not all of it; all of it lets the action through once',
          async () => {
            const [entry] = await entriesOf(recordId);
            const match = (amount: number) => matchTo(entry!, amount);
            await match(20_000);
            assert.match(
              await move(TRIPS, trip, 'close'),
              /its Harbour takings is not matched with the bank yet/u,
            );
            assert.deepEqual(await happened(), []);
            const rest = await match(11_250);
            const type = `${NS}:entity.${TAKINGS}`;
            assert.deepEqual(await happened(), [
              `${type} 1 not_matched matched`,
            ]);
            // Undone it is an event too, and the action waits again.
            await matching({ act: 'undo', matchSet: rest });
            assert.deepEqual(await happened(), [
              `${type} 1 not_matched matched`,
              `${type} 2 matched not_matched`,
            ]);
            assert.match(
              await move(TRIPS, trip, 'close'),
              /its Harbour takings is not matched with the bank yet/u,
            );
            await match(11_250);
            assert.equal((await happened()).length, 3);
            assert.equal(await move(TRIPS, trip, 'close'), 'succeeded');
          },
        );

        await t.test(
          'banked, taken back and banked again: only what is left has to be shown',
          async () => {
            const { id, of } = await bankedTrip();
            assert.equal(await move(TAKINGS, id, 'take_it_back'), 'succeeded');
            assert.equal(await move(TAKINGS, id, 'bank_it'), 'succeeded');
            const entries = await entriesOf(id);
            assert.equal(entries.length, 3);
            assert.match(
              await move(TRIPS, of, 'close'),
              /its Harbour takings is not matched with the bank yet/u,
            );
            await matchTo(entries[2]!, 31_250);
            assert.equal(await move(TRIPS, of, 'close'), 'succeeded');
          },
        );

        await t.test(
          'taken back and not banked again: it can still be, so it waits',
          async () => {
            const { id, of } = await bankedTrip();
            assert.equal(await move(TAKINGS, id, 'take_it_back'), 'succeeded');
            assert.match(
              await move(TRIPS, of, 'close'),
              /its Harbour takings is not matched with the bank yet/u,
            );
          },
        );

        await t.test(
          'taken back and given up for good: it counts no more, alone or beside another',
          async () => {
            const { id, of } = await bankedTrip();
            assert.equal(await move(TAKINGS, id, 'take_it_back'), 'succeeded');
            assert.equal(await move(TAKINGS, id, 'give_it_up'), 'succeeded');
            assert.match(
              await move(TRIPS, of, 'close'),
              /is linked with no Harbour takings yet/u,
              'a record that never books again still holds its trip',
            );
            // Beside one that can still be banked, that one is waited for.
            const beside = randomUUID();
            await g.done(`${TAKINGS}_create`, {
              recordId: beside,
              legalEntityId: COMPANY,
              relations: { [TRIP_OF]: of },
              values: {
                [takingsField('name')]: 'Slack tide',
                [takingsField('currency')]: 'CAD',
                [takingsField('taken_on')]: DAY,
                [takingsField('amount')]: '312.5',
              },
            });
            assert.match(
              await move(TRIPS, of, 'close'),
              /its Harbour takings is not matched with the bank yet/u,
            );
            assert.equal(await move(TAKINGS, beside, 'bank_it'), 'succeeded');
            await matchTo((await entriesOf(beside))[0]!, 31_250);
            assert.equal(await move(TRIPS, of, 'close'), 'succeeded');
          },
        );

        await t.test(
          'a payment made void does not count: alone it is none, beside a matched one it is left out',
          async () => {
            const of = await order();
            const wrong = await paid(of, '1000');
            assert.match(
              await move(ORDERS, of, 'close'),
              /its Mooring payment is not matched with the bank yet/u,
            );
            assert.equal(await move(PAID, wrong.id, 'void'), 'succeeded');
            assert.match(
              await move(ORDERS, of, 'close'),
              /is linked with no Mooring payment yet/u,
            );
            const right = await paid(of, '1010');
            // One counts, so the sentence names one.
            assert.match(
              await move(ORDERS, of, 'close'),
              /its Mooring payment is not matched with the bank yet/u,
            );
            await matchTo(right.entry, 50_000);
            assert.equal(await move(ORDERS, of, 'close'), 'succeeded');
          },
        );

        await t.test(
          'the bank answers both directions in the selected company with equal record IDs',
          async () => {
            const { id, of } = await bankedTrip();
            await matchTo((await entriesOf(id))[0]!, 31_250);
            const other = randomUUID();
            await g.done('legal_entity_create', {
              recordId: other,
              relations: {},
              values: {
                [`${NS}:field.legal_entity_code`]: 'TIDE-B',
                [`${NS}:field.legal_entity_name`]: 'Second company',
                [`${NS}:field.legal_entity_is_default`]: false,
                [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
              },
            });
            const add = async (
              type: string,
              recordId: string,
              company: string,
              links: Record<string, string>,
            ) => {
              const result = await w.world.invoke(
                type + '_create',
                {
                  recordId,
                  legalEntityId: company,
                  relations: links,
                  values: {
                    [`${NS}:field.${type}_name`]: 'Twin',
                    ...(type === TAKINGS && {
                      [takingsField('currency')]: 'CAD',
                      [takingsField('taken_on')]: DAY,
                      [takingsField('amount')]: '1',
                    }),
                  },
                },
                { recordCompanyId: company },
              );
              assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            const check = randomUUID();
            const unambiguous = randomUUID();
            await add(CHECKS, check, COMPANY, { [takingOf]: id });
            await add(CHECKS, unambiguous, COMPANY, { [takingOf]: id });
            await add(TRIPS, of, other, {});
            await add(CHECKS, check, other, {});

            // Read the same compiled fact with both sides of the link visible to
            // the database. Choose what the acting person may be told separately.
            const { runtime } = w.world;
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [w.tenantId, w.environmentId],
              );
              const ask = (
                local: string,
                company: string | null,
                access: 'all' | 'own' | 'none' = 'all',
              ) =>
                runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  async (view) => {
                    const entityId = `${NS}:entity.${local}`;
                    const link = bankedLinksOf(authored, entityId).find(
                      (one) =>
                        one.relationId ===
                        (local === TRIPS ? TRIP_OF : takingOf),
                    );
                    assert.ok(link);
                    return RECORD_FACT_ANSWERS.bankMatched({
                      given: {
                        view,
                        company,
                        entityId,
                        recordId: local === TRIPS ? of : check,
                        subject: 'This record',
                        principalId: view.principalId,
                        releaseId: view.release.releaseId,
                      },
                      client,
                      storage: w.storage,
                      condition: {
                        kind: 'bankMatched',
                        ...link,
                        otherwise: 'refuse',
                      },
                      names: {
                        mayRead: () => access !== 'none',
                        onlyTheirs: () => access === 'own',
                        type: () => assert.fail(),
                        title: () => assert.fail(),
                        state: () => assert.fail(),
                        told: () => assert.fail(),
                        isTheirs: () => assert.fail(),
                      },
                    });
                  },
                );
              const hidden = {
                sentence: 'This record waits for something you cannot see.',
                value: null,
              };
              assert.equal(
                (await ask(TRIPS, other))?.value?.count,
                0,
                'a reverse link borrowed another company’s match',
              );
              assert.equal(
                (await ask(CHECKS, other))?.value?.count,
                0,
                'a forward link read another company’s source',
              );
              for (const local of [TRIPS, CHECKS]) {
                assert.deepEqual(
                  await ask(local, null),
                  hidden,
                  'an absent company disclosed a bank answer',
                );
                assert.deepEqual(
                  await ask(local, other, 'none'),
                  hidden,
                  'a hidden link disclosed its count',
                );
                assert.deepEqual(
                  await ask(local, other, 'own'),
                  hidden,
                  'a restricted reader learnt the complete count',
                );
              }
              await add(TAKINGS, id, other, { [TRIP_OF]: of });
              assert.equal(
                await ask(CHECKS, COMPANY),
                null,
                'a forward link also read the other company’s takings',
              );
              assert.equal(
                await ask(TRIPS, COMPANY),
                null,
                'a reverse link also read the other company’s takings',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
            // An ordinary transition takes no company selector. The
            // gateway refuses ambiguous source records before their fact.
            // A unique source can still close with twins at the target.
            const close = (type: string, record: string) =>
              w.world.invoke(
                type + '_action_close',
                { recordId: record, expectedRevision: 1 },
                { recordCompanyId: COMPANY },
              );
            for (const [type, record] of [
              [TRIPS, of],
              [CHECKS, check],
            ] as const) {
              await assert.rejects(close(type, record), {
                code: 'MODULE_RECORD_NOT_FOUND',
              });
            }
            const closed = await close(CHECKS, unambiguous);
            assert.equal(closed.outcome, 'succeeded', JSON.stringify(closed));
          },
        );

        await t.test(
          'on a finished statement and made void afterwards: one half was shown, so it waits',
          async () => {
            const of = await order();
            const { id, entry } = await paid(of, '1000');
            const { rows } = await w.pool.query<{ revision: number }>(
              `SELECT revision::int AS revision FROM ${w.table(`${NS}:entity.legal_entity`).name} WHERE record_id=$1`,
              [COMPANY],
            );
            await g.done('bookkeeping_bank_statement', {
              recordId: COMPANY,
              expectedRevision: rows[0]!.revision,
              arguments: {
                bankAccountId: w.accounts.get(`${COMPANY} 1000`)!,
                currency: 'CAD',
                periodStart: DAY,
                periodEnd: DAY,
                openingBalance: 0,
                closingBalance: 50_000,
                lines: [{ date: DAY, amount: 50_000, description: 'CAME' }],
              },
            });
            const [came] = await w.asOwner<{ id: string }>(
              `SELECT line_id AS id FROM platform.bank_statement_lines WHERE company_id=$1`,
              [COMPANY],
            );
            await matchTo(entry, 50_000, came!.id, '1000');
            // Finished as it stands: what finishing itself asks is tested elsewhere.
            await w.asOwner(
              `UPDATE platform.bank_reconciliations SET state='completed', completed_at=clock_timestamp(), revision=revision+1 WHERE company_id=$1`,
              [COMPANY],
            );
            assert.equal(await move(PAID, id, 'void'), 'succeeded');
            assert.match(
              await move(ORDERS, of, 'close'),
              /its Mooring payment is not matched with the bank yet/u,
            );
          },
        );
      },
      { authored },
    );
  },
);
