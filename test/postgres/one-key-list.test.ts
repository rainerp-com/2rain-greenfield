// postgres-suite: postgres-200 (estimate 32 s)
/**
 * BATCH-301: a mailbox (MAIL-1) beside a connection that brings rows (BANK-LINK-1), in one
 * company. One list says which login opens which key, one guard says who changes such a
 * connection, and the passkey signs what this one connection does and never the other's words.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { sealSecret } from '../../packages/postgres-provider/src/connector-secrets.js';
import { withOutsideRows } from '../helpers/outside-rows-world.js';

test(
  'a mailbox and a connection that brings rows share one list of keys and one guard',
  { timeout: 300_000 },
  async (t) => {
    await withOutsideRows('one-key-list', async (w) => {
      const [tenantId, environmentId] = w.ids as [string, string];
      const { id: company, account } = await w.company({
        '1000': 'cash',
        '4000': 'revenue',
      });
      const login = (user: string) => new pg.Pool({ ...w.pool.options, user });
      const mail = login('north_star_mail_worker');
      const mailReader = login('north_star_mail_reader');
      const fillMailbox = async (who: string) => {
        const id = randomUUID();
        const slot = 'password';
        const { kekId, nonce, ciphertext } = sealSecret(
          w.keyring.status === 'ready' ? w.keyring.keyring : assert.fail(),
          {
            tenantId,
            environmentId,
            companyId: company,
            connectionId: id,
            slot,
          },
          1,
          'a made-up word',
        );
        await w.press(who, 'SELECT platform.mail_box_put($1,$2,$3,$4,$5,$6)', [
          company,
          id,
          JSON.stringify({
            address: 'office@reeds.example',
            host: 'mail.reeds.example',
            port: '465',
            user: 'office@reeds.example',
          }),
          kekId,
          nonce,
          ciphertext,
        ]);
        return id;
      };
      try {
        const feed = await w.fillIn(company, {
          accountId: account['1000'],
          accountThere: 'K-1',
          fromDay: '2026-01-01',
        });
        const box = await fillMailbox(w.owner);

        await t.test(
          'each login opens the keys of its own kind alone',
          async () => {
            const opens = async (id: string, slot: string, via: pg.Pool) =>
              (
                await w.as(
                  randomUUID(),
                  (client) =>
                    client.query(
                      'SELECT * FROM platform.connection_secret_read($1,$2,$3)',
                      [company, id, slot],
                    ),
                  via,
                )
              ).rowCount;
            for (const [name, via, own] of [
              ['rows', w.rowsPool, [1, 0]],
              ['mail', mail, [0, 1]],
              ['mail reader', mailReader, [0, 0]],
              ['other connections', w.connectorPool, [0, 0]],
            ] as const)
              assert.deepEqual(
                [
                  await opens(feed, 'key', via),
                  await opens(box, 'password', via),
                ],
                own,
                name,
              );
            const client = await w.pool.connect();
            try {
              const { rows } = await client.query<{ login: string }>(
                'SELECT DISTINCT key_login::text AS login FROM north_star_internal.connection_key_logins() ORDER BY 1',
              );
              assert.deepEqual(
                rows.map(({ login: one }) => one),
                [
                  'north_star_mail_reader',
                  'north_star_mail_worker',
                  'north_star_rows_worker',
                ],
              );
            } finally {
              client.release();
            }
          },
        );

        await t.test(
          'the passkey says what this one connection does',
          async () => {
            const terms = async (id: string, who: string) =>
              (
                await w.pool.query<{ terms: Record<string, unknown> | null }>(
                  `SELECT north_star_internal.connection_staff_terms($1,$2,$3,$4,'connectionActivate','approve',$5) AS terms`,
                  [tenantId, environmentId, who, company, id],
                )
              ).rows[0]!.terms;
            const [rows, letters] = [
              await terms(feed, w.owner),
              await terms(box, w.owner),
            ];
            assert.match(
              String(rows?.label),
              /^Read all movements .* of K-1 at /u,
            );
            assert.equal(rows?.address ?? null, null);
            assert.match(
              String(letters?.label),
              /^Send this company’s papers from office@reeds\.example/u,
            );
            assert.equal(letters?.account ?? null, null);
            // Nobody signs it for whoever filled it in, also not another owner.
            const second = await w.ownerSeat();
            assert.deepEqual(
              [await terms(feed, second), await terms(box, second)],
              [null, null],
            );
          },
        );

        await t.test(
          'whoever filled them in signs both, and both stand',
          async () => {
            await w.signer.sign(company, feed);
            await w.signer.sign(company, box);
            const { rows: stands } = await w.pool.query<{ status: string }>(
              'SELECT status FROM platform.connections WHERE connection_id = ANY($1)',
              [[feed, box]],
            );
            assert.deepEqual(
              stands.map(({ status }) => status),
              ['active', 'active'],
            );
          },
        );

        await t.test(
          'one guard stands on each table, and asks for the seat',
          async () => {
            const { rows: guards } = await w.pool.query<{ on: string }>(
              `SELECT tgrelid::regclass::text AS "on" FROM pg_trigger WHERE tgname = 'kind_guard'`,
            );
            assert.deepEqual(guards.map(({ on }) => on).sort(), [
              'platform.connection_secret_slots',
              'platform.connections',
            ]);
            const matcher = await w.person([
              [
                'northstar.runtime:permission.connector_configure',
                'northstar.runtime:connector.connections',
              ],
            ]);
            for (const id of [feed, box])
              await assert.rejects(
                w.press(
                  matcher,
                  'SELECT platform.connection_set_status($1,$2,$3,(SELECT revision FROM platform.connection_list($1) WHERE connection_id = $2))',
                  [company, id, 'paused'],
                ),
                /connection\.denied/u,
              );
            // The worker of one kind writes no key of the other.
            await assert.rejects(
              w.as(
                randomUUID(),
                (client) =>
                  client.query(
                    `SELECT platform.connection_secret_put($1,$2,'key',2,'k','\\x00','\\x00')`,
                    [company, feed],
                  ),
                mail,
              ),
              /connection\.denied/u,
            );
          },
        );
      } finally {
        await Promise.all([mail.end(), mailReader.end()]);
      }
    });
  },
);
