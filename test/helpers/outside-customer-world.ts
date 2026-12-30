/**
 * OUTSIDE-1, the customer: a made-up shop whose customers are "Households", a
 * kind that all companies share, or "Crews", a kind of one company each. Jobs
 * name one of each; machines can name two households, an owner and a keeper; a
 * task names who asked for it and who pays, two households, a machine and a
 * place, a kind that names no customer. With the customer's own login, and people who were let in.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import pg from 'pg';

import { SIZE, type Json } from './outside-door-world.js';
import { jobStage, onTheSite, SITE, viewIdOf } from './outside-fixture.js';
import type { OneRecord, Part } from './outside-lines-world.js';
import {
  makeRecordTables,
  shopWith,
  STAGE,
  visitorWorld,
} from './outside-visitor-world.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  relation,
  TASK,
} from './role-reads-fixture.js';

export const HOUSE = 'custom_households';
export const CREW = 'custom_crews';
export const PLACE = 'custom_places';
export const HOUSE_NAME = field(`${HOUSE}_name`);
export const CREW_NAME = field(`${CREW}_name`);
export const PLACE_NAME = field(`${PLACE}_name`);
export const NAME = field(`${MACHINE}_name`);
export const JOB_NAME = field(`${JOB}_name`);
export const WHAT = field(`${TASK}_what`);
export const RATE = field(`${TASK}_rate`);
export const NUMBER = field(`${TASK}_line_number`);
export const FOR = relation(`${JOB}_household`);
export const BY_CREW = relation(`${JOB}_crew`);
export const WITH = relation(`${JOB}_machine`);
export const OWNER = relation(`${MACHINE}_owner`);
export const KEEPER = relation(`${MACHINE}_keeper`);
export const PARENT = relation(`${TASK}_parent`);
export const USED = relation(`${TASK}_used_machine`);
export const WHERE = relation(`${TASK}_place`);
export const ASKED = relation(`${TASK}_asked_by`);
export const PAID = relation(`${TASK}_paid_by`);

const type = (label: string, owned: boolean) => ({
  kind: 'addRecordType',
  label,
  ...(owned && { companyOwnership: 'entityOwned' }),
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const link = (of: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(of),
  label,
  target: entity(to),
  required: false,
});
const view = (local: string, title: string, ownBy: string, more: Json) => ({
  kind: 'declareOutsideView',
  entity: entity(local),
  audience: 'customer',
  title,
  ownBy,
  ...more,
});
export const CHANGES_FOR_CUSTOMERS: Parameters<typeof shopWith> = [
  onTheSite,
  {
    kind: 'addField',
    entity: entity(MACHINE),
    field: { label: 'Size', type: 'choice', options: ['Small', 'Large'] },
  },
  type('Households', false),
  type('Crews', true),
  type('Places', false),
  link(JOB, 'Household', HOUSE),
  link(JOB, 'Crew', CREW),
  link(MACHINE, 'Owner', HOUSE),
  link(MACHINE, 'Keeper', HOUSE),
  link(TASK, 'Used machine', MACHINE),
  link(TASK, 'Place', PLACE),
  link(TASK, 'Asked by', HOUSE),
  link(TASK, 'Paid by', HOUSE),
  (now: Json) =>
    view(JOB, 'Your jobs', FOR, {
      stages: [jobStage(now, 'Done')],
      fields: [JOB_NAME, `${FOR}>${HOUSE_NAME}`, `${WITH}>${NAME}`],
      lines: [
        WHAT,
        RATE,
        `${USED}>${NAME}`,
        `${WHERE}>${PLACE_NAME}`,
        `${ASKED}>${HOUSE_NAME}`,
      ],
    }),
  // Neither a stage nor a yes: whose they are says all.
  view(MACHINE, 'Your machines', OWNER, {
    fields: [NAME, SIZE, `${KEEPER}>${HOUSE_NAME}`],
  }),
  view(MACHINE, 'Your machines on the site', OWNER, {
    fields: [NAME],
    onlyWhen: SITE,
  }),
  {
    kind: 'declareOutsideView',
    entity: entity(MACHINE),
    audience: 'everyone',
    title: 'What we rent',
    onlyWhen: SITE,
    fields: [NAME],
  },
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'Our machines',
    parts: [`cards ${viewIdOf(now, 'What we rent')}`],
  }),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'customer',
    title: 'Your account',
    parts: ['Your jobs', 'Your machines', 'Your machines on the site'].map(
      (title) => `table ${viewIdOf(now, title)}`,
    ),
  }),
];
export const customerShop = shopWith(...CHANGES_FOR_CUSTOMERS);
const viewNamed = (title: string) => viewIdOf(customerShop.design, title);
export const JOBS = viewNamed('Your jobs');
export const MACHINES = viewNamed('Your machines');
export const ON_SITE = viewNamed('Your machines on the site');
export const FOR_ALL = viewNamed('What we rent');
export const DONE = jobStage(customerShop.design, 'Done');
export const OPEN = jobStage(customerShop.design, 'Open');
/** The same shop, whose customers are the crews of one company: only jobs. */
export const crewDesign = (): Json => {
  const copy = structuredClone(customerShop.design);
  copy.outsideViews = (copy.outsideViews as Json[]).filter(
    ({ title }) => !String(title).startsWith('Your machines'),
  );
  const jobs = (copy.outsideViews as Json[]).find(
    ({ title }) => title === 'Your jobs',
  )!;
  jobs.audience = { kind: 'customer', relationId: BY_CREW };
  jobs.parts = (jobs.parts as Json[]).filter(({ kind }) => kind === 'field');
  for (const page of copy.outsidePages as Json[])
    if (page.audience === 'customer')
      page.parts = (page.parts as Json[]).filter(
        ({ viewId }) => viewId === JOBS,
      );
  return copy;
};
/** The same shop, where no list says who the households are: what is shown of
 * them is taken off, and what else could name one stays. */
export const noListDesign = (): Json => {
  const copy = structuredClone(customerShop.design);
  for (const query of copy.queries as Json[])
    if ((query.sourceEntity as Json).targetId === entity(HOUSE))
      if (query.queryType === 'list') query.lifecycle = 'retired';
  const named = new Set([FOR, KEEPER, ASKED]);
  const kept = (parts: unknown) =>
    (parts as Json[]).filter(
      (one) => one.kind !== 'linked' || !named.has(String(one.relationId)),
    );
  for (const one of copy.outsideViews as Json[])
    one.parts = kept(one.parts).map((part) =>
      part.kind === 'lines' ? { ...part, parts: kept(part.parts) } : part,
    );
  return copy;
};

type Stored = NonNullable<Parameters<typeof makeRecordTables>[1]>;
const TYPES = [HOUSE, CREW, PLACE, MACHINE, JOB, TASK];
/** Where this shop, or one with more, keeps its records. */
export const storedIn = ({ storage }: Pick<typeof customerShop, 'storage'>) => {
  const table = (local: string) =>
    (storage.entities as Stored).find((one) => one.entityId === entity(local))!;
  /** The column of a field, or of a link. */
  const column = (local: string, id: string): string => {
    const found =
      table(local).columns.find((one) => one.canonicalFieldId === id)
        ?.physicalName ??
      (
        storage.relations as {
          relationId: string;
          relationColumn: { physicalName: string };
        }[]
      ).find((one) => one.relationId === id)?.relationColumn.physicalName;
    assert.ok(found, id);
    return found;
  };
  return { table, column };
};
export const { table, column } = storedIn(customerShop);
export const makeCustomerTables = (
  admin: pg.Pool | pg.PoolClient,
  made: Pick<typeof customerShop, 'storage'> = customerShop,
) => makeRecordTables(admin, TYPES.map(storedIn(made).table));

export const NONE = 'not available';
export const words = (fields: readonly Part[] = []) =>
  Object.fromEntries(
    fields.map((one) => [one.label, one.notAvailable ? NONE : one.value]),
  );

type Values = Readonly<Record<string, unknown>>;
interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
}
interface At {
  readonly company?: string;
  readonly scope?: Scope;
}
/** Somebody with an account and a passkey, and what they were let in for. */
export interface Person {
  readonly account: string;
  readonly company: string;
  readonly credential: string;
}

export async function customerWorld(
  admin: pg.Pool,
  connection: pg.PoolConfig,
  design: Json = customerShop.design,
  /** Of a shop with more than the one above. */
  storage: Json = customerShop.storage,
) {
  const { table, column } = storedIn({ storage });
  const w = await visitorWorld(admin, connection, { design, storage });
  const customer = new pg.Pool({
    ...connection,
    user: 'north_star_customer',
    max: 2,
  });
  customer.on('error', () => undefined);
  const at = [w.scope.tenantId, w.scope.environmentId];
  const add = async (
    local: string,
    values: Values,
    { company = w.west, scope = w.scope }: At = {},
  ) => {
    const id = randomUUID();
    const owned = Boolean(table(local).legalEntity);
    const names = [
      'tenant_id',
      'environment_id',
      'record_id',
      ...(owned ? ['legal_entity_id'] : []),
      ...Object.keys(values).map((one) => `"${column(local, one)}"`),
    ];
    const given = [
      scope.tenantId,
      scope.environmentId,
      id,
      ...(owned ? [company] : []),
      ...Object.values(values),
    ];
    await admin.query(
      `INSERT INTO north_star_module."${table(local).physicalTableName}" (${names.join(', ')})
       VALUES (${given.map((_, n) => `$${String(n + 1)}`).join(', ')})`,
      given,
    );
    return id;
  };
  const inOne = async (work: (client: pg.PoolClient) => Promise<unknown>) => {
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await work(client);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const set = async (
    local: string,
    id: string,
    sql: string,
    on: pg.Pool | pg.PoolClient = admin,
  ) => {
    const { rowCount } = await on.query(
      `UPDATE north_star_module."${table(local).physicalTableName}" SET ${sql} WHERE record_id=$1`,
      [id],
    );
    assert.equal(rowCount, 1);
  };
  /** Writes as the application leaves them, in one transaction: each with its
   * change document. The rows a document hangs on are left out. */
  const together = async (
    work: (
      write: (local: string, id: string, sql: string) => Promise<void>,
      client: pg.PoolClient,
    ) => Promise<unknown>,
  ) => {
    const documents = 'ALTER TABLE platform.trust_business_change_documents';
    await admin.query(
      `${documents} ENABLE ALWAYS TRIGGER outside_access_lapsed`,
    );
    try {
      await inOne((client) =>
        work(async (local, id, sql) => {
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            `INSERT INTO platform.trust_business_change_documents(tenant_id,environment_id,change_document_id,document_version,invocation_id,
             request_id,action_id,correlation_id,release_id,release_content_hash,record_type,record_id,revision,changes,
             execution_principal_kind,execution_principal_id,domain_event_id,outbox_id)
           VALUES ($1,$2,gen_random_uuid(),'northstar.business-change-document/v1',gen_random_uuid(),gen_random_uuid(),'t',gen_random_uuid(),
             gen_random_uuid(),repeat('0',64),'t',$3,2,'[{"fieldId":"t"}]','HUMAN',gen_random_uuid(),gen_random_uuid(),gen_random_uuid())`,
            [...at, id],
          );
          await client.query('SET LOCAL session_replication_role = origin');
          await set(local, id, sql, client);
        }, client),
      );
    } finally {
      await admin.query(`${documents} ENABLE TRIGGER outside_access_lapsed`);
    }
  };
  const written = (local: string, id: string, sql: string) =>
    together((write) => write(local, id, sql));

  const passkey = async (account: string) => {
    const credential = randomBytes(16).toString('base64url');
    await admin.query(
      `INSERT INTO platform.contact_credentials
       SELECT a.tenant_id,a.environment_id,a.company_id,a.account_id,a.generation,r.restore_generation,$2,'\\x01',0,false
         FROM platform.contact_accounts a JOIN platform.contact_realms r USING (tenant_id,environment_id) WHERE a.account_id=$1`,
      [account, credential],
    );
    return credential;
  };
  const letIn = async (person: Person, contact: string, local = HOUSE) =>
    (
      await admin.query<{ id: string }>(
        `INSERT INTO platform.outside_accesses(tenant_id,environment_id,company_id,account_id,customer_type,customer_id,restore_generation,given_by)
         SELECT $1,$2,$3,$4,$5,$6,r.restore_generation,$7 FROM platform.contact_realms r WHERE (r.tenant_id,r.environment_id)=($1,$2)
         RETURNING access_id AS id`,
        [
          ...at,
          person.company,
          person.account,
          entity(local),
          contact,
          w.ana.principalId,
        ],
      )
    ).rows[0]!.id;
  const account = async (
    contact: string,
    {
      company = w.west,
      local = HOUSE,
    }: { readonly company?: string; readonly local?: string } = {},
  ): Promise<Person> => {
    const { rows } = await admin.query<{ id: string }>(
      `INSERT INTO platform.contact_accounts(tenant_id,environment_id,company_id,contact_type,contact_id,user_handle)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING account_id AS id`,
      [...at, company, entity(local), contact, randomBytes(32)],
    );
    const id = rows[0]!.id;
    return { account: id, company, credential: await passkey(id) };
  };
  const one = async <T>(sql: string, ...values: readonly unknown[]) =>
    (await admin.query<{ answer: T }>(`SELECT ${sql} AS answer`, [...values]))
      .rows[0]!.answer;
  /** The key of a new session; null: refused. */
  const begin = (credential: string) =>
    one<Buffer | null>('platform.customer_session_start($1)', credential);
  /** A person who was let in and is signed in. */
  const person = async (
    contact: string,
    options: { company?: string; local?: string } = {},
  ) => {
    const who = await account(contact, options);
    const access = await letIn(who, contact, options.local);
    const session = await begin(who.credential);
    assert.ok(session);
    return { ...who, access, session };
  };
  const records = async (
    door: string | null,
    session: Buffer | null,
    asked: string | null = JOBS,
    {
      after = null as string | null,
      on = customer as pg.Pool | pg.PoolClient,
    } = {},
  ) =>
    (
      await on.query<{
        answer: { records: OneRecord[]; more: boolean } | null;
      }>('SELECT platform.customer_records($1,$2,$3,$4) AS answer', [
        door,
        session,
        asked,
        after,
      ])
    ).rows[0]!.answer;
  const record = async (
    door: string | null,
    session: Buffer | null,
    id: string | null,
    asked: string | null = JOBS,
    on: pg.Pool | pg.PoolClient = customer,
  ) =>
    (
      await on.query<{ answer: OneRecord | null }>(
        'SELECT platform.customer_record($1,$2,$3,$4) AS answer',
        [door, session, asked, id],
      )
    ).rows[0]!.answer;
  let number = 0;
  return {
    ...w,
    customer,
    add,
    set,
    together,
    written,
    passkey,
    letIn,
    account,
    begin,
    one,
    person,
    // Named apart from the visitor's.
    theirs: records,
    theirOne: record,
    openFor: (who = w.ana, company = w.west) =>
      w.open(who, company, 'customer'),
    house: (name: string, scope?: Scope) =>
      add(HOUSE, { [HOUSE_NAME]: name }, scope ? { scope } : {}),
    job: (
      house: string | null,
      name = 'Fence',
      values: Values = {},
      where?: At,
    ) =>
      add(
        JOB,
        { [JOB_NAME]: name, [STAGE]: DONE, [FOR]: house, ...values },
        where,
      ),
    machine: (name: string, values: Values = {}, where?: At) =>
      add(MACHINE, { [NAME]: name, ...values }, where),
    task: (job: string, what: string, values: Values = {}, where?: At) =>
      add(
        TASK,
        { [PARENT]: job, [WHAT]: what, [NUMBER]: (number += 1), ...values },
        where,
      ),
    /** The names of the records a customer reads by a view; null: nothing. */
    named: async (door: string, session: Buffer | null, asked = JOBS) =>
      (await records(door, session, asked))?.records
        .map(({ fields }) => String(words(fields).Name))
        .sort() ?? null,
    /** How an access stands. */
    access: async (id: string) =>
      (
        await admin.query<{ reason: string | null }>(
          'SELECT end_reason AS reason FROM platform.outside_accesses WHERE access_id=$1',
          [id],
        )
      ).rows[0]!.reason,
    /** The rows of a session, changed as no login can. */
    session: (key: Buffer, sql: string) =>
      admin.query(
        `UPDATE platform.outside_sessions SET ${sql} WHERE key_digest=$1`,
        [createHash('sha256').update(key).digest()],
      ),
    /** A right of whoever opened the pages goes, or comes back. */
    right: (local: string, held: boolean) =>
      w.policy(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=CASE WHEN $4 THEN NULL ELSE now() END
          WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3)`,
        `northstar.app:permission.${local}_read`,
        held,
      ),
    end: async () => {
      await customer.end();
      await w.end();
    },
  };
}
export type CustomerWorld = Awaited<ReturnType<typeof customerWorld>>;
export { JOB, MACHINE, SITE, STAGE, TASK };
