/**
 * STEPS-1 (c): one company whose Repair orders take parts from stock, make a
 * Follow up and are clocked on, whose Work orders are billed onto an invoice,
 * and whose Visits start and stop the clock of the person on the Repair order
 * they link to. Repair orders and Work orders show the hours clocked on them,
 * so every engine action below reads such a record back inside the action's
 * write (BATCH-263). Built with the change kinds an owner uses, drafted by the
 * functions the Customize form and the assistant share; the words are of the
 * tests only.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  applyCustomizationPatches,
  draftLinkedStep,
  draftTimeEntries,
} from '../../packages/customization/src/index.js';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillTypes,
} from './docgen-fixture.js';
import { base, ent, fld, hostChange, op, rel } from './line-stock-fixture.js';
import { MANAGER, prepareLineStockWorld } from './line-stock-world.js';

export const REPAIR = ent('repair_order');
export const FOLLOW = ent('follow_up');
export const VISIT = ent('visit');
export const PARTS_USED = op('repair_order_action_parts_used');
export const DONE = op('repair_order_action_done');
export const FINISH = op('work_order_action_finish');
export const START = op('visit_action_start');
export const END = op('visit_action_end');

type Prepared = {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
};

export async function stepActionsWorld(
  connection: Parameters<typeof prepareLineStockWorld>[0],
  pool: Pool,
  slug: string,
) {
  const w = await prepareLineStockWorld(connection, pool, slug);
  // The clock's two members, drafted as Customize drafts them.
  const drawn = applyCustomizationPatches(base(), [hostChange() as never]);
  assert.equal(drawn.status, 'applied');
  const clock = draftTimeEntries(
    (drawn as { authored: unknown }).authored as never,
    { entityId: REPAIR },
  );
  const first = {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Follow up',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      },
      { kind: 'addLink', entity: FOLLOW, label: 'Job', target: REPAIR },
      {
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      },
      { kind: 'addLink', entity: VISIT, label: 'Job', target: REPAIR },
      {
        kind: 'declareLifecycle',
        entity: VISIT,
        initial: 'Planned',
        states: [
          { label: 'Planned' },
          { label: 'Started' },
          { label: 'Ended', role: 'success' },
        ],
        transitions: [
          { from: 'Planned', to: 'Started', label: 'Start' },
          { from: 'Started', to: 'Ended', label: 'End' },
        ],
      },
      ...clock,
      ...docgenBillTypes().patches,
    ],
  };
  await w.ship(first);
  // The owner accepts the hours of both: a clock on Work orders too, and each
  // record shows what was clocked on it.
  const chain = [hostChange(), first] as never;
  const shown = applyCustomizationPatches(base(), chain);
  assert.equal(shown.status, 'applied');
  await w.ship({
    kind: 'changeSet',
    patches: [
      ...draftTimeEntries(
        (shown as { authored: unknown }).authored as never,
        { entityId: DOCGEN_BILL.order },
        chain,
      ),
      ...[REPAIR, DOCGEN_BILL.order].map((entity) => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity,
        value: {
          kind: 'total',
          label: 'Own hours',
          showOn: ['page'],
          source: { kind: 'timeEntries' },
        },
      })),
    ],
  });
  const makeFollowUp = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make follow up',
    source: REPAIR,
    target: {
      kind: 'create',
      entity: FOLLOW,
      backLink: rel('follow_up_job'),
      header: [{ from: fld('repair_order_name'), to: fld('follow_up_name') }],
      repeat: 'eachPress',
    },
  };
  const bill = billWorkOrder();
  const target = bill.target as Record<string, unknown>;
  const { role, taxCode, ...lines } = target.lines as Record<string, unknown>;
  void role;
  void taxCode;
  await w.ship({
    kind: 'changeSet',
    patches: [makeFollowUp, { ...bill, target: { ...target, lines } }],
  });

  // Every step is one the form and the assistant offer from the catalogue.
  const offered = (await w.opened.service.targets()).linkedSteps ?? [];
  const choose = (
    entity: string,
    action: string,
    step: string,
    linkLabel = '',
  ) => {
    const target = offered.find((one) => one.entityId === entity);
    const choice = target?.steps.find(
      (one) => one.operationLabel === step && one.linkLabel === linkLabel,
    );
    assert.ok(
      choice,
      `${step} is not offered: ${JSON.stringify(target?.steps.map((s) => [s.operationLabel, s.linkLabel]))}`,
    );
    return draftLinkedStep(offered, {
      kind: 'addLinkedStep',
      entity,
      action,
      operation: choice.operation,
      ...(choice.link ? { link: choice.link } : {}),
    });
  };
  const labels = (kind: string) => {
    const found = offered
      .flatMap(({ steps }) => steps)
      .find((one) => one.acts === kind);
    assert.ok(found, `${kind} is not offered`);
    return found.operationLabel;
  };
  await w.ship({
    kind: 'changeSet',
    patches: [
      choose(REPAIR, 'Parts used', 'Make follow up'),
      choose(REPAIR, 'Parts used', labels('makeSlip')),
      choose(REPAIR, 'Done', 'Make follow up'),
      choose(DOCGEN_BILL.order, 'Finish', 'Bill work order'),
      choose(VISIT, 'Start', labels('clockIn'), 'Job'),
      choose(VISIT, 'End', labels('clockOut'), 'Job'),
    ],
  });
  await w.reloadPlan();

  const { runtime } = w.app;
  const [tenantId, environmentId, principalId] = await runtime.entry.run(
    MANAGER,
    async (view) => [view.tenantId, view.environmentId, view.principalId],
  );
  // The person who clocks has a staff account linked to a worker.
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES ($1,$2,$3,$4,'Ana','ana@example.test','active') ON CONFLICT DO NOTHING`,
    [tenantId, environmentId, principalId, randomBytes(32)],
  );
  const worker = randomUUID();
  await w.world.invoke('party_create', {
    recordId: worker,
    values: {
      'northstar.app:field.party_name': 'Ana, worker',
      'northstar.app:field.party_number': `W-${worker.slice(0, 8)}`,
    },
    relations: {},
  });
  await w.world.invoke('party_role_create', {
    recordId: randomUUID(),
    values: {
      'northstar.app:field.party_role_kind': 'northstar.app:option.worker',
      'northstar.app:field.party_role_status': 'northstar.app:option.active',
    },
    relations: { 'northstar.app:relation.party_role_party': worker },
  });
  await pool.query(
    `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
     VALUES($1,$2,$3,'northstar.app:entity.party',$4,$3)`,
    [tenantId, environmentId, principalId, worker],
  );

  const review = (operationId: string, recordId: string): Promise<Prepared> =>
    runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.prepareMoveReview(
        view,
        runtime.operationMediation.issueInvocation(view, 'UI'),
        operationId,
        recordId,
        COMPANY,
      ),
    );
  const confirm = async (
    operationId: string,
    prepared: Prepared,
    idempotencyKey: string = randomUUID(),
  ) => {
    try {
      const result = await runtime.entry.run(MANAGER, (view) =>
        runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: prepared.input ?? null,
            idempotencyKey,
            confirmationGrant: prepared.grant ?? null,
          },
          runtime.operationMediation.issueInvocation(view, 'UI'),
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
        why: cause?.message ?? (error as Error).message,
      };
    }
  };
  const live = async (entityId: string, where: string, value: string) =>
    (
      await pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${w.table(entityId)} WHERE ${where}=$1 AND archived_at IS NULL`,
        [value],
      )
    ).rows.map(({ id }) => id);
  const followUps = (job: string) =>
    live(FOLLOW, w.relation(rel('follow_up_job')), job);
  const openClocks = async () =>
    (
      await pool.query<{ record: string }>(
        `SELECT record_id::text AS record FROM platform.time_entry_heads WHERE tenant_id=$1 AND state='open'`,
        [tenantId],
      )
    ).rows.map(({ record }) => record);
  const stateOf = async (local: string, recordId: string) =>
    String(
      (await w.world.read(local, recordId)).values[
        `northstar.app:derived_state_field.machine.${local}`
      ],
    ).slice(`northstar.app:state.${local}_`.length);
  const b = DOCGEN_BILL;
  const client = (
    await w.world.invoke('custom_client_create', {
      recordId: randomUUID(),
      relations: {},
      values: { [b.field('client_name')]: 'Acme' },
    })
  ).readBack!.recordId;
  /** A work order with one line for each amount. */
  const workOrder = async (name: string, amounts: readonly string[]) => {
    const { recordId } = (
      await w.world.invoke('custom_work_order_create', {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        values: {
          [b.field('work_order_name')]: name,
          [b.field('work_order_currency')]: 'CAD',
          [b.field('work_order_po_number')]: 'PO-1',
        },
        relations: { [b.orderClient]: client },
      })
    ).readBack!;
    for (const [index, amount] of amounts.entries())
      await w.world.invoke('custom_work_order_lines_create', {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        values: {
          [b.field('work_order_lines_line_number')]: String(index + 1),
          [b.field('work_order_lines_part')]: `${name} ${String(index + 1)}`,
          [b.field('work_order_lines_amount')]: amount,
          [b.field('work_order_lines_done_on')]: new Date()
            .toISOString()
            .slice(0, 10),
        },
        relations: { [b.orderLinesParent]: recordId },
      });
    return recordId;
  };
  /** The invoice lines of one work order, and their invoice's stage. */
  const billed = async (name: string) =>
    (
      await pool.query<{ amount: string; state: string; part: string }>(
        `SELECT trim_scale(l.${w.column(b.invoiceLines, b.field('invoice_lines_amount'))})::text AS amount,
                l.${w.column(b.invoiceLines, b.field('invoice_lines_item'))} AS part,
                i.${w.column(b.invoice, 'northstar.app:derived_state_field.machine.custom_invoice')} AS state
           FROM ${w.table(b.invoiceLines)} l JOIN ${w.table(b.invoice)} i
             ON i.record_id=l.${w.relation(b.invoiceLinesParent)}
          WHERE l.archived_at IS NULL
            AND l.${w.column(b.invoiceLines, b.field('invoice_lines_item'))} LIKE $1 ORDER BY 1`,
        [`${name} %`],
      )
    ).rows;
  /** The confirmation page a person gets when they press an action. */
  const page = async (local: string, operationId: string, recordId: string) => {
    const url = `/?surface=${encodeURIComponent(`northstar.app:surface.${local}_detail`)}&record=${recordId}&${encodeURIComponent(`northstar.app:parameter.${local}_get_legal_entity_scope`)}=${COMPANY}`;
    const { queryGateway, operationGateway, operationMediation } = runtime;
    const gateways = { queryGateway, operationGateway, operationMediation };
    const press = (fields: Record<string, string>) =>
      runtime.entry.run(MANAGER, (view) =>
        submitSurfaceRuntimeIntent(view, url, fields, gateways),
      );
    const { revision } = await w.world.read(local, recordId);
    const shown = await press({
      operationId,
      recordId,
      expectedRevision: String(revision),
      idempotencyKey: randomUUID(),
    });
    return {
      ...shown,
      confirm: () =>
        press(
          Object.fromEntries(
            Array.from(
              shown.html.matchAll(
                /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
              ),
              (m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')],
            ),
          ),
        ),
      record: () =>
        runtime.entry.run(MANAGER, (view) =>
          renderSurfaceRuntimeWithData(view, url, gateways),
        ),
    };
  };
  return {
    w,
    tenantId,
    review,
    confirm,
    followUps,
    openClocks,
    stateOf,
    workOrder,
    billed,
    page,
  };
}
