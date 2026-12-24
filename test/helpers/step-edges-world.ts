/**
 * STEPS-1, review round 1: the company the edges of a list are tried in, on
 * the release of `step-edges-fixture.ts`. Ana (the demo manager) presses.
 */
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { statusValue } from './booking-rule-fixture.js';
import { stepEdgesRelease } from './step-edges-fixture.js';
import { timeWorld } from './time-clock-world.js';

type Values = Record<string, ImmutableJsonValue>;
export type Prepared = {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
};
const operationId = (local: string) =>
  `${NS}:operation.custom_${local}` as const;
const headers = { headers: { cookie: 'northstar-demo-actor=manager' } };

export async function stepEdgesWorld(
  name: string,
  /** STEPS-2: another installed release, for its own lists. */
  release: ReturnType<typeof stepEdgesRelease> = stepEdgesRelease(),
) {
  const time = await timeWorld(name, release);
  await time.link(time.ana);
  const { world, admin, tenant } = time;
  await admin.query(
    `CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL);
     INSERT INTO public.booking_test_clock VALUES ('2031-03-04T00:00:00Z');
     CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE
       SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$`,
  );
  const create = async (
    local: string,
    values: Values,
    links: Record<string, string> = {},
    company: string = COMPANY,
  ) =>
    company === COMPANY
      ? (await world.create(`custom_${local}`, values, links)).recordId
      : (
          await world.invoke(`custom_${local}_create`, {
            recordId: randomUUID(),
            legalEntityId: company,
            values: Object.fromEntries(
              Object.entries(values).map(([field, value]) => [
                `${NS}:field.custom_${local}_${field}`,
                value,
              ]),
            ),
            relations: {},
          })
        ).readBack!.recordId;
  const revisionOf = async (local: string, recordId: string) =>
    (await world.read(`custom_${local}`, recordId)).revision;
  const press = async (
    local: string,
    action: string,
    recordId: string,
    more: Values = {},
  ) =>
    world.invoke(`custom_${local}_${action}`, {
      recordId,
      expectedRevision: await revisionOf(local, recordId),
      ...more,
    });
  const stateOf = async (local: string, recordId: string) =>
    String(
      (await world.read(`custom_${local}`, recordId)).values[
        `${NS}:derived_state_field.machine.custom_${local}`
      ],
    )
      .split('_')
      .at(-1);
  /** A visit whose unit is out on it. */
  const visitOut = async (label: string) => {
    const unit = await world.create('custom_equipment', {
      name: `U-${label}`,
      status: statusValue('ready'),
      zone: 'East',
    });
    const visit = await create('visit', { name: label });
    await admin.query(
      "UPDATE public.booking_test_clock SET instant='2031-03-04T00:00:00Z'",
    );
    const book = async (verb: string, args: Values) =>
      (await press('visit', `rental_${verb}`, visit, { arguments: args }))
        .capabilityResult as { bookingId: string; revision: number };
    const held = await book('hold', {
      resourceId: unit.recordId,
      quantity: '1',
      interval: {
        kind: 'time',
        start: '2031-03-04T09:00',
        end: '2031-03-04T17:00',
      },
    });
    const confirmed = await book('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
    await admin.query(
      `UPDATE public.booking_test_clock SET instant=(SELECT lower(agreed_interval)+interval '1 hour'
         FROM platform.booking_commitments WHERE booking_id=$1)`,
      [held.bookingId],
    );
    await book('start', {
      bookingId: held.bookingId,
      bookingRevision: confirmed.revision,
    });
    return { visit, bookingId: held.bookingId };
  };
  const booking = async (bookingId: string) =>
    (
      await admin.query<{ state: string }>(
        'SELECT state FROM platform.booking_commitments WHERE booking_id=$1',
        [bookingId],
      )
    ).rows[0]!.state;
  const job = (label: string, crew: string | null = 'Ada') =>
    create('job', { name: label, ...(crew === null ? {} : { crew }) });
  let client: Promise<string> | undefined;
  /** A work order with one line of each amount. */
  const order = async (
    label: string,
    jobId: string,
    amounts: readonly string[] = ['120'],
  ) => {
    // A client belongs to every company, so it is made without one.
    client ??= world
      .invoke('custom_client_create', {
        recordId: randomUUID(),
        relations: {},
        values: { [`${NS}:field.custom_client_name`]: 'Acme' },
      })
      .then((made) => made.readBack!.recordId);
    const id = await create(
      'work_order',
      { name: label, currency: 'CAD', po_number: 'PO-1' },
      { client: await client, job: jobId },
    );
    const lines: string[] = [];
    for (const [at, amount] of amounts.entries())
      lines.push(
        await create(
          'work_order_lines',
          {
            line_number: String(at + 1),
            part: `${label} ${String(at + 1)}`,
            amount,
            done_on: '2026-01-05',
          },
          { parent: id },
        ),
      );
    return { id, lines };
  };
  const review = (
    host: string,
    action: string,
    recordId: string,
    company: string = COMPANY,
  ) =>
    world.runtime.entry.run(headers, (view): Promise<Prepared> =>
      world.runtime.operationGateway.prepareMoveReview(
        view,
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
        operationId(`${host}_action_${action}`),
        recordId,
        company,
      ),
    );
  const confirm = async (
    host: string,
    action: string,
    prepared: Prepared,
    idempotencyKey: string = randomUUID(),
  ) => {
    try {
      const result = await world.runtime.entry.run(headers, (view) =>
        world.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: operationId(`${host}_action_${action}`),
            input: prepared.input ?? null,
            idempotencyKey,
            confirmationGrant: prepared.grant ?? null,
          },
          world.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
      return { outcome: 'done', result };
    } catch (error) {
      const { code, details, cause } = error as {
        code?: string;
        details?: { reason?: string };
        cause?: Error;
      };
      return {
        outcome: `${String(code)}${details?.reason ? `:${details.reason}` : ''}`,
        why: `${(error as Error).message} ${cause?.message ?? ''}`,
      };
    }
  };
  /** Reviewed and confirmed at once. */
  const doBoth = async (host: string, action: string, recordId: string) => {
    const prepared = await review(host, action, recordId);
    return prepared.grant
      ? confirm(host, action, prepared)
      : {
          outcome: 'no yes is offered',
          why: JSON.stringify(prepared.review),
          result: undefined,
        };
  };
  const count = async (sql: string, args: readonly unknown[] = []) =>
    Number((await admin.query<{ n: string }>(sql, [...args])).rows[0]!.n);
  /** Every row of the tables a review might write, counted. */
  const written = async () => {
    const tables = (
      await admin.query<{ name: string }>(
        `SELECT format('%I.%I',n.nspname,c.relname) AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE c.relkind='r' AND n.nspname IN ('platform','north_star_module') ORDER BY 1`,
      )
    ).rows;
    const { rows } = await admin.query<{ name: string; n: string }>(
      tables
        .map(
          ({ name }) =>
            `SELECT '${name}' AS name, count(*)::text AS n FROM ${name}`,
        )
        .join(' UNION ALL '),
    );
    return Object.fromEntries(rows.map(({ name, n }) => [name, n]));
  };
  /** The moves that were named for automations: [action, record], in order. */
  const moved = async (records: readonly string[]) =>
    (
      await admin.query<{ record: string; sealed: boolean; request: string }>(
        `SELECT o.record_id::text AS record, o.request_id::text AS request,
                EXISTS (SELECT FROM platform.record_creation_batches b
                         WHERE (b.tenant_id,b.environment_id,b.writer_xid,b.request_id,b.action_id)
                             = (o.tenant_id,o.environment_id,o.writer_xid,o.request_id,o.action_id)) AS sealed
           FROM platform.record_creation_occurrences o
          WHERE o.tenant_id=$1 AND o.kind='transitioned' AND o.record_id=ANY($2::uuid[])
          ORDER BY o.record_id`,
        [tenant, [...records]],
      )
    ).rows;
  /** How many live invoice lines the lines of one order are on. */
  const billed = (lines: readonly string[]) =>
    count(
      `SELECT count(*) AS n FROM platform.open_item_supplied_lines s
        WHERE s.sources->0->>'recordId' = ANY($1::text[])`,
      [[...lines]],
    );
  return {
    time,
    world,
    admin,
    tenant,
    create,
    press,
    stateOf,
    revisionOf,
    visitOut,
    booking,
    job,
    order,
    review,
    confirm,
    doBoth,
    count,
    written,
    moved,
    billed,
  };
}
