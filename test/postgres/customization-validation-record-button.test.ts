// postgres-suite: postgres-83 (estimate 589 s)
import '../helpers/use-orders-design.js';
import { requireOrderApproval } from '../helpers/require-order-approval.js';
import { popupOperationId } from '../../packages/canonical-model/src/popup-actions.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { applicationBeforeStockCountWorkflow } from '../helpers/application-before-stock-count-workflow.js';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  archivedRuntimeRead,
  assertArchivedTenantEnvelope,
  withArchivedCustomizationRuntime,
} from '../helpers/archived-customization-runtime.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { PRECEDING_SERVING_READER } from '../helpers/customization-validation-suite.js';

test(
  'a released record button opens a no-script Task, checks grants and revisions, and commits once through its declared gateway operation',
  { timeout: 600_000 },
  async () => {
    // REPORTS-1 s2 ride-along: the functional flow runs on the shipping
    // head release; the archived 39 reader has its own witness below.
    await withEphemeralPostgres(
      'customize-popup',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'customize-popup',
        };
        const app = await startComposedApplication({
          ...options,
          port: 0,
        });
        await requireOrderApproval(options);
        const opened = await openCustomizeService(options);
        try {
          const surface = 'northstar.app:surface.item_detail',
            field = 'northstar.app:field.item_description',
            operation = 'northstar.app:operation.item_update';
          const target = (await opened.service.targets()).popupActions?.find(
            (o) => o.surface === surface && o.target.kind === 'update',
          );
          assert.ok(target, 'Customize offers the Item update Task');
          const customize = new URL('/?customize', app.baseUrl);
          const post = async (
            url: URL,
            values: Record<string, string>,
            actor: 'buyer' | 'manager' = 'buyer',
          ) =>
            (
              await fetch(url, {
                method: 'POST',
                headers: {
                  origin: url.origin,
                  cookie: 'northstar-demo-actor=' + actor,
                },
                body: new URLSearchParams(values),
              })
            ).text();
          const formKey = surface + '/' + operation;
          const editor = await (
            await fetch(
              new URL(
                '/?customize&popup=' + encodeURIComponent(formKey),
                app.baseUrl,
              ),
            )
          ).text();
          assert.match(editor, /Button label/u);
          const draft = await post(customize, {
            action: 'draft',
            kind: 'addPopupActionRevision',
            popup: formKey,
            contract: target.target.contractVersion,
            label: 'Edit item note',
            predecessor: '',
            button: '',
            ['source:' + field]: 'entry',
          });
          const patchId =
            /data-customize-result="drafted" data-patch-id="([^"]+)"/u.exec(
              draft,
            )?.[1];
          assert.ok(patchId, draft.slice(-2500));
          await opened.service.approve(patchId);
          const record = app.seededRecords.find((r) =>
            r.operationId.endsWith(':operation.item_create'),
          );
          assert.ok(record);
          await opened.service.activate(patchId);
          const option = (await opened.service.targets()).popupActions!.find(
            (o) => o.surface === surface && o.target.kind === 'update',
          )!;
          const revision = option.existing[0]!;
          const url = new URL('/', app.baseUrl);
          url.searchParams.set('surface', surface);
          url.searchParams.set('record', record.recordId);
          const actualUrl = new URL((await fetch(url)).url);
          const receiptCount = async () =>
            Number(
              (
                await pool.query(
                  'SELECT count(*) FROM platform.semantic_operation_receipts WHERE tenant_id=$1 AND action_id=$2',
                  [app.runtime.identity.tenantId, operation],
                )
              ).rows[0].count,
            );
          const assistant = new OperationsAgentSession({
            immediateEdits: firstPartyImmediateEdits(),
            runtime: app.runtime,
            companyId: COMPANY,
            personHeaders: { cookie: 'northstar-demo-actor=buyer' },
            approve: () => Promise.resolve(false),
          });
          const assistantContext = () =>
            assistant.turnContext({
              surfaceId: surface,
              recordId: record.recordId,
            });
          assert.ok(
            (await assistantContext()).includes(revision.actionId),
            'the assistant resolves this record button from its release',
          );
          const start = await receiptCount();
          const button = { compositionAction: revision.actionId };
          const page = await (await fetch(actualUrl)).text();
          assert.ok(
            page.includes('value="' + revision.actionId + '"'),
            'the record offers its custom action',
          );
          const open = async () => {
            const html = await post(actualUrl, button);
            assert.match(html, /<dialog open[^>]*data-task-fallback="page"/u);
            // The press carries the record, the button and its token; the name
            // the program gives the operation is told to nobody (SMALL-CURES-1).
            const form = /<form class="composition-inputs"[^]*?<\/form>/u.exec(
              html,
            )?.[0];
            assert.ok(form, 'the Task has no form');
            assert.match(
              form,
              new RegExp(`^[^>]*action="[^"]*record=${record.recordId}&`, 'u'),
            );
            assert.ok(
              form.includes(
                `name="compositionAction" value="${revision.actionId}"`,
              ),
            );
            assert.ok(!html.includes(operation), 'the page names an operation');
            const token = /name="taskToken" value="([^"]+)"/u.exec(form)?.[1];
            assert.ok(token);
            return { ...button, taskToken: token };
          };
          const first = await open(),
            stale = await open();
          assert.equal(await receiptCount(), start);
          const result = await post(actualUrl, {
            ...first,
            taskStage: 'apply',
            [field]: 'Dock three',
          });
          assert.match(result, /Edit item note: done/u);
          assert.equal(await receiptCount(), start + 1);
          await post(actualUrl, { ...first, taskStage: 'retry' });
          assert.equal(await receiptCount(), start + 1);
          const old = await post(actualUrl, {
            ...stale,
            taskStage: 'apply',
            [field]: 'Stale value',
          });
          assert.match(old, /Task unavailable/u);
          assert.doesNotMatch(old, /Edit item note: done/u);
          assert.equal(await receiptCount(), start + 1);
          const after = await (await fetch(actualUrl)).text();
          assert.match(after, /Dock three/u);
          assert.doesNotMatch(after, /Stale value/u);
          const { popupCommand, popupOptionId } =
            await import('../../packages/customization/src/popup-revision.js');
          const place = (await opened.service.targets()).popupActions!.find(
            (o) =>
              popupOperationId(o)?.endsWith(
                ':operation.purchase_order_release',
              ),
          )!;
          const send = popupCommand([place], {
            option: popupOptionId(place),
            label: 'Send to vendor',
            inputs: [
              {
                binding: place.fields[0]!.id,
                source: 'constant',
                value: 'Dock <3>',
              },
            ],
          });
          const approved = await opened.service.draft(send, 'visualBuilder');
          assert.ok(approved.status === 'drafted', JSON.stringify(approved));
          await opened.service.approve(approved.patchId);
          await opened.service.activate(approved.patchId);
          const world = worldOver(app.runtime, String(connection.database));
          const supplier = app.seededRecords.find((r) =>
            r.operationId.endsWith(':operation.party_create'),
          )!.recordId;
          await world.invoke('party_role_create', {
            recordId: randomUUID(),
            values: {
              'northstar.app:field.party_role_kind':
                'northstar.app:option.supplier',
              'northstar.app:field.party_role_status':
                'northstar.app:option.active',
            },
            relations: {
              'northstar.app:relation.party_role_party': supplier,
            },
          });
          const order = await world.create('purchase_order', {
            supplier_party_id: supplier,
            order_date: new Date().toISOString(),
            currency: 'CAD',
          });
          await world.create(
            'purchase_order_line',
            {
              line_number: '1',
              item_id: record.recordId,
              ordered_quantity: '1',
              unit_price: '5',
            },
            { order: order.recordId },
          );
          const po = new URL('/', app.baseUrl);
          po.searchParams.set('surface', place.surface);
          po.searchParams.set('record', order.recordId);
          po.searchParams.set(
            'northstar.app:parameter.commercial_purchase_order_get_legal_entity_scope',
            COMPANY,
          );
          const poUrl = new URL((await fetch(po)).url);
          const launch = { compositionAction: send.actionId };
          const openedTask = await post(poUrl, launch);
          const taskToken = /name="taskToken" value="([^"]+)"/u.exec(
            openedTask,
          )?.[1];
          assert.ok(taskToken, openedTask.slice(-900));
          let task = { ...launch, taskToken };
          assert.doesNotMatch(
            await post(poUrl, { ...task, taskStage: 'apply' }),
            /Send to vendor: done/u,
          );
          const review = async () => {
            const html = await post(poUrl, {
              ...task,
              taskStage: 'prepare',
            });
            assert.match(html, /Fixed value/u);
            assert.match(html, /Dock &lt;3&gt;/u);
            const id = /name="preparedId" value="([^"]+)"/u.exec(html)?.[1];
            assert.ok(id);
            return id;
          };
          const oldPreparation = await review();
          await post(poUrl, { ...task, taskStage: 'edit' });
          assert.doesNotMatch(
            await post(poUrl, {
              ...task,
              taskStage: 'confirm',
              preparedId: oldPreparation,
            }),
            /Send to vendor: done/u,
          );
          const requested = await post(poUrl, {
            ...task,
            taskStage: 'requestApproval',
            preparedId: await review(),
          });
          assert.match(requested, /Approval requested/u);
          const worklist = new URL('/?recordApprovals', app.baseUrl);
          // Without a list of the company's own the address names the record that
          // waits, and the record itself shows what is asked.
          const waits = await (
            await fetch(worklist, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            })
          ).text();
          assert.match(waits, /data-waits/u);
          assert.ok(waits.includes(order.recordId));
          const decisions = await (
            await fetch(poUrl, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            })
          ).text();
          assert.match(decisions, /Dock &lt;3&gt;/u);
          const approvalId = /name="approvalId" value="([^"]+)"/u.exec(
            decisions,
          )?.[1];
          assert.ok(approvalId);
          const decided = await post(
            worklist,
            {
              approvalId,
              decision: 'APPROVED',
              reason: 'Approved for delivery',
            },
            'manager',
          );
          assert.match(decided, /Decision recorded/u);
          const reopenedTask = await post(poUrl, launch);
          const placementToken = /name="taskToken" value="([^"]+)"/u.exec(
            reopenedTask,
          )?.[1];
          assert.ok(placementToken, reopenedTask.slice(-900));
          task = { ...launch, taskToken: placementToken };
          const completed = await post(poUrl, {
            ...task,
            taskStage: 'confirm',
            preparedId: await review(),
          });
          assert.match(completed, /Send to vendor: done/u);
          const placed = await world.read('purchase_order', order.recordId);
          assert.equal(
            placed.values[
              'northstar.app:derived_state_field.machine.purchase_order_lifecycle'
            ],
            'northstar.app:state.purchase_order_released',
          );
          const restrict = await opened.service.draft(
            {
              kind: 'narrowPermission',
              roleKey: 'local-demo-full-release',
              target: { kind: 'operation', id: operation },
            },
            'visualBuilder',
          );
          assert.ok(restrict.status === 'drafted', JSON.stringify(restrict));
          await opened.service.approve(restrict.patchId);
          await opened.service.activate(restrict.patchId);
          const denied = await opened.service.draft(
            {
              ...revision,
              kind: 'addPopupActionRevision',
              revisionId: randomUUID(),
              predecessor: revision.revisionId,
            },
            'visualBuilder',
          );
          assert.ok(
            denied.status === 'refused' &&
              denied.code === 'CUSTOMIZE_POPUP_OPERATION_DENIED',
            JSON.stringify(denied),
          );
          assert.ok(
            !(await (await fetch(actualUrl)).text()).includes(
              'value="' + revision.actionId + '"',
            ),
          );
          assert.ok(
            !(await assistantContext()).includes(revision.actionId),
            'the assistant also withholds the restricted button',
          );
          assert.doesNotMatch(
            await post(actualUrl, button),
            /name="taskToken"/u,
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'a preceding serving reader admits the same tenant until Board activation',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'customize-board-reader',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'customize-board-reader',
          // Query-catalog rung 6 (DOCS-1's optional dependencies) is above
          // this reader too; the fixture leaves them out so only the Board
          // rung is measured.
          compiledApplication: applicationBeforeStockCountWorkflow().release,
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const { defaultBoardChoices, draftBoardRevision } =
            await import('../../packages/customization/src/board-revision.js');
          const { BOARD_READER } =
            await import('../../packages/canonical-model/src/board.js');
          const target = (await opened.service.targets()).boards?.find(
            (t) => t.frame.entityId === 'northstar.app:entity.purchase_order',
          );
          assert.ok(target);
          const revision = draftBoardRevision(
            target,
            'Purchase order board',
            defaultBoardChoices(target),
          );
          const draft = await opened.service.draft(revision, 'visualBuilder');
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await opened.service.approve(draft.patchId);
          await withArchivedCustomizationRuntime(
            PRECEDING_SERVING_READER,
            async (run) => {
              await assertArchivedTenantEnvelope(run);
              const read = () =>
                archivedRuntimeRead(run, {
                  databaseUrl: options.databaseUrl,
                  identity: app.runtime.identity,
                });
              assert.equal((await read()).outcome, 'loaded');
              await opened.service.activate(draft.patchId);
              const refused = await read();
              assert.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
              assert.ok(
                refused.message?.includes(
                  'surface-manifest requires version ' +
                    BOARD_READER +
                    ' and this runtime supports ' +
                    (BOARD_READER - 1),
                ),
                refused.message,
              );
              const url = new URL('/', app.baseUrl);
              url.searchParams.set('surface', revision.surfaceId);
              const response = await fetch(url);
              const html = await response.text();
              assert.equal(
                response.status,
                200,
                html.match(/data-diagnostic-code="[^"]+"/u)?.[0] ??
                  html.replace(/<[^>]+>/gu, ' ').slice(-900),
              );
              assert.match(html, /<h1[^>]*>Purchase order board<\/h1>/u);
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
