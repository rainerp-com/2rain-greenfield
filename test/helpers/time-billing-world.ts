/**
 * HOURS-TO-BILL-1: the company the time-billing scenarios share, on
 * PostgreSQL: accounts, a customer, a selling rate per person, two people who
 * clock time, and the presses, pages and invoices the tests read.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { submitCompositionAction } from '../../apps/web/src/surface-composition.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import type { RecordInvoiced } from '../../packages/canonical-model/src/record-invoiced.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { previewPosting } from './billing-drafts-world.js';
import { BILL, CALL, JOB, RATES, VISIT } from './time-billing-fixture.js';
import {
  headers,
  outcome,
  timeWorld,
  type Person,
  type World,
} from './time-clock-world.js';

export interface Pressed {
  readonly documentId: string | null;
  readonly drafted: number;
  readonly withdrawn: number;
  readonly notes: readonly string[];
}
export const TIME = (local: string) => `${local}_customer_bill_time_generate`;
export const field = (local: string) => `${NS}:field.${local}`;

/** A time world on `release` with what the scenarios press and read. */
export async function timeBillingWorld(
  name: string,
  release: unknown,
  own?: World,
  /** The release has the table of rates per person. */
  rates = true,
) {
  const w = await timeWorld(name, release, own);
  await w.link(w.ana);
  await w.link(w.ben);
  const { world, admin } = w;
  const scope = [w.tenant, w.environment, COMPANY];
  await admin.query(
    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01') ON CONFLICT DO NOTHING",
    scope,
  );
  await admin.query(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    scope,
  );
  for (const [code, role] of [
    ['1100', 'receivable'],
    ['4000', 'revenue'],
  ])
    await admin.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       SELECT $1,$2,$3,gen_random_uuid(),$4,$5,true,$4
        WHERE NOT EXISTS (SELECT FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id,kind_role_id)=($1,$2,$3,$5))`,
      [...scope, code, 'northstar.ledger:role.' + role],
    );
  const invoke = async (
    local: string,
    input: Record<string, unknown>,
    who: Person = w.ana,
  ) => {
    const result = await w.invoke(who.actor, local, input);
    assert.equal(result.outcome, 'succeeded', local + JSON.stringify(result));
    return result;
  };
  const made = async (
    local: string,
    values: Record<string, unknown>,
    relations: Record<string, string> = {},
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    await invoke(`${local}_create`, {
      recordId,
      ...(local.startsWith('custom_') && { legalEntityId: company }),
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [field(`${local}_${k}`), v]),
      ),
      relations: Object.fromEntries(
        Object.entries(relations).map(([k, v]) => [
          `${NS}:relation.${local}_${k}`,
          v,
        ]),
      ),
    });
    return recordId;
  };
  const customer = await made('party', { number: 'C-77', name: 'Account A' });
  const location = await made('location', {
    code: 'BENCH',
    name: 'Bench',
    type: `${NS}:option.warehouse`,
  });
  const product = await made('item', {
    sku: 'UNIT-77',
    name: 'Sample',
    base_unit: 'EA',
  });
  let last = 0;
  /** Clocks one entry; the server clock only moves forward. */
  const clocked = async (
    who: Person,
    local: string,
    recordId: string,
    start: string,
    minutes: number,
  ) => {
    const from = Date.parse(start);
    assert.ok(from >= last, 'the clock only moves forward');
    last = from + minutes * 60_000;
    await w.clock(new Date(from).toISOString());
    const opened = await w.clockIn(who, local, recordId);
    assert.equal(opened.state, 'open', JSON.stringify(opened));
    await w.clock(new Date(last).toISOString());
    const closed = await w.clockOut(
      who,
      local,
      recordId,
      String(opened.entryId),
      1,
    );
    assert.equal(closed.state, 'closed', JSON.stringify(closed));
    return String(opened.entryId);
  };
  const revisionOf = async (local: string, recordId: string) =>
    Number((await world.read(local, recordId)).revision);
  const press = async (
    local: string,
    recordId: string,
    who: Person = w.ana,
    operation = TIME(local),
  ): Promise<Pressed> => {
    const result = await w.invoke(who.actor, operation, {
      recordId,
      expectedRevision: await revisionOf(local, recordId),
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.capabilityResult as unknown as Pressed;
  };
  const refusedPress = async (
    local: string,
    recordId: string,
    who: Person = w.ana,
    operation = TIME(local),
  ) => {
    const said = await outcome(press(local, recordId, who, operation));
    assert.notEqual(said, 'succeeded', 'the press drafted something');
    return said;
  };
  const lineRecords = (invoice: string, document = BILL) =>
    world.list(`${NS}:query.${document}_lines_list`, {
      parentScope: {
        recordId: invoice,
        relationId: `${NS}:relation.${document}_lines_parent`,
      },
    });
  /** The invoice's live lines: what each says and its amount. */
  const lines = async (invoice: string, document = BILL) =>
    (await lineRecords(invoice, document))
      .map(({ values }) => [
        String(values[field(`${document}_lines_item`)] ?? ''),
        String(values[field(`${document}_lines_amount`)]),
      ])
      .sort();
  const move = async (local: string, recordId: string, action: string) =>
    invoke(`${local}_action_${action}`, {
      recordId,
      expectedRevision: await revisionOf(local, recordId),
    });
  const issue = async (
    invoice: string,
    total: string,
    document = BILL,
    /** CREDIT-FREES-1: what a credit takes back whole, and the answer. */
    more: { readonly again?: string; readonly dueLines?: string[] } = {},
  ) => {
    const { rows } = await admin.query<{ day: string }>(
      // The company's day: in its evening the UTC day is already tomorrow.
      // Its own calendar says which, where the test gave it one.
      `SELECT (current_timestamp AT TIME ZONE coalesce((
          SELECT v.time_zone FROM platform.business_calendar_versions v
            JOIN platform.business_calendars c USING (tenant_id, calendar_id)
           WHERE (c.tenant_id, c.company_id) = ($2, $3)
             AND v.effective_from <= current_timestamp
           ORDER BY v.effective_from DESC, v.version DESC LIMIT 1), $1))::date::text AS day`,
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone, w.tenant, COMPANY],
    );
    const dated = await invoke(`${document}_update`, {
      recordId: invoice,
      expectedRevision: await revisionOf(document, invoice),
      patch: { [field(`${document}_document_date`)]: rows[0]!.day },
    });
    const set = await world.list(`${NS}:query.${document}_lines_list`, {
      parentScope: {
        recordId: invoice,
        relationId: `${NS}:relation.${document}_lines_parent`,
      },
    });
    const { postingDigest } = await previewPosting(
      admin,
      world,
      `${document}_action_issue`,
      invoice,
    );
    return w.invoke(w.ana.actor, `${document}_action_issue`, {
      recordId: invoice,
      expectedRevision: dated.readBack!.revision,
      arguments: {
        total,
        postingDigest,
        lineSetDigest: openItemLineSetDigest(
          set.map(({ recordId, revision }) => ({ recordId, revision })),
        ),
        ...more,
      },
    });
  };
  /** Press the record page's own time button; the words the person reads. */
  const pressPage = async (local: string, recordId: string) => {
    const operationId = `${NS}:operation.${TIME(local)}`;
    const { runtime } = world;
    let token = '';
    const post = (submission: Record<string, string>) =>
      runtime.entry.run(headers('manager'), async (view) => {
        const has = (action: {
          readonly steps: readonly {
            readonly operation: { readonly targetId: string };
          }[];
        }) => action.steps.some((x) => x.operation.targetId === operationId);
        const surface = readCompiledSurfaceManifest(view).surfaces.find(
          (one) =>
            one.surfaceRole === 'record' && one.composition?.actions.some(has),
        )!;
        const { html } = await submitCompositionAction(
          view,
          surface,
          `/?surface=${encodeURIComponent(surface.surfaceId)}&record=${recordId}&${encodeURIComponent(`${NS}:parameter.${local}_get_legal_entity_scope`)}=${COMPANY}`,
          {
            compositionAction: surface.composition!.actions.find(has)!.actionId,
            ...(token && { taskToken: token }),
            ...submission,
          },
          {
            queryGateway: runtime.queryGateway,
            operationGateway: runtime.operationGateway,
            operationMediation: runtime.operationMediation,
          },
          (html, _data, statusCode) => ({ html, statusCode }),
        );
        token = /name="taskToken" value="([^"]+)"/u.exec(html)?.[1] ?? token;
        return html;
      });
    await post({});
    const review = await post({ taskStage: 'prepare' });
    const preparedId = /name="preparedId" value="([^"]+)"/u.exec(review)?.[1];
    assert.ok(preparedId, review.slice(-1500));
    const html = await post({ taskStage: 'confirm', preparedId });
    return html
      .replace(/<[^>]+>/gu, ' ')
      .replace(/&#39;/gu, "'")
      .replace(/\s+/gu, ' ');
  };
  const invoicedFrom = (local: string, recordId: string) =>
    world.runtime.entry.run(headers('manager'), (view) =>
      world.runtime.recordInvoiced(view, COMPANY, {
        entityId: `${NS}:entity.${local}`,
        recordId,
      }),
    ) as Promise<RecordInvoiced | null>;
  const job = async (name: string) => {
    const recordId = await made(
      JOB,
      { name, currency: 'CAD' },
      { customer, location },
    );
    await made(
      `${JOB}_lines`,
      {
        line_number: '1',
        description: 'Seal',
        quantity: '1',
        charge: '45',
      },
      { parent: recordId, product },
    );
    await move(JOB, recordId, 'open');
    return recordId;
  };
  const visit = (name: string, rate: string | null) =>
    made(
      VISIT,
      { name, currency: 'CAD', ...(rate !== null && { rate }) },
      { customer },
    );
  const call = async (name: string, hourly: string) => {
    const of = await made('party', { number: `C-${name}`, name });
    await invoke('party_update', {
      recordId: of,
      expectedRevision: await revisionOf('party', of),
      patch: { [field('custom_party_hourly_rate')]: hourly },
    });
    return made(CALL, { name, currency: 'CAD' }, { customer: of });
  };
  const rateRow = (who: Person, rate: string, company?: string) =>
    made(
      RATES,
      { name: `${who.name} ${rate}`, rate },
      { person: who.worker },
      company,
    );
  if (rates) {
    await rateRow(w.ben, '80');
    await rateRow(w.ana, '100.01');
  }
  return {
    w,
    customer,
    location,
    product,
    invoke,
    made,
    clocked,
    press,
    pressPage,
    refusedPress,
    lines,
    lineRecords,
    move,
    issue,
    invoicedFrom,
    job,
    visit,
    call,
    rateRow,
    revisionOf,
  };
}
