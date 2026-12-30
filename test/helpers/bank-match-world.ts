/**
 * BANK-MATCH-1: a company with a bank account, entries on it and lines of the bank, for the
 * tests that ask the database itself. A step is attested as the approval issuer does it and
 * runs in a transaction that is rolled back; what only the store decides is asked with rows
 * written by the owner of the database, so that two people at once can both commit.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg, { type PoolClient } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';

import { withEphemeralPostgres } from './postgres.js';

const NS = 'northstar.app:';
const BANK = 'northstar.ledger:capability.bank';
const ACCOUNTS = [
  ['bank', '1000', 'cash'],
  ['bank2', '1010', 'cash'],
  ['revenue', '4000', 'revenue'],
  ['fees', '6100', 'bank_fees'],
  ['receivable', '1200', 'receivable'],
] as const;
type AccountName = (typeof ACCOUNTS)[number][0];
export type Books = { readonly id: string } & Readonly<
  Record<AccountName, string>
>;
export interface Part {
  readonly lineId: string;
  readonly entryId: string;
  readonly lineNumber: number;
  readonly amount: string | number;
}
export interface Outcome {
  /** `admitted`, or the refusal as the database says it. */
  readonly outcome: string;
  readonly made: Record<string, unknown>;
}
const STEPS = {
  match: 'bank_match',
  statement: 'bank_statement',
  complete: 'bank_complete',
  discard: 'bank_discard',
} as const;

export type BankMatchWorld = Awaited<ReturnType<typeof worldOf>>;

async function worldOf(c: pg.PoolConfig, pool: pg.Pool, owner: pg.Pool) {
  const slug = 'bank-match';
  const url = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
  const app = await startComposedApplication({
    databaseUrl: url,
    port: 0,
    tenantSlug: slug,
  });
  const issuer = new pg.Pool({
    ...c,
    user: 'north_star_approval_issuer',
    max: 1,
  });
  const world = worldOver(app.runtime, slug, url, slug);
  const { tenant, environment } = (
    await pool.query<{ tenant: string; environment: string }>(
      `SELECT p.tenant_id AS tenant, p.environment_id AS environment FROM platform.active_release_pointers p
         JOIN platform.tenants t ON t.id = p.tenant_id WHERE t.slug = $1`,
      [slug],
    )
  ).rows[0]!;
  const pointer = async () =>
    (
      await pool.query<{ release: string; fence: string; policy: string }>(
        `SELECT release_id AS release, fence::text AS fence, 'northstar.current-policy/' || coalesce((SELECT policy_version::text
             FROM platform.current_policy_epochs WHERE (tenant_id, environment_id) = ($1,$2)), '0') AS policy
           FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1,$2)`,
        [tenant, environment],
      )
    ).rows[0]!;

  /** One transaction as the owner of the database, kept only by `commit`. */
  const flow = async <T>(
    work: (client: PoolClient) => Promise<T>,
    end: 'ROLLBACK' | 'COMMIT' = 'ROLLBACK',
  ): Promise<T> => {
    const client = await owner.connect();
    try {
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
        [tenant, environment, randomUUID()],
      );
      await client.query('BEGIN');
      const done = await work(client);
      await client.query(end);
      return done;
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
  };

  const reconciler: string = randomUUID();
  const role = randomUUID();
  await pool.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
    [tenant, environment, role, 'bank_match'],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
    [
      tenant,
      environment,
      role,
      'northstar.ledger:permission.bank_reconcile',
      BANK,
    ],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
    [tenant, environment, reconciler, role],
  );

  /** A schedule's own robot, with the right to match: it never does. */
  const robots = new Set<string>();
  const robot = async (books: { readonly id: string }): Promise<string> => {
    const principal = randomUUID();
    await flow(async (client) => {
      // Its schedule is not of this test.
      await client.query("SET LOCAL session_replication_role = 'replica'");
      await client.query(
        'INSERT INTO platform.standing_robots(tenant_id,environment_id,company_id,principal_id,schedule_id,created_by) VALUES ($1,$2,$3,$4,gen_random_uuid(),gen_random_uuid())',
        [tenant, environment, books.id, principal],
      );
      await client.query(
        'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
        [tenant, environment, principal, role],
      );
    }, 'COMMIT');
    robots.add(principal);
    return principal;
  };

  /** A run of the AI for this person, as its worker finds it. */
  const run = async (
    books: { readonly id: string },
    status = 'open',
    owner: string = reconciler,
  ): Promise<string> =>
    (
      await pool.query<{ id: string }>(
        `INSERT INTO platform.agent_runs(tenant_id,environment_id,run_id,company_id,owner_principal_id,seq,last_at,status,standing)
           VALUES ($1,$2,gen_random_uuid(),$3,$4,0,0,$5,'{}') RETURNING run_id AS id`,
        [tenant, environment, books.id, owner, status],
      )
    ).rows[0]!.id;

  let companies = 0;
  const company = async (): Promise<Books> => {
    const id = randomUUID();
    companies += 1;
    const made = await world.invoke('legal_entity_create', {
      recordId: id,
      relations: {},
      values: {
        [`${NS}field.legal_entity_name`]: `Match company ${String(companies)}`,
        [`${NS}field.legal_entity_code`]: `MATCH${String(companies)}`,
        [`${NS}field.legal_entity_is_default`]: false,
        [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
      },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    const books = Object.fromEntries(
      ACCOUNTS.map(([name]) => [name, randomUUID()]),
    ) as Record<AccountName, string>;
    await flow(async (client) => {
      await client.query(
        'SELECT north_star_internal.ledger_provision_company($1)',
        [id],
      );
      await client.query(
        'SELECT north_star_internal.ledger_set_books_start($1,$2)',
        [id, '2026-01-01'],
      );
      for (const [name, code, kind] of ACCOUNTS)
        await client.query(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [
            id,
            books[name],
            code,
            `northstar.ledger:role.${kind}`,
            `Account ${code}`,
          ],
        );
    }, 'COMMIT');
    return { id, ...books };
  };

  /** An entry of `amount` cents on the bank (line 1), below zero money out. */
  const writeEntry = async (
    client: PoolClient,
    books: Books,
    day: string,
    amount: number,
    provenance: Record<string, unknown> = {},
    original: string | null = null,
  ): Promise<string> => {
    await client.query(
      "SELECT set_config('north_star.ledger_entry_written','',true)",
    );
    const { release } = await pointer();
    const document = 'recordId' in provenance;
    const lines = [
      ['bank', amount > 0 ? 'D' : 'C', 'cash'],
      ['revenue', amount > 0 ? 'C' : 'D', 'revenue'],
    ].map(([account, side, kind]) => ({
      accountId: books[account as AccountName],
      roleId: `northstar.ledger:role.${String(kind)}`,
      side,
      amount: Math.abs(amount),
    }));
    return (
      await client.query<{ id: string }>(
        'SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,$8) AS id',
        [
          release,
          books.id,
          document ? 'posting' : 'manual',
          JSON.stringify({ civil: day }),
          'CAD',
          original ? null : JSON.stringify(lines),
          JSON.stringify(
            document
              ? {
                  sourceTypeId: `${NS}entity.test_paper`,
                  sourceHeaderRevision: 1,
                  sourceLineSetVersion: 1,
                  ruleId: 'test.paper',
                  ruleVersion: 1,
                  ...provenance,
                }
              : {
                  operationReceiptId: randomUUID(),
                  entryOrdinal: 1,
                  reasonCode: 'test.manual',
                },
          ),
          original,
        ],
      )
    ).rows[0]!.id;
  };
  const entry = (
    books: Books,
    day: string,
    amount: number,
    recordId?: string,
  ) =>
    flow(
      (client) =>
        writeEntry(
          client,
          books,
          day,
          amount,
          recordId ? { recordId, reasonCode: 'openItem.issue' } : {},
        ),
      'COMMIT',
    );
  /** Lines of the bank, as a file brings them; their keys in the same order. */
  const lines = (
    books: Books,
    rows: readonly (readonly [day: string, amount: number, words?: string])[],
    /** CURRENCY-1: of an account in another currency than the books. */
    currency = 'CAD',
  ): Promise<string[]> =>
    flow(async (client) => {
      const coming = randomUUID();
      await client.query(
        `INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
             first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
           VALUES ($1,$2,$3,$4,$5,$7,'file','bank.csv',repeat(replace(gen_random_uuid()::text,'-',''),2),'2026-01-01','2026-12-31',false,$6,0,gen_random_uuid(),gen_random_uuid())`,
        [
          tenant,
          environment,
          books.id,
          coming,
          books.bank,
          rows.length,
          currency,
        ],
      );
      const made: string[] = [];
      for (const [place, [day, amount, words = 'LINE']] of rows.entries())
        made.push(
          (
            await client.query<{ id: string }>(
              `INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
                 VALUES ($1,$2,$3,$4,$10,$5,$6,$7,$8,$9) RETURNING line_id AS id`,
              [
                tenant,
                environment,
                books.id,
                books.bank,
                coming,
                place + 1,
                day,
                amount,
                words,
                currency,
              ],
            )
          ).rows[0]!.id,
        );
      return made;
    }, 'COMMIT');

  /** One attested step in the open transaction; a refused one leaves no trace. */
  const step = async (
    client: PoolClient,
    books: Books,
    what: keyof typeof STEPS,
    args: Record<string, unknown>,
    who: string = reconciler,
    channel = 'UI',
  ): Promise<Outcome> => {
    const { release, fence, policy } = await pointer();
    const [grant, key] = [randomUUID(), randomUUID()];
    const operation = `${NS}operation.${STEPS[what]}`;
    const revision = (
      await client.query<{ revision: string }>(
        'SELECT north_star_internal.ledger_company_live($1, true)::text AS revision',
        [books.id],
      )
    ).rows[0]!.revision;
    const input = JSON.stringify({
      arguments: args,
      expectedRevision: Number(revision),
      recordId: books.id,
    });
    const attest = (values: readonly unknown[]) =>
      robots.has(who)
        ? // The books' own yes is refused to a robot (0245), so nothing starts it. What
          // the match itself says is asked behind that door.
          flow(async (own) => {
            await own.query("SET LOCAL session_replication_role = 'replica'");
            await own.query(
              `INSERT INTO platform.ledger_approval_grants (grant_id, capability_id, tenant_id, environment_id, principal_id, human_id,
                   release_id, fence, operation_id, request_key, input, channel) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
              [...values],
            );
          }, 'COMMIT')
        : issuer.query(
            'SELECT platform.ledger_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
            [...values],
          );
    await attest([
      grant,
      `northstar.ledger:capability.${STEPS[what]}`,
      tenant,
      environment,
      who,
      who,
      release,
      fence,
      operation,
      key,
      input,
      channel,
    ]);
    await client.query(
      "SELECT set_config('north_star.principal_id',$1,true), set_config('north_star.ledger_entry_written','',true)",
      [who],
    );
    await client.query('SAVEPOINT step');
    try {
      const { rows } = await client.query<{
        result: { changes: { new: string }[] };
      }>(
        `SELECT platform.bank_apply_${what}($1,$2,$3,$4,$5,$6,$7,$8) AS result`,
        [grant, release, fence, operation, key, channel, policy, input],
      );
      // What is held at commit is asked now: the transaction is rolled back.
      await client.query(
        'SET CONSTRAINTS platform.bank_match_sets_whole, platform.bank_difference_has_match IMMEDIATE',
      );
      await client.query(
        'SET CONSTRAINTS platform.bank_match_sets_whole, platform.bank_difference_has_match DEFERRED',
      );
      await client.query('RELEASE SAVEPOINT step');
      return {
        outcome: 'admitted',
        made: JSON.parse(rows[0]!.result.changes[0]!.new) as Record<
          string,
          unknown
        >,
      };
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT step');
      return { outcome: (error as Error).message, made: {} };
    }
  };
  const match = (
    client: PoolClient,
    books: Books,
    parts: readonly Part[],
    who?: string,
  ) => step(client, books, 'match', { act: 'match', parts }, who);
  const undo = (
    client: PoolClient,
    books: Books,
    matchSet: unknown,
    who?: string,
  ) => step(client, books, 'match', { act: 'undo', matchSet }, who);
  /** What the design of the company says, for this transaction alone. */
  const rule = (client: PoolClient, said: Record<string, unknown>) =>
    client.query(`CREATE OR REPLACE FUNCTION north_star_internal.bank_match_rule(released uuid, company uuid, account uuid) RETURNS jsonb
      LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $f$ SELECT '${JSON.stringify(said)}'::jsonb $f$`);
  /** A change of the design, drafted, approved and live as in Customize. */
  const say = async (change: Record<string, unknown>) => {
    const customize = await openCustomizeService({
      databaseUrl: url,
      tenantSlug: slug,
    });
    try {
      const drafted = await customize.service.draft(
        change as never,
        'visualBuilder',
      );
      assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
      await customize.service.approve(drafted.patchId);
      const live = await customize.service.activate(drafted.patchId);
      assert.equal(live.status, 'activated', JSON.stringify(live));
    } finally {
      await customize.close();
    }
  };
  const left = async (client: PoolClient, books: Books, entryId: string) =>
    Number(
      (
        await client.query<{ amount: string }>(
          'SELECT north_star_internal.bank_entry_left($1,$2,1)::text AS amount',
          [books.id, entryId],
        )
      ).rows[0]!.amount,
    );
  /** The lines of an entry: account, side, cents. */
  const written = async (client: PoolClient, entryId: unknown) =>
    (
      await client.query<{ line: string; day: string }>(
        `SELECT a.account_code || ' ' || l.side || ' ' || l.amount AS line, x.accounting_date::text AS day
           FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
           JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id) WHERE l.entry_id = $1 ORDER BY l.line_number`,
        [entryId],
      )
    ).rows;

  return {
    tenant,
    environment,
    /** Who may reconcile, in every company. */
    reconciler,
    robot,
    run,
    pool,
    owner,
    flow,
    pointer,
    company,
    entry,
    writeEntry,
    lines,
    step,
    match,
    undo,
    rule,
    say,
    left,
    written,
    close: async () => {
      await issuer.end();
      await app.close();
    },
  };
}

export async function withBankMatchWorld(
  name: string,
  work: (world: BankMatchWorld) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(name, async ({ connection, pool }) => {
    const owner = new pg.Pool({ ...connection, max: 4 });
    const world = await worldOf(connection, pool, owner);
    try {
      await work(world);
    } finally {
      await owner.end();
      await world.close();
    }
  });
}
