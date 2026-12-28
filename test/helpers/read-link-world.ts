/**
 * READ-LINK-90-1: a company with a priced quote, its customer Morgan, and the
 * two links it may send: one that asks for a yes or no, one only to look. The
 * clock is moved in the database: every link asks `staff_observed_time`.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { company, type withCustomerLink } from './customer-link-fixture.js';

export const id = (suffix: string) => 'northstar.app:' + suffix;
export const TYPE = 'custom_repair_quote',
  LINES = TYPE + '_lines';
export const ZONE = 'America/Toronto';
const field = (name: string) => id(`field.${TYPE}_${name}`);
const lineField = (name: string) => id(`field.${LINES}_${name}`);
const templateId = id('template.custom_repair_quote_sheet');
export const revisionId = id('revision.custom_repair_quote_sheet_1');
/** A moment in Toronto in the summer of 2027. */
export const at = (day: string, time = '10:00') =>
  Date.parse(`2027-${day}T${time}:00-04:00`);

type Fixture = Parameters<Parameters<typeof withCustomerLink>[1]>[0];

const design = [
  {
    kind: 'addRecordType',
    label: 'Repair Quote',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
    ],
  },
  {
    kind: 'addLineTable',
    entity: id('entity.' + TYPE),
    label: 'Lines',
    fields: [
      { label: 'Description', type: 'text', required: true },
      {
        label: 'Amount',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
        required: true,
      },
    ],
  },
  {
    kind: 'addLink',
    entity: id('entity.' + TYPE),
    target: id('entity.party'),
    label: 'Approver',
    recipientScope: 'tenantShared',
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: id('entity.' + TYPE),
    initial: 'Waiting',
    states: [
      { label: 'Waiting' },
      { label: 'Approved', role: 'success' },
      { label: 'Declined', role: 'blocked' },
    ],
    transitions: [
      { label: 'Approve', from: 'Waiting', to: 'Approved' },
      { label: 'Decline', from: 'Waiting', to: 'Declined' },
    ],
  },
  {
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId,
    revisionId,
    previousRevisionId: null,
    entityId: id('entity.' + TYPE),
    label: 'Quote on paper',
    documentKind: 'quote',
    headerQueryId: id(`query.${TYPE}_get`),
    identityFieldId: field('name'),
    currencyFieldId: field('currency'),
    format: {
      locale: 'en-CA',
      timeZone: ZONE,
      currency: 'CAD',
      dateStyle: 'medium',
      numberGrouping: true,
      pageSize: 'LETTER',
    },
    layout: [
      { kind: 'heading', text: 'Quote' },
      { kind: 'field', label: 'Quote', fieldId: field('name') },
      {
        kind: 'table',
        label: 'Work',
        queryId: id(`query.${LINES}_list`),
        parentRelationId: id(`relation.${LINES}_parent`),
        currencyFieldId: null,
        columns: [{ fieldId: lineField('amount'), label: 'Amount' }],
      },
    ],
    pageNumbers: true,
  },
];

export async function readLinkWorld(f: Fixture) {
  const { tenantId, environmentId } = f.staff;
  const scope = [tenantId, environmentId];
  await f.live({ kind: 'changeSet', patches: design });
  for (const shown of [field('name'), field('currency'), lineField('amount')])
    await f.pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
      SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
      [
        ...scope,
        f.principalId,
        shown.replace(':field.', ':permission.customer_disclose_'),
        shown,
      ],
    );

  const calendar = randomUUID();
  await f.pool.query(
    'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)',
    [calendar, ...scope, company],
  );
  await f.pool.query(
    `INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary)
    VALUES($1,$2,1,'2020-01-01',$3,'00:00')`,
    [tenantId, calendar, ZONE],
  );

  const realClock = (
    await f.pool.query<{ body: string }>(
      "SELECT pg_get_functiondef('platform.staff_observed_time()'::regprocedure) AS body",
    )
  ).rows[0]!.body;
  /** Moves the clock, and keeps the staff session live at that moment. */
  const clock = async (moment: number) => {
    await f.pool.query(
      'CREATE TABLE IF NOT EXISTS public.moved_clock(shift interval NOT NULL)',
    );
    await f.pool.query('DELETE FROM public.moved_clock');
    await f.pool.query(
      `INSERT INTO public.moved_clock VALUES(make_interval(secs=>$1::double precision-extract(epoch FROM clock_timestamp())::double precision))`,
      [moment / 1000],
    );
    await f.pool.query(
      `CREATE OR REPLACE FUNCTION platform.staff_observed_time() RETURNS timestamptz LANGUAGE sql VOLATILE
      SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS
      'SELECT clock_timestamp()+shift FROM public.moved_clock'`,
    );
    await f.pool.query(
      `UPDATE platform.staff_sessions SET authenticated_at=n,last_activity=n,absolute_deadline=n+interval '1 hour'
      FROM (SELECT platform.staff_observed_time()-interval '1 second' AS n) x WHERE identity_digest=$1`,
      [digest(f.staffSession)],
    );
  };
  /** A change goes live only over the tables the product knows. */
  const clockBack = async () => {
    await clock(Date.now());
    await f.pool.query(realClock);
    await f.pool.query('DROP TABLE public.moved_clock');
  };

  const revisionOf = async (type: string, record: string) => {
    const { tab, rev } = (
      await f.pool.query<{ tab: string; rev: string }>(
        `SELECT ent->>'physicalTableName' AS tab, ent #>> '{optimisticRevision,column}' AS rev
        FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
        WHERE ent->>'entityId'=$3`,
        [...scope, id('entity.' + type)],
      )
    ).rows[0]!;
    return Number(
      (
        await f.pool.query<{ rev: string }>(
          `SELECT "${rev}"::text AS rev FROM north_star_module."${tab}" WHERE record_id=$1`,
          [record],
        )
      ).rows[0]!.rev,
    );
  };
  const print = async (record: string) =>
    (await f.publish(record, TYPE, templateId)).versionId;
  /** A quote of two lines, 480.00 and 60.00, on paper. */
  const quote = async (name: string) => {
    const { recordId: record } = await f.world.create(
      TYPE,
      { name, currency: 'CAD' },
      { approver: f.morgan },
    );
    const lines: string[] = [];
    for (const [n, amount] of ['480', '60'].entries())
      lines.push(
        (
          await f.world.create(
            LINES,
            {
              line_number: String(n + 1),
              description: 'Work ' + String(n + 1),
              amount,
            },
            { parent: record },
          )
        ).recordId,
      );
    return { record, lines, version: await print(record) };
  };
  type Quote = Awaited<ReturnType<typeof quote>>;
  const reprice = async (q: Quote, amount: string) => {
    const done = await f.world.invoke(LINES + '_update', {
      recordId: q.lines[0]!,
      expectedRevision: await revisionOf(LINES, q.lines[0]!),
      patch: { [lineField('amount')]: amount },
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const approve = async (q: Quote) => {
    const done = await f.world.invoke(TYPE + '_action_approve', {
      recordId: q.record,
      expectedRevision: await revisionOf(TYPE, q.record),
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const removeLine = async (q: Quote) => {
    const done = await f.world.invoke(LINES + '_archive', {
      recordId: q.lines[1]!,
      expectedRevision: await revisionOf(LINES, q.lines[1]!),
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };

  /** The stored column of one link or of the archive mark, for what no form does. */
  const columnOf = async (path: string) =>
    (
      await f.pool.query<{ tab: string; col: string }>(
        `SELECT ent->>'physicalTableName' AS tab, coalesce(ent #>> '{archive,archivedAtColumn}','') AS col
        FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent WHERE ent->>'entityId'=$3`,
        [...scope, id('entity.' + path)],
      )
    ).rows[0]!;
  const archived = async (type: string, record: string, away: boolean) => {
    const { tab, col } = await columnOf(type);
    await f.pool.query(
      `UPDATE north_star_module."${tab}" SET "${col}"=CASE WHEN $2 THEN now() END WHERE record_id=$1`,
      [record, away],
    );
  };
  /** Another customer on a saved record, as LINK-SET-LATER will do it. */
  const giveTo = async (record: string, person: string) => {
    const { rows } = await f.pool.query<{ tab: string; col: string }>(
      `SELECT ent->>'physicalTableName' AS tab, rel #>> '{relationColumn,physicalName}' AS col
      FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent, jsonb_array_elements(storage->'relations') rel
      WHERE ent->>'entityId'=$3 AND rel->>'relationId'=$4`,
      [...scope, id('entity.' + TYPE), id(`relation.${TYPE}_approver`)],
    );
    await f.pool.query(
      `UPDATE north_star_module."${rows[0]!.tab}" SET "${rows[0]!.col}"=$2 WHERE record_id=$1`,
      [record, person],
    );
  };

  const send = async (record: string, version: string, definition: string) => {
    const sent = await f.staffAction(
      'issue',
      record,
      version,
      null,
      company,
      definition,
    );
    const url = sent.contactInvitation!;
    const token = new URLSearchParams(new URL(url).hash.slice(1)).get(
      'invite',
    )!;
    return {
      record,
      definition,
      url,
      token,
      claims: f.identity.invitations.read(token, f.realm.origin),
    };
  };
  type Sent = Awaited<ReturnType<typeof send>>;
  const withdraw = (sent: Sent) =>
    f.staffAction(
      'revoke',
      sent.record,
      null,
      sent.claims.grant,
      company,
      sent.definition,
    );
  /** A dead link gives no prompt row, and then no session either. */
  const open = async (sent: Sent, person = f.morgan) => {
    try {
      return await f.redeem(sent, await f.account(person));
    } catch (error) {
      assert.match(String(error), /authentication_id/u);
      return null;
    }
  };
  /** The digest of what this page hands over, or null. */
  const seen = async (handle: string) => {
    const bytes = (await f.read(handle)).rows[0]?.bytes;
    return bytes ? createHash('sha256').update(bytes).digest('hex') : null;
  };
  const about = (sent: Sent, handle: string) => [
    ...scope,
    digest(handle),
    f.realm.generation,
    sent.claims.grant,
  ];
  /** What stands beside the task: the page's own words come from it. */
  const beside = async (sent: Sent, handle: string) =>
    (
      await f.reader.query<{ link: Record<string, string> | null }>(
        "SELECT task->'link' AS link FROM platform.contact_task($1,$2,$3,$4,$5)",
        about(sent, handle),
      )
    ).rows[0]?.link;
  const proofs = async (sent: Sent, handle: string) => {
    const made = { approve: randomBytes(32), decline: randomBytes(32) };
    await f.reader.query(
      'SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7)',
      [...about(sent, handle), made.approve, made.decline],
    );
    return made;
  };
  const decide = async (
    sent: Sent,
    handle: string,
    choice: 'approve' | 'decline',
    made: Awaited<ReturnType<typeof proofs>>,
  ) => {
    const { digest: reviewed } = (
      await f.pool.query<{ digest: string }>(
        'SELECT digest FROM platform.contact_grants WHERE grant_id=$1',
        [sent.claims.grant],
      )
    ).rows[0]!;
    const { rows } = await f.reader.query(
      'SELECT outcome FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [...about(sent, handle), randomUUID(), choice, reviewed, made[choice]],
    );
    return rows.length === 1;
  };
  const answer = async (
    sent: Sent,
    handle: string,
    choice: 'approve' | 'decline' = 'approve',
  ) => decide(sent, handle, choice, await proofs(sent, handle));
  const stateOf = async (sent: Sent) =>
    (
      await f.pool.query<{ revoked: boolean; overtaken: boolean }>(
        'SELECT revoked_at IS NOT NULL AS revoked,overtaken_at IS NOT NULL AS overtaken FROM platform.contact_grants WHERE grant_id=$1',
        [sent.claims.grant],
      )
    ).rows[0]!;

  /** The two links as the builder writes them; `more` adds the days. */
  const linkChoice = (label: string, decides: boolean, more: object) => ({
    kind: 'declareCustomerLink',
    revisionId,
    label,
    contactRelationId: id(`relation.${TYPE}_approver`),
    maximumLifetimeHours: 8,
    ...(decides && {
      approveOperationId: id(`operation.${TYPE}_action_approve`),
      declineOperationId: id(`operation.${TYPE}_action_decline`),
    }),
    ...more,
  });
  return {
    scope,
    clock,
    clockBack,
    quote,
    print,
    reprice,
    approve,
    removeLine,
    archived,
    revisionOf,
    giveTo,
    send,
    withdraw,
    open,
    seen,
    beside,
    proofs,
    decide,
    answer,
    stateOf,
    linkChoice,
  };
}
export type ReadLinkWorld = Awaited<ReturnType<typeof readLinkWorld>>;
