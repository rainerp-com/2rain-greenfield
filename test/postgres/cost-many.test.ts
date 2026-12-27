// postgres-suite: postgres-374 (estimate 318 s)
/**
 * COST-MANY-1: more than one record type collects cost in one company.
 *
 * Requests collect cost first and take parts at cost. A later design adds
 * Visits, which collect cost and are invoiced, and lets Units collect cost.
 * Both types link to a unit; a request links to it twice.
 *
 * - The later design moves nothing: the request keeps its cost and lines.
 * - Each cost line names exactly one record, and what the records hold adds
 *   up to the cost of sales account.
 * - The unit's page shows both types by name, each once, beside its own
 *   figures, and looking posts nothing.
 * - Somebody who may not read a type, or its invoices, is told so: no 0.00.
 * - A put back that waits to post is said, and once a linked type does not
 *   collect cost it is named and the last line is no plain "Together".
 *
 * Every name is an example; no runtime code knows them.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  deriveLineStockIds,
  draftLinkedDocument,
  preparePatchForRecording,
  type LinkedDocumentChoice,
} from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { fulfillRequest } from '../helpers/builder-fulfillment.js';
import {
  enrolBuilderBooks,
  withReceiptBooks,
} from '../helpers/builder-stock-books.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { activateMapFixtureChange } from '../helpers/planner-map-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const REQUEST = 'custom_outgoing_requests';
const VISIT = 'custom_visits';
const UNIT = 'custom_units';
const BILL = 'custom_customer_bill';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
type Json = Record<string, unknown>;

const document = (
  authored: unknown,
  label: string,
  over: Partial<LinkedDocumentChoice> = {},
) => {
  const change = draftLinkedDocument(
    authored,
    NS + 'entity.location',
    label,
    'number',
    {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      columns: [{ label: 'Charge', format: 'money' }],
      headerReference: { label: 'Customer', target: NS + 'entity.party' },
      reference: { label: 'Product', target: NS + 'entity.item' },
      stock: 'demandAndTakeWithCost',
      recordCost: true,
      ...over,
    },
  );
  assert.ok(change, label + ' was not drafted');
  return change as { kind: string; patches: unknown[] };
};
const link = (from: string, label: string) => ({
  kind: 'addLink',
  entity: NS + 'entity.' + from,
  label,
  target: NS + 'entity.' + UNIT,
  required: false,
});

/** The first design: units, and requests that alone collect cost. */
function first() {
  const change = {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Units',
        companyOwnership: 'entityOwned',
        fields: [{ type: 'text', label: 'Name', required: true }],
      },
      ...document(firstPartyAuthored, 'Outgoing requests').patches,
      link(REQUEST, 'Unit'),
      link(REQUEST, 'Checked against'),
    ],
  };
  const applied = applyCustomizationPatches(
    firstPartyAuthored,
    [preparePatchForRecording(CustomizationPatchSchema.parse(change))],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return withReceiptBooks(applied.authored);
}

/** The later design: a second type with its own costs and invoice. */
const second = (authored: unknown) => ({
  kind: 'changeSet',
  patches: [
    ...document(authored, 'Visits', {
      invoice: { label: 'Customer bill', amountLabel: 'Charge', prefix: 'CB' },
    }).patches,
    link(VISIT, 'Unit'),
    { kind: 'declareJournalCostObject', entityId: NS + 'entity.' + UNIT },
  ],
});

test(
  'COST-MANY-1: two record types collect cost, each once, and a linked record shows both',
  { timeout: 900_000 },
  async (t) => {
    const authored = first();
    const compiledApplication = rentalApplication(
      authored,
      customPermissionBindings(authored),
    );
    await withEphemeralPostgres(
      'cost-many',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'cost-many';
        const app = await startComposedApplication({
          compiledApplication,
          databaseUrl,
          tenantSlug,
          port: 0,
        });
        try {
          const { runtime } = app;
          const world = worldOver(runtime, String(connection.database));
          const invoke = async (local: string, input: ImmutableJsonValue) => {
            const result = await world.invoke(local, input);
            assert.equal(
              result.outcome,
              'succeeded',
              local + JSON.stringify(result),
            );
            return result;
          };
          const scope = await runtime.entry.run(manager, (view) =>
            Promise.resolve([view.tenantId, view.environmentId, COMPANY]),
          );
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
            scope,
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            scope,
          );
          for (const [code, role] of [
            ['1100', 'receivable'],
            ['4000', 'revenue'],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, code, 'northstar.ledger:role.' + role],
            );
          const location = randomUUID();
          await invoke('location_create', {
            recordId: location,
            relations: {},
            values: {
              [NS + 'field.location_code']: 'MAIN',
              [NS + 'field.location_name']: 'Main',
              [NS + 'field.location_type']: NS + 'option.warehouse',
            },
          });
          const customer = randomUUID();
          await invoke('party_create', {
            recordId: customer,
            values: {
              [NS + 'field.party_number']: 'C-01',
              [NS + 'field.party_name']: 'Account A',
              [NS + 'field.party_contact_summary']: 'Agreed terms',
            },
          });
          const product = randomUUID();
          await invoke('item_create', {
            recordId: product,
            relations: {},
            values: {
              [NS + 'field.item_sku']: 'UNIT-1',
              [NS + 'field.item_name']: 'Sample',
              [NS + 'field.item_base_unit']: 'EA',
            },
          });
          const { recordId: unit } = await world.create(UNIT, {
            name: 'Unit 1',
          });
          const work = async (
            type: string,
            name: string,
            requested: string,
            charge: string,
            links: Record<string, string>,
          ) => {
            const { recordId } = await world.create(
              type,
              { name, currency: 'CAD' },
              { customer, location, ...links },
            );
            const line = await world.create(
              type + '_lines',
              { line_number: '1', description: 'Part', requested, charge },
              { parent: recordId, product },
            );
            await invoke(type + '_action_open', {
              recordId,
              expectedRevision: 1,
            });
            return { recordId, line: line.recordId };
          };
          const request = await work(REQUEST, 'Request 1', '6', '33.06', {
            unit,
            checked_against: unit,
          });
          const books = await enrolBuilderBooks(pool, scope, false);
          await fulfillRequest(
            world,
            pool,
            scope,
            REQUEST,
            request.recordId,
            request.line,
            product,
            location,
            true,
            books,
            {
              product: 'Sample (UNIT-1)',
              location: 'Main (MAIN)',
              record: 'Request 1',
            },
          );

          /** Every cost line of the company and the records it names. */
          const costLines = async () =>
            (
              await pool.query<{ amount: string; members: Json[] | null }>(
                `SELECT l.amount::text AS amount,s.members
                   FROM platform.ledger_lines l
                   LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
                     (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
                   JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=
                     (l.tenant_id,l.environment_id,l.company_id,l.entry_id)
                  WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
                    AND l.role_id='northstar.ledger:role.cost_of_sales'
                  ORDER BY x.entry_number,l.line_number`,
                scope,
              )
            ).rows;
          const named = (local: string, recordId: string) => [
            {
              dimensionId: 'costObject',
              entityId: NS + 'entity.' + local,
              recordId,
            },
          ];
          const pl = async (local: string, recordId: string) =>
            (await world.read(local, recordId)).costObjectProfitAndLoss as
              Json | undefined;
          const before = await pl(REQUEST, request.recordId);
          assert.deepEqual(
            (before?.totals as Json[]).map((total) => total.cost),
            ['15.00'],
          );
          assert.equal(await pl(UNIT, unit), undefined);

          // The later design, with the first type's cost already posted.
          const opened = await openCustomizeService({
            compiledApplication,
            databaseUrl,
            tenantSlug,
          });
          try {
            await activateMapFixtureChange(opened.service, second(authored));
          } finally {
            await opened.close();
          }
          assert.deepEqual(
            await pl(REQUEST, request.recordId),
            before,
            'a later design moved a cost that was already posted',
          );
          assert.deepEqual(await costLines(), [
            { amount: '1500', members: named(REQUEST, request.recordId) },
          ]);

          // The second type takes one part and is invoiced.
          const visit = await work(VISIT, 'Visit 1', '1', '70', { unit });
          const stock = deriveLineStockIds(NS + 'entity.' + VISIT + '_lines');
          const local = (id: string) => id.slice((NS + 'operation.').length);
          await invoke(local(stock.takeOperationId), {
            recordId: visit.recordId,
          });
          const [slip] = await world.list(
            stock.slipEntityId.replace(':entity.', ':query.') + '_list',
          );
          assert.ok(slip);
          await books.enable(stock.issueOperationId);
          const confirm = async (
            operationId: string,
            recordId: string,
            before?: () => Promise<unknown>,
          ) => {
            const reviewed = await runtime.entry.run(manager, (view) =>
              runtime.operationGateway.prepareIssueConfirmation(
                view,
                operationId,
                recordId,
                COMPANY,
              ),
            );
            await before?.();
            const done = await runtime.entry.run(manager, (view) =>
              runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: reviewed.review.input,
                  confirmationGrant: reviewed.grant,
                  idempotencyKey: randomUUID(),
                },
                runtime.operationMediation.issueInvocation(view, 'UI'),
              ),
            );
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          await confirm(stock.issueOperationId, slip.recordId);
          const invoice = (
            (
              await invoke(VISIT + '_customer_bill_generate', {
                recordId: visit.recordId,
                expectedRevision: 2,
              })
            ).capabilityResult as { documentId: string }
          ).documentId;
          const { rows: today } = await pool.query<{ day: string }>(
            'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
            [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
          );
          const dated = await invoke(BILL + '_update', {
            recordId: invoice,
            expectedRevision: (await world.read(BILL, invoice)).revision,
            patch: { [`${NS}field.${BILL}_document_date`]: today[0]!.day },
          });
          const lines = await world.list(`${NS}query.${BILL}_lines_list`, {
            parentScope: {
              recordId: invoice,
              relationId: `${NS}relation.${BILL}_lines_parent`,
            },
          });
          const issue = BILL + '_action_issue';
          const { postingDigest } = await previewPosting(
            pool,
            world,
            issue,
            invoice,
          );
          await invoke(issue, {
            recordId: invoice,
            expectedRevision: dated.readBack!.revision,
            arguments: {
              total: '70',
              postingDigest,
              lineSetDigest: openItemLineSetDigest(
                lines.map(({ recordId, revision }) => ({ recordId, revision })),
              ),
            },
          });

          // One record per cost line, and nothing beside the account.
          const posted = await costLines();
          assert.deepEqual(
            posted,
            [
              { amount: '1500', members: named(REQUEST, request.recordId) },
              { amount: '250', members: named(VISIT, visit.recordId) },
            ],
            'a cost line does not name exactly its own record',
          );
          const cost = async (type: string, recordId: string) =>
            ((await pl(type, recordId))?.totals as Json[]).map((x) => x.cost);
          assert.deepEqual(
            [
              await cost(REQUEST, request.recordId),
              await cost(VISIT, visit.recordId),
              await cost(UNIT, unit),
            ],
            [['15.00'], ['2.50'], []],
          );

          const books_ = async () =>
            (
              await pool.query(
                `SELECT (SELECT count(*) FROM platform.ledger_entries)::int AS entries,
                        (SELECT count(*) FROM platform.ledger_lines)::int AS lines,
                        (SELECT count(*) FROM platform.inventory_movement_facts)::int AS moves,
                        (SELECT count(*) FROM platform.trust_action_invocations WHERE outcome='DENIED')::int AS denied`,
              )
            ).rows[0] as Json;
          /** The linked table of a page: its rows, then its words. */
          const linkedOf = async (type: string, recordId: string) => {
            const response = await fetch(
              `${app.baseUrl}/?surface=${NS}surface.${type}_detail&record=${recordId}&${NS}parameter.${type}_get_legal_entity_scope=${COMPANY}`,
              manager,
            );
            const html = await response.text();
            assert.equal(response.status, 200, html);
            const part = /<div data-linked-figures>([\s\S]*?)<\/div>/u.exec(
              html,
            )?.[1];
            if (part === undefined) return null;
            return {
              rows: [
                ...part.matchAll(/<tr>((?:<td>[^<]*<\/td>)+)<\/tr>/gu),
              ].map((row) =>
                [...row[1]!.matchAll(/<td>([^<]*)<\/td>/gu)].map((c) => c[1]),
              ),
              words: part.replace(/<table>[\s\S]*<\/table>/u, ''),
            };
          };
          const quiet = await books_();
          const shown = await linkedOf(UNIT, unit);
          t.diagnostic(JSON.stringify(shown));
          assert.deepEqual(
            shown?.rows,
            [
              ['This record', 'CAD', '0.00', '0.00', '0.00'],
              ['Outgoing requests (1)', 'CAD', '0.00', '15.00', '-15.00'],
              ['Visits (1)', 'CAD', '70.00', '2.50', '67.50'],
              ['Together', 'CAD', '70.00', '17.50', '52.50'],
            ],
            'the unit does not show each linked record once',
          );
          assert.match(shown.words, /stays on that record/u);
          // Nothing belongs here and is left out, and the page says the rule.
          assert.match(
            shown.words,
            /Outgoing requests: counts only records whose Checked against or Unit names this record\./u,
          );
          assert.doesNotMatch(shown.words, /Left out:/u);
          // Nothing links to a request or a visit, so their pages say nothing.
          assert.equal(await linkedOf(REQUEST, request.recordId), null);
          assert.deepEqual(await books_(), quiet, 'looking wrote something');

          /** Runs with one permission taken from every role, then restored. */
          const without = async (
            permission: string,
            run: () => Promise<void>,
          ) => {
            const id = `${NS}permission.${permission}`;
            const revoked = await pool.query<{ role_id: string }>(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id::text',
              [scope[0], scope[1], id],
            );
            assert.ok(revoked.rowCount, 'nobody held ' + id);
            try {
              await run();
            } finally {
              await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])',
                [scope[0], scope[1], id, revoked.rows.map((r) => r.role_id)],
              );
            }
          };
          await without(BILL + '_read', async () => {
            const hidden = await linkedOf(UNIT, unit);
            assert.deepEqual(
              hidden?.rows.slice(2),
              [
                ['Visits (1)', 'CAD', 'Not shown', '2.50', 'Not shown'],
                ['Together', 'CAD', 'Not shown', '17.50', 'Not shown'],
              ],
              'an invoiced amount nobody may read is shown as a number',
            );
            assert.match(hidden.words, /are not shown to you/u);
          });
          await without(REQUEST + '_read', async () => {
            const denied = (await books_()).denied;
            const hidden = await linkedOf(UNIT, unit);
            assert.deepEqual(
              hidden?.rows,
              [
                ['This record', 'CAD', '0.00', '0.00', '0.00'],
                ['Visits (1)', 'CAD', '70.00', '2.50', '67.50'],
                ['Together', 'CAD', 'Not shown', 'Not shown', 'Not shown'],
              ],
              'a sum leaves out records nobody may read without saying so',
            );
            assert.match(hidden.words, /are not shown to you/u);
            assert.equal(
              (await books_()).denied,
              denied,
              'looking records a denied read',
            );
          });
          assert.deepEqual(await linkedOf(UNIT, unit), shown);

          // A put back whose posting waits: the cost still holds the take.
          const back = await invoke(local(stock.putBackOperationId), {
            recordId: slip.recordId,
          });
          await books.enable(stock.returnOperationId);
          // Its cost account is closed once it was reviewed: the journal waits.
          await confirm(stock.returnOperationId, back.readBack!.recordId, () =>
            pool.query(
              "UPDATE platform.ledger_accounts SET active=false WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) AND kind_role_id='northstar.ledger:role.cost_of_sales'",
              scope,
            ),
          );
          const waiting = await linkedOf(UNIT, unit);
          assert.deepEqual(waiting?.rows, shown.rows);
          assert.match(
            waiting.words,
            /1 put back of stock taken for linked records is waiting to be posted\./u,
            'a cost a waiting put back will lower is shown without saying so',
          );

          // A last design: inspections name a unit and do not collect cost.
          const last = await openCustomizeService({
            compiledApplication,
            databaseUrl,
            tenantSlug,
          });
          try {
            await activateMapFixtureChange(last.service, {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Inspections',
                  companyOwnership: 'entityOwned',
                  fields: [{ type: 'text', label: 'Name', required: true }],
                },
                link('custom_inspections', 'Unit'),
              ],
            });
          } finally {
            await last.close();
          }
          const partly = await linkedOf(UNIT, unit);
          assert.deepEqual(
            partly?.rows.at(-1),
            [
              'Together, of the records counted here',
              ...shown.rows.at(-1)!.slice(1),
            ],
            'a total that leaves a linked type out reads as complete',
          );
          assert.match(
            partly.words,
            /Left out: Inspections \(they link to this record but do not collect cost\)\./u,
          );

          // MERGE-RECORDS-1: a unit merged away keeps what its finished
          // records cost, under its own name; the one that stayed gains none.
          for (const [type, recordId] of [
            [REQUEST, request.recordId],
            [VISIT, visit.recordId],
          ] as const)
            await invoke(type + '_action_close', {
              recordId,
              expectedRevision: (await world.read(type, recordId)).revision,
            });
          const stays = (await world.create(UNIT, { name: 'Unit that stays' }))
            .recordId;
          const pair = {
            entityId: NS + 'entity.' + UNIT,
            duplicateId: unit,
            keepId: stays,
          };
          const costed = await costLines();
          const finished = [
            await world.read(REQUEST, request.recordId),
            await world.read(VISIT, visit.recordId),
          ];
          const merges = runtime.recordMerges;
          const seen = await runtime.entry.run(manager, (view) =>
            merges.preview(view, pair),
          );
          assert.ok(
            seen.kind === 'preview' && seen.confirmation,
            JSON.stringify(seen),
          );
          const merged = await runtime.entry.run(manager, (view) =>
            merges.confirm(view, {
              ...pair,
              ...seen.confirmation!,
              requestKey: randomUUID(),
            }),
          );
          assert.equal(merged.kind, 'merged', JSON.stringify(merged));
          assert.deepEqual(
            await costLines(),
            costed,
            'a merge moved a cost that was already posted',
          );
          // Both records still say what they cost, and are as they were.
          assert.deepEqual(
            [
              await cost(REQUEST, request.recordId),
              await cost(VISIT, visit.recordId),
            ],
            [['15.00'], ['2.50']],
          );
          assert.deepEqual(
            [
              await world.read(REQUEST, request.recordId),
              await world.read(VISIT, visit.recordId),
            ],
            finished,
            'a merge changed a finished record',
          );
          const gained = (await linkedOf(UNIT, stays))?.rows ?? [];
          assert.ok(
            gained.every((row) => !/15\.00|2\.50/u.test(row.join(' '))),
            'the unit that stayed counts what the other one cost',
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
