// postgres-suite: postgres-809 (estimate 65 s)
/**
 * BATCH-301, on LOOK-ONLY-1: the box "Close months" goes by what a press does in
 * the ledger. In this design the closing has the name of the reopening and the
 * other way round, so whatever goes by the name opens the wrong one. An invented
 * harbour with a second company beside it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  lookOnlyDesign,
  lookOnlyRole,
  lookOnlyWorld,
} from '../helpers/look-only-world.js';
import {
  booksAuthored,
  firstOf,
  NS,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';

const DENIED = 'SEMANTIC_OPERATION_POLICY_DENIED';
/** Swapped: the first closes here, the second opens again. */
const CLOSES = `${NS}:operation.bookkeeping_books_reopen`;
const REOPENS = `${NS}:operation.bookkeeping_books_close`;
/** "Not for these roles" on the closing. */
const NOT_THIS_ROLE = 'may-not-close';

const swapped = (authored: Json): Json => {
  const text = JSON.stringify(authored)
    .replaceAll(`"${REOPENS}"`, '"<closing>"')
    .replaceAll(`"${CLOSES}"`, JSON.stringify(REOPENS))
    .replaceAll('"<closing>"', JSON.stringify(CLOSES));
  return {
    ...(JSON.parse(text) as Json),
    operationRoleNarrowings: [{ operationId: CLOSES, roleKey: NOT_THIS_ROLE }],
  };
};

test('the box that closes a month, where the closing has another name', async (t) => {
  const chain = lookOnlyDesign();
  const authored = swapped(booksAuthored(chain) as Json);
  const keeps = lookOnlyRole(authored, 'keeps-the-books');
  await withMonthlyBooks(
    'closing-by-name',
    chain,
    async (books) => {
      const w = await lookOnlyWorld(books, keeps);
      const ends = new Date(Date.parse(firstOf(0)) - 86_400_000)
        .toISOString()
        .slice(0, 10);
      const closedThrough = async (company: string) =>
        (
          await w.pool.query<{ day: string | null }>(
            'SELECT closed_through::text AS day FROM platform.ledger_companies WHERE company_id=$1',
            [company],
          )
        ).rows[0]!.day;
      const press = (
        operationId: string,
        company: string,
        args: Readonly<Record<string, string>>,
      ) =>
        w.app.runtime.entry.run(w.reader, async (view) => {
          const { rows } = await w.pool.query<{ revision: number }>(
            `SELECT revision::integer AS revision FROM ${w.table(`${NS}:entity.legal_entity`).name} WHERE record_id=$1`,
            [company],
          );
          const input = {
            recordId: company,
            expectedRevision: rows[0]!.revision,
            arguments: args,
          };
          const { operationGateway, operationMediation } = w.app.runtime;
          return operationGateway
            .invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant: operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                ),
              },
              operationMediation.issueTickPress(view, company),
            )
            .then(
              ({ outcome }) => outcome as string,
              (error: Error & { code?: string }) => error.code ?? error.message,
            );
        });
      const closing = {
        date: ends,
        expectedPrior: '',
        span: 'period',
        acknowledged: '',
      };
      /** The database by itself, whatever the program asked before. */
      const door = (company: string, permission: string) =>
        w
          .asOwner(
            `SELECT a.* FROM platform.active_release_pointers p, set_config('north_star.principal_id',$3,true),
                  north_star_internal.ledger_boundary_access($1,p.release_id,p.fence,$2) a
            WHERE p.tenant_id = north_star_internal.trusted_tenant_id()`,
            [company, `northstar.ledger:permission.${permission}`, w.readerId],
          )
          .then(
            () => 'open',
            (error: Error) => error.message,
          );

      await t.test('a role the closing is not for cannot close', async () => {
        const roleId = await w.giveRole(COMPANY);
        await w.pool.query(
          'UPDATE platform.current_policy_roles SET role_key=$2 WHERE role_id=$1',
          [roleId, NOT_THIS_ROLE],
        );
        assert.equal(
          await door(COMPANY, 'books_close'),
          'ledger.unavailable',
          'the database closes for a role the closing is not for',
        );
        assert.equal(await press(CLOSES, COMPANY, closing), DENIED);
        assert.equal(await closedThrough(COMPANY), null);
      });

      await t.test('the box closes, and opens nothing again', async () => {
        await w.giveRole(COMPANY);
        assert.equal(
          await door(COMPANY, 'books_close'),
          'open',
          'the database does not know the closing by what it does',
        );
        assert.equal(await door(COMPANY, 'books_reopen'), 'ledger.unavailable');
        assert.equal(await door(w.other, 'books_close'), 'ledger.unavailable');
        assert.equal(await press(CLOSES, w.other, closing), DENIED);
        assert.equal(await press(CLOSES, COMPANY, closing), 'succeeded');
        assert.equal(await closedThrough(COMPANY), ends);
        assert.equal(
          await press(REOPENS, COMPANY, {
            date: '',
            expectedPrior: ends,
            reason: 'Too early',
          }),
          DENIED,
          'the press that only has the name of the closing got the box',
        );
        assert.equal(await closedThrough(COMPANY), ends);
        assert.equal(await closedThrough(w.other), null);
      });
    },
    { authored: authored as never },
  );
});
