/**
 * OUTSIDE-1, E: the made-up shop with rules for how long something is kept: jobs
 * with stages, lines and files, machines without stages, places that all
 * companies share, and records with a history as the application leaves it. The
 * tables of the types are real; notes, yeses, holds and nights go through the
 * product's own functions and logins. The moment of a night alone is given by
 * the test, by the function no login may run.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

import pg from 'pg';

import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import { recordErasingSettings } from '../../apps/api/src/staff-erasing.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import {
  ERASING_DECISION,
  writeErasingNotes,
  type ErasingListed,
  type ErasingNews,
  type ErasingOfRecord,
  type ErasingPreview,
  type ErasingShown,
} from '../../packages/postgres-provider/src/erasing.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { doorWorld, outcomeOf, type Json } from './outside-door-world.js';
import { jobStage, SITE } from './outside-fixture.js';
import { shopWith } from './outside-visitor-world.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  relation,
  TASK,
} from './role-reads-fixture.js';
import {
  decisionDesk,
  giveRole,
  personContext,
  type SignedInOwner,
} from './standing-authority.js';

export { entity, field, JOB, MACHINE, outcomeOf, TASK, type Json };
export const PLACE = 'custom_places';
export const NAME = field(`${JOB}_name`);
export const PHONE = field(`${JOB}_phone`);
export const WANTED = field(`${JOB}_wanted_on`);
export const WHAT = field(`${TASK}_what`);
export const REMARK = field(`${MACHINE}_remark`);
export const KEPT_FOR = field(`${PLACE}_kept_for`);
export const STAGE = `northstar.app:derived_state_field.machine.${JOB}`;

const files = (label: string) =>
  documentFieldMembers(entity(JOB), label, {
    maxCount: 1,
    accepted: 'images',
  }) as unknown as readonly { fieldId: string; categoryId?: string }[];
const PAPER_MEMBERS = files('Identity paper');
const PHOTO_MEMBERS = files('Photo');
/** Ticked as no proof for the books, and not ticked. */
export const PAPER = PAPER_MEMBERS[0]!.fieldId;
export const PHOTO = PHOTO_MEMBERS[0]!.fieldId;
const categories = new Map(
  [PAPER_MEMBERS, PHOTO_MEMBERS].map((one) => [
    one[0]!.fieldId,
    one[1]!.categoryId!,
  ]),
);

type Step = Parameters<typeof shopWith>[number];
const add = (of: string, label: string, type: string): Step => ({
  kind: 'addField',
  entity: entity(of),
  field: { label, type },
});
const BASE: readonly Step[] = [
  add(JOB, 'Phone', 'text'),
  add(JOB, 'Wanted on', 'date'),
  { kind: 'changeSet', patches: [...PAPER_MEMBERS, ...PHOTO_MEMBERS] },
  {
    kind: 'addRecordType',
    label: 'Places',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Kept for', type: 'text' },
    ],
  },
];
/** What a rule for jobs says, but for what `change` says otherwise. */
export const jobRule = (change: Json = {}) => ({
  kind: 'declareErasing',
  entity: entity(JOB),
  title: 'Old jobs',
  parts: [
    `field ${PHONE}`,
    `line ${relation(`${TASK}_parent`)}>${WHAT}`,
    `files ${PAPER}`,
    `files ${PHOTO}`,
  ],
  noProof: [`files ${PAPER}`],
  after: `stage ${DONE}`,
  days: '30',
  stages: [DONE],
  ...change,
});
export const DONE = 'northstar.app:state.custom_jobs_done';
export const OPEN = 'northstar.app:state.custom_jobs_open';
export const RULES = {
  jobs: 'northstar.app:erasing.custom_old_jobs',
  dates: 'northstar.app:erasing.custom_after_the_day',
  machines: 'northstar.app:erasing.custom_old_machines',
  places: 'northstar.app:erasing.custom_old_places',
} as const;
const all: readonly Step[] = [
  ...BASE,
  jobRule(),
  jobRule({
    title: 'After the day',
    parts: [`field ${PHONE}`],
    noProof: [],
    after: `date ${WANTED}`,
    stages: ['every'],
  }),
  {
    kind: 'declareErasing',
    entity: entity(MACHINE),
    title: 'Old machines',
    parts: [`field ${REMARK}`],
    after: 'changed',
    days: '10',
  },
  {
    kind: 'declareErasing',
    entity: entity(PLACE),
    title: 'Old places',
    parts: [`field ${KEPT_FOR}`],
    after: 'made',
    days: '10',
  },
];
export const SHOP_CHANGES = all;
export const erasingShop = shopWith(...all);
/** The same shop with a type, a field and a second kind of line that it did not
 * have before, so that going back to the shop above leaves them behind. */
export const laterShop = shopWith(
  ...all,
  add(JOB, 'Nickname', 'text'),
  {
    kind: 'addRecordType',
    label: 'Boxes',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLineTable',
    entity: entity(JOB),
    label: 'Extra work',
    fields: [{ label: 'What else', type: 'text', required: true }],
  },
);
export const NICKNAME = field(`${JOB}_nickname`);
export const BOX = 'custom_boxes';
/** Lines of a job that were made later. */
export const EXTRA = `${JOB}_extra_work`;
export const WHAT_ELSE = field(`${EXTRA}_what_else`);
assert.equal(jobStage(erasingShop.design, 'Done'), DONE);

/** Another version of the shop, for what a design does to a signed rule. */
export const shopThat = (...more: readonly Step[]) => shopWith(...all, ...more);

interface Stored {
  readonly entityId: string;
  readonly physicalTableName: string;
  readonly legalEntity?: unknown;
  readonly columns: readonly {
    readonly canonicalFieldId: string;
    readonly physicalName: string;
    readonly postgresqlType: string;
  }[];
  readonly foldedColumns: readonly { readonly physicalName: string }[];
}
const storedIn = (storage: Json, local: string) =>
  (storage.entities as Stored[]).find((one) => one.entityId === entity(local))!;
const linkColumn = (storage: Json, relationId: string) =>
  (
    storage.relations as {
      relationId: string;
      relationColumn: { physicalName: string };
    }[]
  ).find((one) => one.relationId === relationId)!.relationColumn.physicalName;

/** These tables as the storage step makes them, with the columns of the later
 * shop: tables are shared by all tenants, and nothing is ever dropped. */
export async function makeErasingTables(admin: pg.Pool | pg.PoolClient) {
  const { storage } = laterShop;
  for (const local of [JOB, TASK, MACHINE, PLACE, BOX, EXTRA]) {
    const one = storedIn(storage, local);
    const links = (
      storage.relations as {
        sourceEntityId: string;
        relationColumn: { physicalName: string };
      }[]
    )
      .filter(({ sourceEntityId }) => sourceEntityId === one.entityId)
      .map(({ relationColumn }) => relationColumn.physicalName);
    const table = `north_star_module."${one.physicalTableName}"`;
    await admin.query(
      `SET ROLE north_star_module_materializer;
       CREATE TABLE ${table} (tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
         ${one.legalEntity ? 'legal_entity_id uuid NOT NULL,' : ''} record_id uuid NOT NULL, revision bigint NOT NULL DEFAULT 1, archived_at timestamptz,
         ${[
           ...one.columns.map((c) => `"${c.physicalName}" ${c.postgresqlType}`),
           ...one.foldedColumns.map((c) => `"${c.physicalName}" text`),
           ...links.map((name) => `"${name}" uuid`),
         ].join(', ')},
         PRIMARY KEY (tenant_id, environment_id, record_id));
       ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
       ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;
       RESET ROLE`,
    );
  }
}

const DAY = 86_400_000;
export const daysFrom = (at: Date, days: number) =>
  new Date(at.getTime() + days * DAY);

export async function erasingWorld(admin: pg.Pool, connection: pg.PoolConfig) {
  const w = await doorWorld(admin, connection, erasingShop);
  const at = [w.scope.tenantId, w.scope.environmentId];
  const worker = new pg.Pool({
    ...connection,
    user: 'north_star_workflow_worker',
    max: 2,
  });
  worker.on('error', () => undefined);
  // The companies' own table of the shop above has no names yet.
  const master = (erasingShop.storage.entities as Json[]).find(
    (one) => one.legalEntityMaster,
  )!;
  const nameColumn = (
    (master.legalEntityMaster as Json).fieldColumns as Record<string, string>
  ).name!;
  const companies = `north_star_module."${String(master.physicalTableName)}"`;
  await admin.query(
    `ALTER TABLE ${companies} ADD COLUMN IF NOT EXISTS "${nameColumn}" text`,
  );
  await admin.query(
    `UPDATE ${companies} SET "${nameColumn}" = CASE record_id WHEN $1 THEN 'West Yard' ELSE 'East Yard' END WHERE record_id IN ($1, $2)`,
    [w.west, w.east],
  );
  const word = (opened: boolean) =>
    recordStaffKinds(admin, w.scope, opened, {
      kinds: ['eraseRules'],
      ruling: 'test ruling: the owner on eraseRules',
    });
  const settings = (place: string, backupDays = 35) =>
    recordErasingSettings(admin, w.scope, { backupDays, place });
  const note = async () =>
    writeErasingNotes(
      w.verifier,
      w.runtime,
      await personContext(w.scope, w.ana.principalId),
    );
  /** A design goes live and is noted. */
  const goLive = async (
    shop: { readonly design: Json; readonly storage: Json } = erasingShop,
  ) => {
    await w.live(shop.design, { kept: shop.storage });
    assert.equal(await note(), 1);
  };
  const ask = <T>(
    who: SignedInOwner,
    does: string,
    ...values: readonly unknown[]
  ) =>
    withTrustedRequestTransaction(
      w.runtime,
      who.context,
      async (client) =>
        (
          await client.query<{ answer: T }>(
            `SELECT platform.erasing_${does}(${values.map((_, n) => `$${String(n + 1)}`).join(',')}) AS answer`,
            [...values],
          )
        ).rows[0]!.answer,
    );

  /** The row a change of a record leaves in the history. */
  const told = async (
    local: string,
    id: string,
    revision: number,
    when: Date,
    changes: Readonly<Record<string, unknown>> = {},
  ) => {
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      await client.query(
        `INSERT INTO platform.trust_business_change_documents(tenant_id,environment_id,change_document_id,document_version,invocation_id,
           request_id,action_id,correlation_id,release_id,release_content_hash,record_type,record_id,revision,changes,
           execution_principal_kind,execution_principal_id,domain_event_id,outbox_id,recorded_at)
         VALUES ($1,$2,gen_random_uuid(),'northstar.business-change-document/v1',gen_random_uuid(),gen_random_uuid(),'t',gen_random_uuid(),
           gen_random_uuid(),repeat('0',64),$3,$4,$5,$6,'HUMAN',gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$7)`,
        [
          ...at,
          entity(local),
          id,
          revision,
          JSON.stringify(
            Object.entries(changes).map(([fieldId, value]) => ({
              fieldId,
              classification: 'INTERNAL',
              oldState: { state: 'ABSENT' },
              newState: { state: 'VALUE', representation: 'VALUE', value },
            })),
          ),
          when,
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const columnOf = (local: string, fieldId: string) => {
    const found = storedIn(laterShop.storage, local).columns.find(
      (one) => one.canonicalFieldId === fieldId,
    );
    assert.ok(found, fieldId);
    return found.physicalName;
  };
  /** A record, with the change that made it. */
  const make = async (
    local: string,
    values: Readonly<Record<string, unknown>>,
    when: Date,
    {
      company = w.west as string,
      parent = undefined as string | undefined,
    } = {},
  ) => {
    const one = storedIn(laterShop.storage, local);
    const id = randomUUID();
    const names = [
      'tenant_id',
      'environment_id',
      'record_id',
      ...(one.legalEntity ? ['legal_entity_id'] : []),
      ...(parent
        ? [`"${linkColumn(laterShop.storage, relation(`${local}_parent`))}"`]
        : []),
      ...Object.keys(values).map((key) => `"${columnOf(local, key)}"`),
    ];
    const given = [
      ...at,
      id,
      ...(one.legalEntity ? [company] : []),
      ...(parent ? [parent] : []),
      ...Object.values(values),
    ];
    await admin.query(
      `INSERT INTO north_star_module."${one.physicalTableName}" (${names.join(', ')}) VALUES (${given.map((_, n) => `$${String(n + 1)}`).join(', ')})`,
      given,
    );
    await told(local, id, 1, when, values);
    return id;
  };
  /** A change as the application makes one; `quiet`: without its document. */
  const change = async (
    local: string,
    id: string,
    values: Readonly<Record<string, unknown>>,
    when: Date,
    { quiet = false } = {},
  ) => {
    const { rows } = await admin.query<{ revision: string }>(
      `UPDATE north_star_module."${storedIn(laterShop.storage, local).physicalTableName}" SET revision = revision + 1${Object.keys(
        values,
      )
        .map((key, n) => `, "${columnOf(local, key)}" = $${String(n + 2)}`)
        .join('')} WHERE record_id = $1 RETURNING revision`,
      [id, ...Object.values(values)],
    );
    assert.equal(rows.length, 1);
    if (!quiet) await told(local, id, Number(rows[0]!.revision), when, values);
  };
  /** A job that came into the stage “Done” then. */
  const doneJob = (
    when: Date,
    values: Readonly<Record<string, unknown>> = {},
    company?: string,
  ) =>
    make(
      JOB,
      { [NAME]: 'Roof', [PHONE]: '555 0101', [STAGE]: DONE, ...values },
      when,
      company ? { company } : {},
    );
  const file = async (record: string, fieldId: string, generated = false) => {
    const bytes = Buffer.from(randomUUID());
    const digest = createHash('sha256').update(bytes).digest('hex');
    const version = randomUUID();
    await admin.query(
      `INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
       VALUES ($1, $2, $3, $4, 'image/png', $5)`,
      [...at, w.west, digest, bytes],
    );
    await admin.query(
      `INSERT INTO platform.document_versions (tenant_id, environment_id, link_id, version_id, upload_id, owner_scope, digest, entity_id,
         record_id, record_revision, field_id, category_id, retention_class, file_name, actor_id, release_id, scan_policy_version, generated_source)
       SELECT $1, $2, gen_random_uuid(), $3, gen_random_uuid(), $4, $5, $6, $7, 1, $8, $9, 'northstar.documents:retention.manual',
         'paper.png', $10, p.release_id, 'fixture/v1', $11
         FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = ($1, $2)`,
      [
        ...at,
        version,
        w.west,
        digest,
        entity(JOB),
        record,
        generated ? null : fieldId,
        generated ? null : categories.get(fieldId),
        w.ana.principalId,
        generated ? '{"kind":"test"}' : null,
      ],
    );
    return version;
  };
  /** A row of an engine that names records, without the rows it hangs on. */
  const engineRow = async (
    table: string,
    values: Readonly<Record<string, unknown>>,
  ) => {
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      const given = { tenant_id: at[0], environment_id: at[1], ...values };
      const { rows } = await client.query<{ name: string; kind: string }>(
        `SELECT a.attname AS name, format_type(a.atttypid, NULL) AS kind FROM pg_attribute a
          WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attnotnull AND NOT a.atthasdef AND a.attidentity = '' AND a.attgenerated = ''`,
        [`platform.${table}`],
      );
      const filler: Record<string, unknown> = {
        uuid: randomUUID(),
        jsonb: '{}',
        text: 'x',
        date: '2026-01-01',
        boolean: false,
        bytea: Buffer.alloc(32),
        'timestamp with time zone': new Date(),
        'platform.booking_interval': '[2026-01-01,2026-01-02)',
      };
      const full: Record<string, unknown> = {
        ...Object.fromEntries(
          rows
            .filter(({ name }) => !(name in given))
            .map(({ name, kind }) => [name, filler[kind] ?? 1]),
        ),
        ...given,
      };
      const checks = await client.query<{ name: string }>(
        `SELECT conname AS name FROM pg_constraint WHERE conrelid = $1::regclass AND contype = 'c'`,
        [`platform.${table}`],
      );
      // Only what the row says of the record is of interest here.
      for (const { name } of checks.rows)
        await client.query(
          `ALTER TABLE platform.${table} DROP CONSTRAINT "${name}"`,
        );
      await client.query(
        `INSERT INTO platform.${table} (${Object.keys(full)
          .map((one) => `"${one}"`)
          .join(', ')}) OVERRIDING SYSTEM VALUE VALUES (${Object.keys(full)
          .map((_, n) => `$${String(n + 1)}`)
          .join(', ')})`,
        Object.values(full),
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };

  const desk = decisionDesk(connection, w.scope, {
    kind: ERASING_DECISION,
    outcome: 'sign',
  });
  const prepare = (
    who = w.ana,
    rule: string = RULES.jobs,
    companies: readonly string[] = [w.west],
    old: readonly string[] = [],
  ) => ask<string>(who, 'rule_prepare', rule, companies, old);
  const ruleRow = async (id: string) =>
    (
      await admin.query<{
        state: string;
        stop_reason: string | null;
        stop_said: string | null;
        waits: boolean;
        holds_now: Json | null;
        at_yes: number;
        departures: unknown[] | null;
        company_id: string;
      }>('SELECT * FROM platform.erasing_rules WHERE rule_id=$1', [id])
    ).rows[0]!;
  const sign = async (who: SignedInOwner, id: string) =>
    desk.sign(who, (await ruleRow(id)).company_id, id);
  /** A rule that both owners signed. */
  const holds = async (
    rule: string = RULES.jobs,
    companies: readonly string[] = [w.west],
    old: readonly string[] = [],
  ) => {
    const id = await prepare(w.ana, rule, companies, old);
    await sign(w.ana, id);
    await sign(w.ben, id);
    assert.equal((await ruleRow(id)).state, 'live');
    return id;
  };
  const night = async (when: Date) =>
    (
      await admin.query<{ went: string }>(
        'SELECT north_star_internal.erasing_night_at($1,$2,$3) AS went',
        [...at, when],
      )
    ).rows[0]!.went;
  /** So many nights, one a day from then; answers the day after the last. */
  const nights = async (from: Date, count: number) => {
    for (let n = 0; n < count; n += 1)
      assert.equal(await night(daysFrom(from, n)), 'ran');
    return daysFrom(from, count);
  };
  const row = async (rule: string, item: string) =>
    (
      await admin.query<{
        nights: number;
        waits: string | null;
        rests: string | null;
        ready: boolean;
      }>(
        'SELECT nights, waits, rests, ready_on IS NOT NULL AS ready FROM platform.erasing_list WHERE rule_id=$1 AND item_id=$2',
        [rule, item],
      )
    ).rows[0];
  /** A person who may read jobs unless `blind`, and press "Do not erase" where `may`. */
  const clerk = async (
    who: SignedInOwner,
    may: boolean,
    company = w.west,
    blind = false,
    types: readonly string[] = [JOB],
  ) => {
    const key = `clerk-${randomUUID()}`;
    await admin.query(
      `WITH r AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,gen_random_uuid(),$3) RETURNING role_id)
       INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT $1,$2,r.role_id,g->>0,g->>1 FROM r, jsonb_array_elements($4) g`,
      [
        ...at,
        key,
        JSON.stringify([
          ...(blind
            ? []
            : types.map((one) => [
                `northstar.app:permission.${one}_read`,
                entity(one),
              ])),
          ...(may
            ? [
                [
                  'northstar.erasing:permission.hold',
                  'northstar.erasing:resource.records',
                ],
              ]
            : []),
        ]),
      ],
    );
    await giveRole(admin, w.scope, who.principalId, key, company);
  };
  return {
    ...w,
    word,
    workerPool: worker,
    settings,
    note,
    goLive,
    ask,
    told,
    make,
    change,
    doneJob,
    file,
    engineRow,
    eraseDesk: desk,
    prepare,
    sign,
    holds,
    ruleRow,
    night,
    nights,
    row,
    clerk,
    preview: (who = w.ana, rule: string = RULES.jobs, companies = [w.west]) =>
      ask<ErasingPreview>(who, 'preview', rule, companies),
    shownRule: (who = w.ana, rule: string = RULES.jobs) =>
      ask<ErasingShown | null>(who, 'shown', rule),
    hold: (
      who: SignedInOwner,
      record: string | null,
      why = 'A quarrel',
      of = JOB,
    ) => ask<string>(who, 'hold', entity(of), record, why),
    holdOff: (who: SignedInOwner, hold: string, why = 'Settled') =>
      ask<null>(who, 'hold_off', hold, why),
    stop: (who: SignedInOwner, rule: string) =>
      ask<boolean>(who, 'rule_stop', rule),
    news: (who = w.ana) => ask<ErasingNews | null>(who, 'news'),
    ofRecord: (who: SignedInOwner, record: string, of = JOB) =>
      ask<ErasingOfRecord | null>(who, 'of_record', entity(of), record),
    held: (
      who: SignedInOwner,
      record: string,
      version: string | null = null,
      of = JOB,
    ) => ask<string | null>(who, 'held', entity(of), record, version),
    listed: (
      who: SignedInOwner,
      company: string | null = null,
      page: { skip?: number; most?: number; rule?: string } = {},
    ) =>
      withTrustedRequestTransaction(
        w.runtime,
        who.context,
        async (client) =>
          (
            await client.query<ErasingListed>(
              'SELECT * FROM platform.erasing_listed($1,$2,$3,$4)',
              [
                company,
                page.rule ?? null,
                page.skip ?? null,
                page.most ?? null,
              ],
            )
          ).rows,
      ),
    end: async () => {
      await Promise.all([worker.end(), desk.close()]);
      await w.end();
    },
  };
}
export type ErasingWorld = Awaited<ReturnType<typeof erasingWorld>>;
export { SITE };
