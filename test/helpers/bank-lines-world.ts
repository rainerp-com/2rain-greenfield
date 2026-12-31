import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

import pg, { type PoolClient } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { withEphemeralPostgres } from './postgres.js';
import { worldOver } from '../agent/agent-world.js';

const NS = 'northstar.app:';
const BANK = 'northstar.ledger:capability.bank';
export const RECONCILE = [
  'northstar.ledger:permission.bank_reconcile',
  BANK,
] as const;

const STEPS = {
  statement: ['bank_apply_statement', 'bank_statement'],
  match: ['bank_apply_match', 'bank_match'],
  complete: ['bank_apply_complete', 'bank_complete'],
  post: ['bank_apply_line_post', 'bank_line_post'],
  discard: ['bank_apply_discard', 'bank_discard'],
} as const;

export interface Came {
  readonly date: string;
  readonly amount: number;
  readonly description: string;
  readonly number?: string;
}
export const line = (
  date: string,
  amount: number,
  description: string,
  number?: string,
): Came => ({ date, amount, description, ...(number && { number }) });
export interface Found {
  readonly refused?: string;
  readonly detail?: string;
  readonly expectedPlan?: string;
  readonly found?: Readonly<
    Record<
      string,
      {
        readonly count: number;
        readonly total: string;
        readonly lines: readonly {
          readonly words: string;
          readonly stands?: { readonly amount: string; readonly words: string };
        }[];
      }
    >
  >;
}

/** The bank's own functions on real books: a step is attested as a person's yes
 * and committed, or refused by name. */
export async function withBankLines(
  name: string,
  work: (world: Awaited<ReturnType<typeof open>>) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(name, async ({ connection: c, pool }) => {
    const world = await open(name, c, pool);
    try {
      await work(world);
    } finally {
      await world.close();
    }
  });
}

async function open(name: string, c: pg.ClientConfig, pool: pg.Pool) {
  const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
  const app = await startComposedApplication({
    databaseUrl,
    port: 0,
    tenantSlug: name,
  });
  const world = worldOver(app.runtime, name, databaseUrl, name);
  const issuer = new pg.Pool({ ...c, user: 'north_star_approval_issuer' });
  const reader = new pg.Pool({ ...c, user: 'north_star_module_runtime' });
  const runtime = new pg.Pool({ ...c, user: 'north_star_runtime' });
  const owner = new pg.Pool({ ...c, max: 4 });
  const at = (
    await pool.query<{
      tenant: string;
      environment: string;
      release: string;
      fence: string;
    }>(
      `SELECT p.tenant_id AS tenant, p.environment_id AS environment, p.release_id AS release, p.fence::text AS fence
         FROM platform.active_release_pointers p JOIN platform.tenants t ON t.id = p.tenant_id WHERE t.slug = $1`,
      [name],
    )
  ).rows[0]!;
  const ids = [at.tenant, at.environment];
  // The receipt a yes leaves is written by the product's own writer and tested
  // there; these steps are pressed at the database, so its last check is off.
  await pool.query(
    'ALTER TABLE platform.ledger_approval_grants DISABLE TRIGGER ledger_approval_grants_receipt',
  );
  /** One transaction as a person; whatever it did is kept, or nothing of it. */
  const as = async <T>(
    who: string,
    does: (client: PoolClient) => Promise<T>,
    via: pg.Pool = owner,
  ): Promise<T> => {
    const client = await via.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [...ids, who],
      );
      const result = await does(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const person = async (
    grants: readonly (readonly [string, string])[],
    company: string | null = null,
  ) => {
    const [role, principal] = [randomUUID(), randomUUID()];
    await pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [...ids, role, `bank_${role.slice(0, 8)}`],
    );
    for (const grant of grants)
      await pool.query(
        'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
        [...ids, role, ...grant],
      );
    await pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
      [...ids, principal, role, company],
    );
    return principal;
  };
  let codes = 0;
  /** A company with books and accounts by their code. */
  const company = async (accounts: Readonly<Record<string, string>>) => {
    const id = randomUUID();
    const made = await world.invoke('legal_entity_create', {
      recordId: id,
      relations: {},
      values: {
        [`${NS}field.legal_entity_name`]: `Company ${String(++codes)}`,
        [`${NS}field.legal_entity_code`]: `C${String(codes)}`,
        [`${NS}field.legal_entity_is_default`]: false,
        [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
      },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    const account: Record<string, string> = {};
    await as(randomUUID(), async (client) => {
      await client.query(
        'SELECT north_star_internal.ledger_provision_company($1)',
        [id],
      );
      await client.query(
        "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
        [id],
      );
      for (const [code, role] of Object.entries(accounts)) {
        account[code] = randomUUID();
        await client.query(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [
            id,
            account[code],
            code,
            `northstar.ledger:role.${role}`,
            `Account ${code}`,
          ],
        );
      }
    });
    return { id, account };
  };
  const step = async (
    who: string,
    kind: keyof typeof STEPS,
    companyId: string,
    args: Readonly<Record<string, unknown>>,
  ): Promise<{
    readonly said: string;
    readonly made?: Record<string, unknown>;
  }> => {
    const [fn, capability] = STEPS[kind];
    const [grant, key] = [randomUUID(), randomUUID()];
    const operation = `${NS}operation.${capability}`;
    // The company record of these tests is never edited: its first revision.
    const input = JSON.stringify({
      arguments: args,
      expectedRevision: 1,
      recordId: companyId,
    });
    await issuer.query(
      'SELECT platform.ledger_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
      [
        grant,
        `northstar.ledger:capability.${capability}`,
        ...ids,
        who,
        who,
        at.release,
        at.fence,
        operation,
        key,
        input,
        'UI',
      ],
    );
    try {
      return await as(who, async (client) => {
        const { rows } = await client.query<{
          result: { changes: { new: string }[] };
        }>(
          `SELECT platform.${fn}($1,$2,$3,$4,$5,$6,(SELECT 'northstar.current-policy/' || coalesce((SELECT policy_version::text
             FROM platform.current_policy_epochs WHERE (tenant_id, environment_id) = ($8,$9)), '0')),$7) AS result`,
          [grant, at.release, at.fence, operation, key, 'UI', input, ...ids],
        );
        const value = rows[0]!.result.changes[0]!.new;
        return {
          said: 'done',
          made: (value.startsWith('{')
            ? JSON.parse(value)
            : { value }) as Record<string, unknown>,
        };
      });
    } catch (error) {
      if (process.env.BANK_LINES_WHERE)
        console.log((error as pg.DatabaseError).where);
      return { said: (error as Error).message };
    }
  };
  const review = (
    who: string,
    companyId: string,
    args: Readonly<Record<string, unknown>>,
  ) =>
    as(
      who,
      async (client) =>
        (
          await client.query<{ told: Found | null }>(
            'SELECT platform.bank_lines_review($1,$2,$3,$4) AS told',
            [companyId, at.release, at.fence, JSON.stringify(args)],
          )
        ).rows[0]!.told,
      runtime,
    );
  /** What a person's file asks, and what it does once they said yes to it. */
  const came = (
    lines: readonly Came[],
    more: Readonly<Record<string, unknown>> = {},
  ) => ({
    currency: 'CAD',
    way: 'file',
    fileName: 'statement.csv',
    fileSha256: createHash('sha256')
      .update(JSON.stringify([lines, more.salt]))
      .digest('hex'),
    lines,
    ...Object.fromEntries(
      Object.entries(more).filter(([key]) => key !== 'salt'),
    ),
  });
  const bringIn = async (
    who: string,
    companyId: string,
    args: Readonly<Record<string, unknown>>,
  ) => {
    const told = await review(who, companyId, args);
    return {
      told,
      ...(await step(who, 'statement', companyId, {
        ...args,
        act: 'bringIn',
        expectedPlan: told?.expectedPlan,
      })),
    };
  };
  const rows = async <T extends pg.QueryResultRow>(
    who: string,
    companyId: string,
    source:
      | 'bank_source_lines'
      | 'bank_source_statements'
      | 'bank_source_not_matched',
  ) =>
    as(
      who,
      async (client) =>
        (
          await client.query<T>(
            `SELECT x.* FROM north_star_internal.${source}($1,$2,$3,false) x`,
            [companyId, at.release, at.fence],
          )
        ).rows,
      reader,
    );
  /** The lines that stand, as "day amount words", in order. */
  const standing = async (who: string, companyId: string) =>
    (
      await rows<{ day: string; amount: string; words: string }>(
        who,
        companyId,
        'bank_source_lines',
      )
    )
      .map(
        ({ day, amount, words }) =>
          `${new Date(day).toLocaleDateString('en-CA')} ${amount} ${words}`,
      )
      .sort();
  /** One posted entry of two lines, by a person's hand. */
  const entry = (
    companyId: string,
    day: string,
    debit: string,
    credit: string,
    amount: number,
  ) =>
    as(randomUUID(), async (client) => {
      const { rows: made } = await client.query<{ id: string }>(
        "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL) AS id",
        [
          at.release,
          companyId,
          JSON.stringify({ civil: day }),
          JSON.stringify([
            { accountId: debit, side: 'D', amount },
            { accountId: credit, side: 'C', amount },
          ]),
          JSON.stringify({
            operationReceiptId: randomUUID(),
            entryOrdinal: 1,
            reasonCode: 'test.manual',
          }),
        ],
      );
      return made[0]!.id;
    });
  return {
    pool,
    at,
    ids,
    as,
    person,
    company,
    step,
    review,
    came,
    bringIn,
    rows,
    standing,
    entry,
    close: async () => {
      await Promise.all([
        issuer.end(),
        reader.end(),
        runtime.end(),
        owner.end(),
      ]);
      await app.close();
    },
  };
}
