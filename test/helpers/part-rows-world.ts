/**
 * PARTS-2, slice 1: the application with two own companies and two record types made
 * up here, "Kite" (shared by both, a thing) and "Kite loan". To test what even
 * a malformed approval can do, `goLive` puts such a design live by
 * hand: a copy of the live release with these entries in `partsAway`, its approval
 * with this change, and the switch, and then asks the database as the switch does.
 */
import { createHash, randomUUID } from 'node:crypto';

import type pg from 'pg';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { partsGoLive } from '../../packages/postgres-provider/src/part-rows.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { act, entity, id, life } from './record-follows-fixture.js';
import { seatStaffAccount } from './stock-tracking-owner.js';

export const TIDEWATER: string = COMPANY;
export const HARBOUR = 'd0000000-0000-4000-8000-00000000000b';
export const LENDING = 'made.up:part.lending';
export const KITE = entity('kite');
export const LEND = `${NS}:operation.custom_kite_loan_create`;
export const TAKE_BACK = act('kite_loan', 'take_back');
export const LOANS = `${NS}:query.custom_kite_loan_list`;
export const PLEDGE = id('field', 'kite_loan_pledge');

/** What a design of slice 5 will say of a part that a company can have. */
export const lending = (more: object = {}) => ({
  partId: LENDING,
  label: 'Lending',
  width: 'company',
  acts: [LEND, TAKE_BACK],
  finishes: [TAKE_BACK],
  reads: [LOANS],
  boxes: [
    {
      fieldId: PLEDGE,
      entityId: entity('kite_loan'),
      fill: { kind: 'fixed', value: 'none' },
    },
  ],
  choices: [],
  ...more,
});
/** Two parts that answer the question of the stock engine for one thing. */
export const BATCHES = 'made.up:part.batches';
export const NUMBERS = 'made.up:part.numbers';
export const following = [
  { part: BATCHES, is: 'batch' },
  { part: NUMBERS, is: 'number' },
].map(({ part, is }) => ({
  partId: part,
  label: is,
  width: 'item',
  boxes: [],
  choices: [],
  answers: { question: 'stock.followed', is },
}));

export const nameCompanies = (
  part: string,
  companies: Readonly<Record<string, 'begun' | 'chosen'>>,
) => ({
  kind: 'declareEnginePart',
  part,
  show: true,
  companies: Object.entries(companies).map(([company, state]) => ({
    company,
    state,
  })),
});

type Role =
  | 'north_star_runtime'
  | 'north_star_module_runtime'
  | 'north_star_activation_verifier';
export interface AsWhom {
  readonly principal?: string | null;
  readonly role?: Role;
  readonly isolation?: 'READ COMMITTED' | 'REPEATABLE READ';
  readonly environment?: { tenantId: string; environmentId: string };
  /** Before the role is taken, in the same transaction, as who owns the tables. */
  readonly first?: (client: pg.PoolClient) => Promise<unknown>;
}

export type PartsWorld = Awaited<ReturnType<typeof open>>;
async function open(connection: pg.ClientConfig, pool: pg.Pool, kites: number) {
  const database = String(connection.database);
  const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
  const options = { databaseUrl, tenantSlug: 'part-rows' };
  const runtime = await openComposedApplicationRuntime(options);
  const world = worldOver(runtime, database, databaseUrl, 'part-rows');
  const { service, close } = await openCustomizeService(options);
  const publish = async (change: unknown) => {
    const drafted = await service.draft(change as never, 'visualBuilder');
    if (drafted.status !== 'drafted')
      throw new Error(JSON.stringify(drafted).slice(0, 1_500));
    await service.approve(drafted.patchId);
    const { status } = await service.activate(drafted.patchId);
    if (status !== 'activated') throw new Error(status);
  };
  await publish({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Kite',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addRecordType',
        label: 'Kite loan',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Pledge', type: 'text' },
        ],
      },
      life(
        'kite_loan',
        [{ label: 'Out' }, { label: 'Back' }],
        [{ label: 'Take back', from: 'Out', to: 'Back' }],
      ),
    ],
  });
  const invoke = async (operation: string, input: unknown) => {
    const done = await world.invoke(operation, input as never);
    if (done.outcome !== 'succeeded') throw new Error(JSON.stringify(done));
  };
  await invoke('legal_entity_create', {
    recordId: HARBOUR,
    relations: {},
    values: {
      [`${NS}:field.legal_entity_name`]: 'Harbour Kites',
      [`${NS}:field.legal_entity_code`]: 'HARBOUR',
      [`${NS}:field.legal_entity_is_default`]: false,
      [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
    },
  });
  // Made before any design of this test goes live by hand: the application does not
  // follow it there.
  const made: string[] = [];
  for (let n = 0; n < kites; n += 1) {
    const recordId = randomUUID();
    await invoke('custom_kite_create', {
      recordId,
      relations: {},
      values: { [id('field', 'kite_name')]: `Kite ${String(n)}` },
    });
    made.push(recordId);
  }
  const kite = () => {
    const one = made.pop();
    if (!one) throw new Error('ask for more kites');
    return one;
  };
  const scope = {
    tenantId: runtime.identity.tenantId as string,
    environmentId: runtime.identity.environmentId as string,
  };
  const owner = await seatStaffAccount(pool, scope, 'staff-owner');
  /** The table "Kite" stands in. */
  const { rows } = await pool.query<{ name: string }>(
    'SELECT north_star_internal.part_table($1,$2,$3) AS name',
    [scope.tenantId, scope.environmentId, KITE],
  );
  const kiteTable = `north_star_module.${rows[0]!.name}`;

  /** One transaction as the application opens it. */
  const as = async <T>(
    asked: AsWhom,
    work: (client: pg.PoolClient) => Promise<T>,
  ): Promise<T> => {
    const client = await pool.connect();
    const { tenantId, environmentId } = asked.environment ?? scope;
    try {
      await client.query(
        `BEGIN ISOLATION LEVEL ${asked.isolation ?? 'READ COMMITTED'}`,
      );
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [
          tenantId,
          environmentId,
          asked.principal === undefined ? owner : (asked.principal ?? ''),
        ],
      );
      if (asked.first) {
        await asked.first(client);
        // Somebody else begins and is done meanwhile, as in any real minute.
        await pool.query('SELECT pg_current_xact_id()');
      }
      await client.query(
        `SET LOCAL ROLE ${asked.role ?? 'north_star_runtime'}`,
      );
      const done = await work(client);
      await client.query('COMMIT');
      return done;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };

  /** A copy of a row with these columns in place of its own. */
  const copy = (
    client: pg.PoolClient,
    table: string,
    where: string,
    values: readonly unknown[],
    over: object,
  ) =>
    client.query(
      `INSERT INTO platform.${table} OVERRIDING SYSTEM VALUE
         SELECT (jsonb_populate_record(x,$${String(values.length + 1)}::jsonb)).* FROM platform.${table} x WHERE ${where}`,
      [...values, JSON.stringify(over)],
    );
  interface GoLive {
    /** The entries of `partsAway`; nothing: the design has none. */
    readonly parts?: readonly object[];
    readonly change?: {
      readonly kind: string;
      readonly [more: string]: unknown;
    };
    /** Approved with another text than the one that is kept. */
    readonly altered?: true;
    readonly upgrade?: true;
    /** A release that is there already, instead of a new one. */
    readonly release?: string;
    readonly role?: Role;
    /** After the switch, in its transaction, in place of asking the database. */
    readonly instead?: (client: pg.PoolClient) => Promise<unknown>;
  }
  const goLive = async (asked: GoLive): Promise<string> => {
    const release = asked.release ?? randomUUID();
    const change = asked.change ?? { kind: 'addField' };
    const { rows: now } = await pool.query<{
      release_id: string;
      fence: string;
      revision: string;
      design: string;
      approval: string;
      attempt: string;
    }>(
      `SELECT p.release_id,p.fence::text,r.app_package_revision_id AS revision,convert_from(v.desired_state,'UTF8') AS design,
              s.approval_id AS approval,s.activation_attempt_id AS attempt
         FROM platform.active_release_pointers p JOIN platform.tenant_releases r USING (tenant_id,environment_id,release_id)
         JOIN platform.app_package_revisions v ON v.revision_id=r.app_package_revision_id
         JOIN platform.release_activation_swap_receipts s ON (s.activated_release_id,s.fence)=(p.release_id,p.fence)
        WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
      [scope.tenantId, scope.environmentId],
    );
    const live = now[0]!;
    await as(
      {
        role: asked.role ?? 'north_star_runtime',
        first: async (client) => {
          // The rows of a release hang together in ways this has no use for.
          await client.query("SET LOCAL session_replication_role='replica'");
          if (!asked.release) {
            const revision = randomUUID();
            const { partsAway: _was, ...design } = JSON.parse(
              live.design,
            ) as Record<string, unknown>;
            void _was;
            const state = Buffer.from(
              JSON.stringify(
                asked.parts ? { ...design, partsAway: asked.parts } : design,
              ),
            );
            await copy(
              client,
              'app_package_revisions',
              'x.revision_id=$1',
              [live.revision],
              {
                revision_id: revision,
                parent_revision_id: live.revision,
                desired_state: `\\x${state.toString('hex')}`,
              },
            );
            await copy(
              client,
              'tenant_releases',
              'x.release_id=$1',
              [live.release_id],
              {
                release_id: release,
                app_package_revision_id: revision,
                verification_evidence_id: randomUUID(),
              },
            );
            for (const links of [
              'tenant_release_projection_links',
              'tenant_release_chunk_links',
            ])
              await copy(client, links, 'x.release_id=$1', [live.release_id], {
                release_id: release,
              });
          }
          // Supply the same count the owner saw, unless this test already
          // brought one from before a concurrent write.
          const reviewed = async (
            one: Record<string, unknown>,
          ): Promise<Record<string, unknown>> => {
            if (one.kind === 'changeSet' && Array.isArray(one.patches)) {
              const patches: Record<string, unknown>[] = [];
              for (const item of one.patches)
                patches.push(await reviewed(item));
              return { ...one, patches };
            }
            if (
              one.kind !== 'declareEnginePart' ||
              !one.companies ||
              one.writes
            )
              return one;
            const part = asked.parts?.find(
              (entry) => 'partId' in entry && entry.partId === one.part,
            );
            const source = part && 'open' in part ? part.open : null;
            const { rows: checked } = await client.query<{ review: string }>(
              "SELECT north_star_internal.part_company_review($1,$2,$3,$4,$5)->>'review' AS review",
              [
                scope.tenantId,
                scope.environmentId,
                live.release_id,
                one.part,
                source,
              ],
            );
            return { ...one, writes: { companyReview: checked[0]!.review } };
          };
          const bytes = Buffer.from(JSON.stringify(await reviewed(change)));
          const patch = randomUUID();
          await copy(
            client,
            'customization_patches',
            'x.patch_id=(SELECT y.patch_id FROM platform.customization_patches y ORDER BY y.created_at LIMIT 1)',
            [],
            {
              patch_id: patch,
              patch_kind: change.kind,
              payload: `\\x${bytes.toString('hex')}`,
              payload_digest: createHash('sha256').update(bytes).digest('hex'),
              resulting_release_id: release,
              resulting_revision_id: randomUUID(),
            },
          );
          const approval = randomUUID();
          const attempt = randomUUID();
          await copy(
            client,
            'release_approvals',
            'x.approval_id=$1',
            [live.approval],
            {
              approval_id: approval,
              activation_attempt_id: attempt,
              target_release_id: release,
              approving_human_id: owner,
              customization_upgrade_id: asked.upgrade ? randomUUID() : null,
              approved_changes: [
                {
                  patch,
                  digest: createHash('sha256')
                    .update(asked.altered ? 'another' : bytes)
                    .digest('hex'),
                },
              ],
            },
          );
          await client.query("SET LOCAL session_replication_role='origin'");
          await client.query(
            'ALTER TABLE platform.active_release_pointers DISABLE TRIGGER USER',
          );
          await client.query(
            `UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1 WHERE (tenant_id,environment_id)=($1,$2)`,
            [scope.tenantId, scope.environmentId, release],
          );
          await client.query(
            'ALTER TABLE platform.active_release_pointers ENABLE TRIGGER USER',
          );
          await client.query("SET LOCAL session_replication_role='replica'");
          await copy(
            client,
            'release_activation_swap_receipts',
            'x.activation_attempt_id=$1',
            [live.attempt],
            {
              activation_attempt_id: attempt,
              swap_receipt_id: randomUUID(),
              history_id: randomUUID(),
              outbox_id: randomUUID(),
              approval_id: approval,
              previous_release_id: live.release_id,
              activated_release_id: release,
              fence: Number(live.fence) + 1,
            },
          );
          await client.query("SET LOCAL session_replication_role='origin'");
        },
      },
      (client) => (asked.instead ?? partsGoLive)(client),
    );
    return release;
  };
  /** What was written for these two companies; the application has more. */
  const written = async (part?: string) =>
    (
      await pool.query<{ row: string }>(
        `SELECT concat_ws(' ',CASE company_id WHEN $1 THEN 'Tidewater' WHEN $2 THEN 'Harbour' END,part,state,door) AS row
           FROM platform.part_rows WHERE company_id IN ($1,$2) AND ($3::text IS NULL OR part=$3) ORDER BY change_no`,
        [TIDEWATER, HARBOUR, part ?? null],
      )
    ).rows.map(({ row }) => row);
  return {
    ...{ runtime, world, service, pool, connection, scope, owner, kiteTable },
    ...{ as, goLive, kite, publish, written, invoke },
    close: async () => {
      await close();
      await runtime.close();
    },
  };
}

export const partsWorld = (
  name: string,
  work: (world: PartsWorld) => Promise<void>,
  kites = 0,
) =>
  withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const world = await open(connection, pool, kites);
      try {
        await work(world);
      } finally {
        await world.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
