// postgres-suite: postgres-471 (estimate 238 s)
/**
 * RESOURCE-ALLOCATION-1 (review ruling): a released booking role is enforced
 * by EACH real writer of a lifecycle state column, driven end to end through
 * the runtime (north_star_module_runtime grant, the writer's own transaction
 * and row lock), not by a synthetic call of the check.
 *
 * One release, built only from Customize members over the first-party base:
 * - a repair order whose lines take parts from stock (`declareLineStock`):
 *   its parts slip is confirmed by the document stock writer
 *   (document-stock.ts, Ready -> Taken) and an earlier day's waiting slip is
 *   discarded by the next Take (line-stock-draft.ts, Ready -> Discarded);
 * - a receipt with an open-item role and a posting rule (`declareOpenItem`,
 *   `declareOpenItemPosting`): Issue posts it (open-item-capability-executor
 *   .ts, Draft -> Open);
 * - a Bay, bookable (`declareBookableResource`), booked by the slip and by
 *   the receipt (`declareBookingSlot`), each role limited to the state before
 *   the writer's move with `release` (`limitBookingStates`).
 * Each writer is refused while the Bay is live and nothing moves; once the
 * booking is cancelled it goes through. Archive is refused while live.
 *
 * Purchasing (purchasing-order-lifecycle.ts), fulfilment
 * (fulfillment-lifecycle.ts) and settlement (settlement-capability-executor
 * .ts) move only the platform sales order and purchase order. Neither is a
 * record type an owner can give a booking role, so no booking can ever be
 * live on a record those writers move: the last test pins that refusal at
 * the Customize door. The generic move (module-runtime-interpreter.ts) is
 * driven end to end in resource-allocation.test.ts. Controls:
 * test/evidence/RESOURCE-ALLOCATION-1.expected-red.json.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import pg, { escapeIdentifier } from 'pg';

import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingStatesTargets,
  CustomizationPatchSchema,
  draftBookableResource,
  draftBookingSlot,
  draftBookingStates,
  preparePatchForRecording,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
  type AgentWorlds,
} from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { hostChange, lineStockMember } from '../helpers/line-stock-fixture.js';
import { declareItem } from '../helpers/open-item-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';

type Row = Record<string, unknown>;
type World = AgentWorld & { close(): Promise<void> };
const id = (local: string) => `${NS}:${local}`;
const entity = (local: string) => id(`entity.custom_${local}`);
const field = (local: string) => id(`field.custom_${local}`);
const relation = (local: string) => id(`relation.custom_${local}`);
const SLIP = 'repair_order_lines_stock_slip';
const RECEIPT = 'receipt';
/** Each owner's role, held only in the state before its writer's move. */
const OWNERS = [
  [SLIP, 'Ready'],
  [RECEIPT, 'Draft'],
] as const;
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const day = '2031-05-06';

const prep = (patch: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(patch));

function applied(base: Row, chain: readonly CustomizationPatch[]): Row {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result).slice(0, 800),
  );
  return (result as { authored: Row }).authored;
}

/** The application: three owner-built record types and one bookable Bay. */
function writersChain(base: Row): CustomizationPatch[] {
  const chain: CustomizationPatch[] = [
    // PARTS-FROM-STOCK: the repair order and "Lines take stock" (its slip).
    prep(hostChange()),
    prep(lineStockMember({ noun: 'parts' })),
    // OPEN-ITEM-1: a receipt with an open-item role and a posting rule.
    prep({
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Account',
          companyOwnership: 'tenantShared',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addRecordType',
          label: 'Receipt',
          companyOwnership: 'entityOwned',
          fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Number', type: 'text' },
            { label: 'Document date', type: 'date' },
            { label: 'Amount', ...money },
            ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
              label,
              ...money,
            })),
          ],
        },
        {
          kind: 'declareLifecycle',
          entity: entity(RECEIPT),
          initial: 'Draft',
          states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map(
            (label) => ({ label }),
          ),
          transitions: [
            { label: 'Issue', from: 'Draft', to: 'Open' },
            { label: 'Void', from: 'Open', to: 'Void' },
          ],
        },
        {
          kind: 'addLink',
          entity: entity(RECEIPT),
          label: 'Account',
          target: entity('account'),
          required: true,
        },
        {
          ...declareItem(RECEIPT, 'credit', {
            amountField: field('receipt_amount'),
          }),
          documentDateField: field('receipt_document_date'),
        },
        {
          kind: 'declareOpenItemPosting',
          entity: entity(RECEIPT),
          defaultRoleId: 'northstar.ledger:role.undeposited_funds',
          allowedRoleIds: ['northstar.ledger:role.undeposited_funds'],
        },
      ],
    }),
    prep({
      kind: 'addRecordType',
      label: 'Bay',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    }),
  ];
  const resource = draftBookableResource(
    bookableResourceTargets(applied(base, chain) as never),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity('bay') },
    },
  );
  const withResource = applied(base, [...chain, resource]);
  chain.push(
    resource,
    ...OWNERS.map(([owner]) =>
      draftBookingSlot(
        bookableResourceTargets(withResource as never),
        bookingOwnerTargets(withResource as never),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: entity(owner),
            resourceEntityId: entity('bay'),
            role: 'bay',
            roleLabel: 'Bay',
          },
        },
        [resource],
      ),
    ),
  );
  for (const [owner, state] of OWNERS)
    chain.push(
      ...draftBookingStates(bookingStatesTargets(applied(base, chain)), {
        kind: 'limitBookingStates',
        bookingStates: {
          action: 'limit',
          slotId: id(`slot.custom_${owner}_bay`),
          states: [state],
          release: true,
        },
      }),
    );
  return chain;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
function writersRelease() {
  if (!fixture) {
    const base = JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Row;
    const authored = applied(base, writersChain(base));
    authored.package = base.package;
    fixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}

let worlds!: AgentWorlds;
let release!: () => void;
let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('allocation-writers', async (w) => {
      worlds = w;
      ready();
      await new Promise<void>((done) => (release = done));
    }).catch(failed);
  });
});
after(async () => {
  release?.();
  await running;
});

const fresh = (name: string) =>
  worlds.fresh(name, writersRelease()) as Promise<World>;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
type Booking = { bookingId: string; revision: number; state: string };
const ok = <T extends { outcome: string }>(result: T) => {
  assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  return result;
};
/** The refusal, as text: a thrown error with its own fields, or the envelope. */
const attempt = (pending: Promise<unknown>) =>
  pending.then(
    (value) => JSON.stringify(value),
    (error: unknown) =>
      JSON.stringify(error, Object.getOwnPropertyNames(error as object)),
  );
const RELEASE_REQUIRED = /bookingReleaseRequired|Cancel or return the booking/u;
/**
 * HIRE-RIGHT-1 (claim 6): `require_record_archivable` (0088) still refuses, and
 * the refusal says why and the way out. That way out is on the record's page.
 * `frozen`: the type's own rule refuses it in this state too, booked or not, so
 * the page has no such button (SMALL-CURES-1).
 */
async function archiveRefusedForItsBooking(
  w: World,
  owner: string,
  recordId: string,
  archive: Promise<unknown>,
  frozen = false,
) {
  const refused = await archive.then(
    (value) => ({ code: null, message: JSON.stringify(value) }),
    (error: unknown) => error as { code: unknown; message: string },
  );
  assert.deepEqual(
    [refused.code, refused.message],
    [
      'MODULE_ARCHIVE_BOOKED',
      'This record still has a booking. Cancel the booking first, then archive the record. Nothing was changed.',
    ],
    `a ${owner} was archived while its Bay was live`,
  );
  // On a page with stages the booking's buttons are in its actions menu.
  const type = `custom_${owner}`;
  const { queryGateway, operationGateway, operationMediation } = w.runtime;
  const gateways = { queryGateway, operationGateway, operationMediation };
  const url = `/?surface=${encodeURIComponent(id(`surface.${type}_detail`))}&record=${recordId}&${encodeURIComponent(id(`parameter.${type}_get_legal_entity_scope`))}=${COMPANY}`;
  const page = await w.runtime.entry.run(MANAGER, (view) =>
    renderSurfaceRuntimeWithData(view, url, gateways),
  );
  const cancel = /<(?:button|a)[^>]*>Cancel Bay<\/(?:button|a)>/u;
  assert.match(
    page.html,
    cancel,
    'the page offers no way to cancel the booking',
  );
  // SMALL-FIXES-269: Archive pressed and confirmed on that page is answered on
  // it, in words, beside the button that cancels the booking.
  const operation = id(`operation.${type}_archive`);
  if (frozen) {
    assert.ok(
      !page.html.includes(operation),
      `the page of the ${owner} offers an Archive that is always refused`,
    );
    return;
  }
  const press = async (html: string, holding: string) => {
    const form = html
      .split('<form')
      .find((one) => one.split('</form>')[0]!.includes(holding));
    assert.ok(form, `the page of the ${owner} offers no Archive`);
    const fields = Object.fromEntries(
      [
        ...form
          .split('</form>')[0]!
          .matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gu),
      ].map(([, name, value]) => [name!, value!]),
    );
    return w.runtime.entry.run(MANAGER, (view) =>
      submitSurfaceRuntimeIntent(view, url, fields, gateways),
    );
  };
  const review = await press(page.html, `value="${operation}"`);
  const answer = await press(review.html, 'confirmationGrant');
  assert.equal(answer.statusCode, 422, answer.html.slice(0, 2000));
  assert.ok(
    answer.html.includes(refused.message),
    'the page does not say why the record stays',
  );
  assert.match(
    answer.html,
    cancel,
    'the refusal of an archive stands on a page without the way out',
  );
}

/** A Bay held and confirmed on the record, 09:00 plus `hour`. */
async function bookBay(
  w: World,
  owner: string,
  recordId: string,
  hour: number,
) {
  const bay = await w.create('custom_bay', { name: `Bay ${hour}` });
  const at = (h: number) => `${day}T${String(h).padStart(2, '0')}:00`;
  const held = ok(
    await w.invoke(`custom_${owner}_bay_hold`, {
      recordId,
      expectedRevision: (await w.read(`custom_${owner}`, recordId)).revision,
      arguments: {
        resourceId: bay.recordId,
        quantity: '1',
        interval: { kind: 'time', start: at(9 + hour), end: at(10 + hour) },
      },
    }),
  ).capabilityResult as Booking;
  assert.equal(held.state, 'hold');
  const command = async (verb: 'confirm' | 'cancel', revision: number) =>
    ok(
      await w.invoke(`custom_${owner}_bay_${verb}`, {
        recordId,
        expectedRevision: (await w.read(`custom_${owner}`, recordId)).revision,
        arguments: {
          bookingId: held.bookingId,
          bookingRevision: revision,
          ...(verb === 'cancel' ? { reason: null } : {}),
        },
      }),
    );
  await command('confirm', held.revision);
  return { cancel: () => command('cancel', held.revision + 1) };
}

const live = (admin: pg.Pool, recordId: string) =>
  admin
    .query<{ n: number }>(
      `SELECT count(*)::int AS n FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`,
      [recordId],
    )
    .then((r) => r.rows[0]!.n);
const stateOf = async (w: World, owner: string, recordId: string) =>
  (await w.read(`custom_${owner}`, recordId)).values[
    id(`derived_state_field.machine.custom_${owner}`)
  ];
const stateId = (owner: string, label: string) =>
  id(`state.custom_${owner}_${label}`);

/** The physical table and columns of a record type, from the active plan. */
async function storagePlan(admin: pg.Pool) {
  const { rows } = await admin.query<{
    plan: {
      entities: {
        entityId: string;
        physicalTableName: string;
        columns: { canonicalFieldId: string; physicalName: string }[];
      }[];
      relations: {
        relationId: string;
        relationColumn: { physicalName: string };
      }[];
    };
  }>(
    `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
       FROM platform.active_release_pointers p
       JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
       JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
       JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
        AND blob.artifact_kind = 'projectionChunk'
      WHERE projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
  );
  const plan = rows[0]!.plan;
  const of = (entityId: string) =>
    plan.entities.find((e) => e.entityId === entityId)!;
  return {
    table: (entityId: string) =>
      `north_star_module.${escapeIdentifier(of(entityId).physicalTableName)}`,
    column: (entityId: string, fieldId: string) =>
      escapeIdentifier(
        of(entityId).columns.find((c) => c.canonicalFieldId === fieldId)!
          .physicalName,
      ),
    relation: (relationId: string) =>
      escapeIdentifier(
        plan.relations.find((r) => r.relationId === relationId)!.relationColumn
          .physicalName,
      ),
  };
}

test('document stock and line stock: a parts slip holding a Bay is neither confirmed nor discarded; once the Bay is given back both go through', async () => {
  const w = await fresh('allocation-writers-stock');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const ns = `${NS}:`;
    // The item and location from the demo seed, and opening stock there.
    const seed = composedApplicationSeed('distributor');
    const seeded = (kind: string) =>
      seed.find((r) => r.operationId === `${ns}operation.${kind}_create`)!
        .recordId;
    const item = seeded('item');
    const van = seeded('location');
    const baseUnit = String(
      (await w.read('item', item)).values[`${ns}field.item_base_unit`],
    );
    const review = (record: string, operationId: string) =>
      w.runtime.entry.run(MANAGER, (view) =>
        w.runtime.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          record,
          COMPANY,
        ),
      );
    const post = (
      reviewed: Awaited<ReturnType<typeof review>>,
      operationId: string,
    ) =>
      w.runtime.entry.run(MANAGER, (view) =>
        w.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: randomUUID(),
          },
          w.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
    {
      const opening = randomUUID();
      const effective = new Date().toISOString();
      await w.create(
        'inventory_transaction',
        {
          actor_id: 'fixture',
          effective_at: effective,
          recorded_at: effective,
          reason_code: 'SETUP',
          reason_narrative: 'Opening balance',
          source_id: opening,
          source_type: 'inventoryTransaction',
          state: `${ns}option.inventory_transaction_state_draft`,
          type: `${ns}option.inventory_transaction_type_adjustment`,
        },
        {},
        opening,
      );
      await w.create(
        'inventory_transaction_line',
        {
          item_id: item,
          to_location_id: van,
          line_number: '1',
          quantity: '10',
          unit_id: baseUnit,
        },
        { transaction: opening },
      );
      const op = `${ns}operation.inventory_transaction_post`;
      const needsReview = await w.runtime.entry.run(MANAGER, async (view) =>
        requiresIssueReview(view, op),
      );
      ok(
        needsReview
          ? await post(await review(opening, op), op)
          : await w.invoke('inventory_transaction_post', {
              recordId: opening,
              expectedRevision: 1,
            }),
      );
    }
    const order = async (name: string) => {
      const recordId = randomUUID();
      ok(
        await w.invoke('custom_repair_order_create', {
          recordId,
          legalEntityId: COMPANY,
          values: { [field('repair_order_name')]: name },
          relations: { [relation('repair_order_take_from')]: van },
        }),
      );
      ok(
        await w.invoke('custom_repair_order_lines_create', {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [field('repair_order_lines_line_number')]: '1',
            [field('repair_order_lines_description')]: 'Hose',
            [field('repair_order_lines_qty')]: '1',
          },
          relations: {
            [relation('repair_order_lines_parent')]: recordId,
            [relation('repair_order_lines_item')]: item,
          },
        }),
      );
      return recordId;
    };
    const take = (recordId: string) =>
      w.invoke('custom_repair_order_lines_stock_draft_take', { recordId });
    const s = await storagePlan(admin);
    const SLIP_ENTITY = entity(SLIP);
    const slips = async (recordId: string) =>
      (
        await admin.query<{ id: string; name: string; state: string }>(
          `SELECT record_id::text AS id,
                  ${s.column(SLIP_ENTITY, field(`${SLIP}_name`))} AS name,
                  ${s.column(SLIP_ENTITY, id(`derived_state_field.machine.custom_${SLIP}`))} AS state
             FROM ${s.table(SLIP_ENTITY)}
            WHERE ${s.relation(relation(`${SLIP}_repair_order`))} = $1
            ORDER BY 2`,
          [recordId],
        )
      ).rows;
    const movements = (slipId: string) =>
      admin
        .query<{ n: number }>(
          'SELECT count(*)::int AS n FROM platform.inventory_movement_facts WHERE source_record_id=$1',
          [slipId],
        )
        .then((r) => r.rows[0]!.n);
    const READY = stateId(SLIP, 'ready');
    const ISSUE = id(`operation.custom_${SLIP}_take`);

    // Document stock (document-stock.ts): confirming the slip, Ready -> Taken.
    const first = await order('RP-1');
    ok(await take(first));
    const [slip] = await slips(first);
    assert.equal(slip?.state, READY);
    const bay = await bookBay(w, SLIP, slip!.id, 0);
    const refused = await attempt(
      (async () => post(await review(slip!.id, ISSUE), ISSUE))(),
    );
    assert.match(
      refused,
      RELEASE_REQUIRED,
      'document stock confirmed a parts slip out of Ready while its Bay was live',
    );
    assert.equal(await stateOf(w, SLIP, slip!.id), READY);
    assert.equal(await live(admin, slip!.id), 1);
    assert.equal(await movements(slip!.id), 0, 'stock moved on a refusal');
    // Archive, through the runtime: refused while the Bay is live.
    await archiveRefusedForItsBooking(
      w,
      SLIP,
      slip!.id,
      w.invoke(`custom_${SLIP}_archive`, {
        recordId: slip!.id,
        expectedRevision: (await w.read(`custom_${SLIP}`, slip!.id)).revision,
      }),
      true,
    );
    assert.equal(await stateOf(w, SLIP, slip!.id), READY);
    assert.equal(await live(admin, slip!.id), 1);
    await bay.cancel();
    // Without a booking its own rule still refuses it: a Ready slip is frozen.
    const stillRefused = await attempt(
      (async () =>
        w.invoke(`custom_${SLIP}_archive`, {
          recordId: slip!.id,
          expectedRevision: (await w.read(`custom_${SLIP}`, slip!.id)).revision,
        }))(),
    );
    assert.match(stillRefused, /PRECONDITION/u);
    assert.equal(await stateOf(w, SLIP, slip!.id), READY);
    ok(await post(await review(slip!.id, ISSUE), ISSUE));
    assert.equal(await stateOf(w, SLIP, slip!.id), stateId(SLIP, 'taken'));
    assert.equal(await movements(slip!.id), 1);

    // Line stock (line-stock-draft.ts): the next Take discards an earlier
    // day's waiting slip, Ready -> Discarded.
    const second = await order('RP-2');
    ok(await take(second));
    const [waiting] = await slips(second);
    const kept = await bookBay(w, SLIP, waiting!.id, 2);
    // Prepared on an earlier day (no clock is moved; line-stock.test.ts C17).
    const at = s.column(SLIP_ENTITY, field(`${SLIP}_taken_at`));
    await admin.query(
      `UPDATE ${s.table(SLIP_ENTITY)} SET ${at} = ${at} - interval '1 day' WHERE record_id = $1`,
      [waiting!.id],
    );
    assert.match(
      await attempt(take(second)),
      RELEASE_REQUIRED,
      "line stock discarded an earlier day's parts slip while its Bay was live",
    );
    assert.deepEqual(
      (await slips(second)).map((x) => [x.name, x.state]),
      [['RP-2/1', READY]],
      'nothing moved and no slip was prepared',
    );
    assert.equal(await live(admin, waiting!.id), 1);
    await kept.cancel();
    ok(await take(second));
    assert.deepEqual(
      (await slips(second)).map((x) => [x.name, x.state]),
      [
        ['RP-2/1', stateId(SLIP, 'discarded')],
        ['RP-2/2', READY],
      ],
    );
  } finally {
    await admin.end();
    await w.close();
  }
});

test('posting: a receipt holding a Bay is not issued (no journal); once the Bay is given back it posts', async () => {
  const w = await fresh('allocation-writers-posting');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const { rows } = await admin.query<{ t: string; e: string }>(
      'SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.active_release_pointers LIMIT 1',
    );
    const scope = [rows[0]!.t, rows[0]!.e];
    // The company's books, as the open-item posting tests open them.
    if (
      !(
        await admin.query(
          'SELECT 1 FROM platform.ledger_companies WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3',
          [...scope, COMPANY],
        )
      ).rowCount
    ) {
      await admin.query(
        'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)',
        [...scope, COMPANY, '2000-01-01'],
      );
      await admin.query(
        'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
        [...scope, COMPANY],
      );
    }
    for (const [code, kind] of [
      ['1100', 'receivable'],
      ['1050', 'undeposited_funds'],
    ] as const)
      if (
        !(
          await admin.query(
            'SELECT 1 FROM platform.ledger_accounts WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND kind_role_id=$4 AND active',
            [...scope, COMPANY, `northstar.ledger:role.${kind}`],
          )
        ).rowCount
      )
        await admin.query(
          'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
          [...scope, COMPANY, `9${code}`, `northstar.ledger:role.${kind}`],
        );
    const account = randomUUID();
    ok(
      await w.invoke('custom_account_create', {
        recordId: account,
        values: { [field('account_name')]: 'Account' },
        relations: {},
      }),
    );
    const draft = async () => {
      const recordId = randomUUID();
      ok(
        await w.invoke('custom_receipt_create', {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [field('receipt_name')]: 'Receipt',
            [field('receipt_currency')]: 'CAD',
            [field('receipt_document_date')]: '2020-05-03',
            [field('receipt_amount')]: '5',
          },
          relations: { [relation('receipt_account')]: account },
        }),
      );
      return recordId;
    };
    const issue = async (recordId: string) =>
      w.invoke('custom_receipt_action_issue', {
        recordId,
        expectedRevision: (await w.read('custom_receipt', recordId)).revision,
        arguments: {
          total: '5',
          postingDigest: (
            await previewPosting(
              admin,
              w as never,
              'custom_receipt_action_issue',
              recordId,
            )
          ).postingDigest,
        },
      });
    const journal = (recordId: string) =>
      admin
        .query<{ n: number }>(
          'SELECT count(*)::int AS n FROM platform.ledger_entries WHERE record_id=$1',
          [recordId],
        )
        .then((r) => r.rows[0]!.n);
    const DRAFT = stateId(RECEIPT, 'draft');

    const receipt = await draft();
    const bay = await bookBay(w, RECEIPT, receipt, 0);
    assert.match(
      await attempt(issue(receipt)),
      RELEASE_REQUIRED,
      'posting issued a receipt out of Draft while its Bay was live',
    );
    assert.equal(await stateOf(w, RECEIPT, receipt), DRAFT);
    assert.equal(await live(admin, receipt), 1);
    assert.equal(await journal(receipt), 0, 'a refused issue was journalled');
    await bay.cancel();
    ok(await issue(receipt));
    assert.equal(await stateOf(w, RECEIPT, receipt), stateId(RECEIPT, 'open'));
    assert.ok((await journal(receipt)) > 0, 'the issue was not journalled');

    // Archive end to end: refused while the Bay is live, archived after.
    const other = await draft();
    const held = await bookBay(w, RECEIPT, other, 2);
    const archive = async () =>
      w.invoke('custom_receipt_archive', {
        recordId: other,
        expectedRevision: (await w.read('custom_receipt', other)).revision,
      });
    await archiveRefusedForItsBooking(w, RECEIPT, other, archive());
    assert.equal(await live(admin, other), 1);
    await held.cancel();
    ok(await archive());
  } finally {
    await admin.end();
    await w.close();
  }
});

test('purchasing, fulfilment and settlement move only the platform orders, which no owner can give a booking role', () => {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const authored = applied(base, writersChain(base));
  const owners = bookingOwnerTargets(authored as never).map((o) => o.entityId);
  for (const order of ['sales_order', 'purchase_order']) {
    const entityId = id(`entity.${order}`);
    assert.ok(
      !owners.includes(entityId),
      `${order} is offered as a booking owner; drive its writer here`,
    );
    assert.throws(
      () =>
        draftBookingSlot(
          bookableResourceTargets(authored as never),
          bookingOwnerTargets(authored as never),
          {
            kind: 'declareBookingSlot',
            bookingSlot: {
              action: 'declare',
              ownerEntityId: entityId,
              resourceEntityId: entity('bay'),
              role: 'bay',
              roleLabel: 'Bay',
            },
          },
        ),
      `a booking role was drafted on ${order}`,
    );
  }
  // And the owners this file drives are offered.
  for (const [owner] of OWNERS) assert.ok(owners.includes(entity(owner)));
});
