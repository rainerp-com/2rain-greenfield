// postgres-suite: postgres-867 (estimate 60 s)
/**
 * BANK-MATCH-1, slice 3: that a record is matched with the bank is known and happened. On types
 * a company made: takings with a posting rule of their own, and the trip they are of. The trip is
 * closed only when the bank showed the money of all its takings, and each change is one
 * occurrence a workflow can start on. Invented figures.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  TAKINGS,
  TRIP_OF,
  TRIPS,
  takingsField,
  takingsRule,
  takingsType,
  waitsForTheBank,
} from '../helpers/bank-known-design.js';
import {
  booksAuthored,
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';

const before = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const DAY = before(20);

test(
  'an action waits until the bank showed what its record booked, and that it did is an event',
  { timeout: 400_000 },
  async (t) => {
    await withMonthlyBooks(
      'bank-match-known',
      [
        takingsType,
        takingsRule(booksAuthored([takingsType]) as Json),
        waitsForTheBank,
      ],
      async (w) => {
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
            const [entry] = await w.asOwner<{ id: string; line: number }>(
              `SELECT x.entry_id AS id, l.line_number AS line FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
              WHERE x.record_id=$1 AND l.account_id=$2`,
              [recordId, w.accounts.get(`${COMPANY} 1010`)!],
            );
            const line = async (amount: number) =>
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
                    w.accounts.get(`${COMPANY} 1010`)!,
                    DAY,
                    w.releaseId,
                    amount,
                  ],
                )
              )[0]!.id;
            const match = async (amount: number) => {
              const id = await line(amount);
              await matching({
                act: 'match',
                parts: [
                  {
                    lineId: id,
                    entryId: entry!.id,
                    lineNumber: entry!.line,
                    amount,
                  },
                ],
              });
              const [set] = await w.asOwner<{ id: string }>(
                `SELECT match_set AS id FROM platform.bank_reconciliation_matches WHERE line_id=$1 AND live`,
                [id],
              );
              return set!.id;
            };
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
      },
    );
  },
);
