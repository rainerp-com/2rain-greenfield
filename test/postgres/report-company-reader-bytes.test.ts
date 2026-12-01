// postgres-suite: postgres-49 (estimate 182 s)
import { STAGED_CHANGE_WRITER_OPERATION_READER } from '../../packages/canonical-model/src/move-approval.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  openCustomizeService,
  openComposedApplicationRuntime,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  COMPANY_ACCESS_INDEX,
  COMPANY_ACCESS_INDEX_READER,
} from '../../packages/canonical-model/src/index.js';
import { POPUP_READER } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  compileInSandbox,
  CustomizationPatchSchema,
  parseSerializedRelease,
  serializeRelease,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { AuthenticatedIdentity } from '../../packages/runtime/src/request-context.js';
import { recordedPatch } from '../helpers/customization-patch-record.js';
import { withArchivedCustomizationRuntime } from '../helpers/archived-runtime-process.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  acknowledgementForBase,
  reportsPredecessor,
  readReportsPredecessor,
} from '../helpers/reports-preceding-release.js';
import {
  archivedQuery,
  assertStoredBytes,
} from '../helpers/report-company-reader-suite.js';

test(
  'persisted first-party and pre-key company bytes agree, and the preceding reader answers a query before refusing a newly indexed company type',
  { timeout: 900_000 },
  async () => {
    const path = 'apps/web/release/app.authored.json';
    const compiledApplication = readReportsPredecessor(
      'apps/web/release/app.compiled.json',
    );
    const tip = serializeRelease(
      parseCompiledApplication(compiledApplication).application,
    );
    await withEphemeralPostgres(
      'report-company-reader',
      async ({ pool, connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'report-company-reader',
          compiledApplication,
        };
        await withArchivedCustomizationRuntime(
          reportsPredecessor,
          async (run) => {
            // The historical writer needs its own migration schema.
            const boot = (await run(
              `
          import {readFile} from 'node:fs/promises';
          import {openCustomizeService,startComposedApplication} from './apps/api/src/composition-root.ts';
          const options=JSON.parse(await readFile(process.argv[2],'utf8'));
          const app=await startComposedApplication({...options,port:0,purchaseOrdersRequireApproval:true});
          try {
            const opened=await openCustomizeService(options);
            try {
              const placeOrder=(await opened.service.targets()).popupActions?.find(
                (option)=>option.label==='Place order',
              );
              console.log(JSON.stringify({
                identity:app.runtime.identity,releaseId:app.runtime.activeReleaseId,placeOrder,
              }));
            } finally {await opened.close();}
          } finally {await app.close();}
        `,
              options,
            )) as {
              identity: AuthenticatedIdentity;
              releaseId: string;
              placeOrder?: Parameters<typeof popupCommand>[0][number];
            };
            const readInput = {
              identity: boot.identity,
              databaseUrl: options.databaseUrl,
            };
            await assertStoredBytes(pool, boot.releaseId, tip);
            const control = (await run(archivedQuery, readInput)) as {
              outcome: string;
              ids: string[];
            };
            assert.equal(control.outcome, 'answered', JSON.stringify(control));
            assert.ok(
              control.ids.length > 0,
              'the scoped company list actually returned a company',
            );
            const change = CustomizationPatchSchema.parse({
              kind: 'addRecordType',
              companyOwnership: 'entityOwned',
              label: 'Historical inspection',
              fields: [{ type: 'text', label: 'Name' }],
            });
            const { placeOrder } = boot;
            assert.ok(placeOrder);
            const popup = popupCommand([placeOrder], {
              option: popupOptionId(placeOrder),
              label: 'Send to vendor',
              inputs: placeOrder.fields.map((field) => ({
                binding: field.id,
                source: 'entry',
              })),
            });
            const historical = (await run(
              `
          import {readFile} from 'node:fs/promises';
          import {openCustomizeService} from './apps/api/src/composition-root.ts';
          const {options,chain}=JSON.parse(await readFile(process.argv[2],'utf8'));
          const opened=await openCustomizeService(options);
          try {
            const patchIds=[];
            for(const change of chain) {
              const draft=await opened.service.draft(change,'visualBuilder');
              if(draft.status!=='drafted')throw new Error(JSON.stringify(draft));
              await opened.service.approve(draft.patchId);
              await opened.service.activate(draft.patchId);
              patchIds.push(draft.patchId);
            }
            console.log(JSON.stringify(patchIds[1]));
          } finally {await opened.close();}
        `,
              {
                options: {
                  databaseUrl: options.databaseUrl,
                  tenantSlug: options.tenantSlug,
                },
                chain: [popup, change],
              },
            )) as string;
            assert.deepEqual(
              await run(archivedQuery, readInput),
              control,
              'the preceding binary serves a customized pre-key release with a pop-up action',
            );
            const old = await recordedPatch(pool, historical);
            assert.deepEqual(JSON.parse(old.payload.toString()), change);
            const reproduced = await compileInSandbox({
              base: readReportsPredecessor(path),
              chain: [popup, change],
              tip,
              acknowledgement: acknowledgementForBase(
                readReportsPredecessor(path),
              ),
            });
            assert.ok(reproduced.status === 'compiled');
            const preKeyRelease = reproduced.steps[1]!.release;
            const preKeySurfaceFloor = parseSerializedRelease(
              preKeyRelease,
            ).compiled.bundle.releaseManifest.projections.find(
              (projection) =>
                projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
            )?.requiredRuntimeCapability.minimumVersion;
            assert.equal(preKeySurfaceFloor, POPUP_READER);
            await assertStoredBytes(
              pool,
              old.resulting_release_id,
              preKeyRelease,
            );
            const opened = await openCustomizeService(options);
            try {
              const draft = await opened.service.draft(
                { ...change, label: 'Inspection' },
                'visualBuilder',
              );
              assert.ok(draft.status === 'drafted', JSON.stringify(draft));
              const fresh = await recordedPatch(pool, draft.patchId);
              assert.equal(
                JSON.parse(fresh.payload.toString()).companyAccessIndex,
                COMPANY_ACCESS_INDEX,
              );
              await opened.service.approve(draft.patchId);
              await opened.service.activate(draft.patchId);
              const index =
                'nsm_i_57kahsinwt3fo73cpq5mduuaqnwmyh6a7jjowaafqx5jvwtbwnsa';
              const ready = await pool.query(
                'SELECT indisready AND indisvalid AS ready FROM pg_catalog.pg_index WHERE indexrelid=pg_catalog.to_regclass($1)',
                ['north_star_module.' + index],
              );
              assert.equal(ready.rows[0]?.ready, true);
              const requireRefusal = async () =>
                assert.deepEqual(await run(archivedQuery, readInput), {
                  outcome: 'refused',
                  phase: 'load',
                  code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                  message:
                    'runtime capability northstar.runtime:capability.surface-manifest requires version ' +
                    COMPANY_ACCESS_INDEX_READER +
                    ' and this runtime supports 41',
                });
              await requireRefusal();
              // Mutate only the extracted production loader in this disposable archive.
              await run(
                `
                import assert from 'node:assert/strict';
                import {readFile, writeFile} from 'node:fs/promises';
                const file='packages/runtime/src/request-runtime-view.ts';
                const source=await readFile(file,'utf8');
                const guard='if (requirement.minimumVersion > entry.maximumSupportedVersion)';
                assert.equal(source.split(guard).length,2);
                await writeFile(file+'.before-report-check',source);
                await writeFile(file,source.replace(guard,'if (false)'));
                console.log('null');
              `,
                {},
              );
              await assert.rejects(requireRefusal, { name: 'AssertionError' });
              const mutant = (await run(archivedQuery, readInput)) as {
                phase?: string;
                outcome: string;
              };
              assert.ok(
                mutant.phase === 'query' || mutant.outcome === 'answered',
                'without the floor check the preceding loader admitted the indexed release',
              );

              await run(
                `
                import {readFile, writeFile} from 'node:fs/promises';
                const file='packages/runtime/src/request-runtime-view.ts';
                await writeFile(file,await readFile(file+'.before-report-check'));
                console.log('null');
              `,
                {},
              );
              const patchBytes = async () =>
                (
                  await pool.query(
                    'SELECT patch_id,payload,payload_digest,base_release_root FROM platform.customization_patches WHERE tenant_id=$1 AND environment_id=$2 ORDER BY patch_id',
                    [
                      readInput.identity.tenantId,
                      readInput.identity.environmentId,
                    ],
                  )
                ).rows;
              const beforeBinding = await patchBytes();
              const current = {
                databaseUrl: options.databaseUrl,
                tenantSlug: options.tenantSlug,
              };
              const upgraded = await openComposedApplicationRuntime(current);
              const publisher = await openCustomizeService(current);
              try {
                const proposal = upgraded.customizationUpgrade;
                assert.ok(
                  proposal?.status === 'drafted',
                  JSON.stringify(proposal),
                );
                assert.equal(upgraded.activeReleaseId, draft.releaseId);
                const previous = worldOver(
                  upgraded,
                  String(connection.database),
                );
                const setting = await previous.read(
                  'purchasing_settings',
                  '74000000-0000-4000-8000-000000000099',
                );
                await assert.rejects(
                  previous.invoke('purchasing_settings_update', {
                    recordId: setting.recordId,
                    expectedRevision: setting.revision,
                    patch: {
                      'northstar.app:field.purchasing_settings_require_approval': false,
                    },
                  }),
                  { code: 'X3001', message: /approval setting is frozen/u },
                );
                await publisher.service.approve(proposal.upgradeId);
                await publisher.service.activate(proposal.upgradeId);
                assert.deepEqual(await patchBytes(), beforeBinding);
                const app = await startComposedApplication({
                  ...current,
                  port: 0,
                });
                try {
                  const world = worldOver(
                    app.runtime,
                    String(connection.database),
                  );
                  const supplier = app.seededRecords.find((record) =>
                    record.operationId.endsWith(':operation.party_create'),
                  )!.recordId;
                  const item = app.seededRecords.find((record) =>
                    record.operationId.endsWith(':operation.item_create'),
                  )!.recordId;
                  await world.invoke('party_role_create', {
                    recordId: '77000000-0000-4000-8000-000000000015',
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
                    currency: 'CAD',
                    order_date: new Date().toISOString(),
                  });
                  await world.create(
                    'purchase_order_line',
                    {
                      line_number: '1',
                      item_id: item,
                      ordered_quantity: '1',
                      unit_price: '2',
                    },
                    { order: order.recordId },
                  );
                  const url = new URL('/', app.baseUrl);
                  url.searchParams.set('surface', placeOrder.surface);
                  url.searchParams.set('record', order.recordId);
                  url.searchParams.set(
                    'northstar.app:parameter.commercial_purchase_order_get_legal_entity_scope',
                    COMPANY,
                  );
                  const post = async (
                    target: URL,
                    values: Record<string, string>,
                    actor: 'buyer' | 'manager' = 'buyer',
                  ) =>
                    (
                      await fetch(target, {
                        method: 'POST',
                        headers: {
                          origin: target.origin,
                          cookie: 'northstar-demo-actor=' + actor,
                        },
                        body: new URLSearchParams(values),
                      })
                    ).text();
                  const token = (html: string, input: string) => {
                    const value = new RegExp(
                      'name="' + input + '" value="([^"]+)"',
                      'u',
                    ).exec(html)?.[1];
                    assert.ok(
                      value,
                      html.replace(/<[^>]+>/gu, ' ').slice(-1000),
                    );
                    return value;
                  };
                  const action = { compositionAction: popup.actionId };
                  const prepare = async () => {
                    const taskToken = token(
                      await post(url, action),
                      'taskToken',
                    );
                    const task = { ...action, taskToken };
                    const html = await post(url, {
                      ...task,
                      taskStage: 'prepare',
                      [placeOrder.fields[0]!.id]: 'Reviewed dock <3>',
                    });
                    assert.match(html, /Reviewed dock &lt;3&gt;/u);
                    return { ...task, preparedId: token(html, 'preparedId') };
                  };
                  assert.match(
                    await post(url, {
                      ...(await prepare()),
                      taskStage: 'requestApproval',
                    }),
                    /Approval requested/u,
                  );
                  const worklist = new URL('/?recordApprovals', app.baseUrl);
                  const review = await (
                    await fetch(worklist, {
                      headers: { cookie: 'northstar-demo-actor=manager' },
                    })
                  ).text();
                  assert.match(review, /Reviewed dock &lt;3&gt;/u);
                  assert.match(
                    await post(
                      worklist,
                      {
                        approvalId: token(review, 'approvalId'),
                        decision: 'APPROVED',
                        reason: 'Dock assignment verified',
                      },
                      'manager',
                    ),
                    /Decision recorded/u,
                  );
                  assert.match(
                    await post(url, {
                      ...(await prepare()),
                      taskStage: 'confirm',
                    }),
                    /Send to vendor: done/u,
                  );
                  assert.equal(
                    (await world.read('purchase_order', order.recordId)).values[
                      'northstar.app:field.purchase_order_supplier_reference'
                    ],
                    'Reviewed dock <3>',
                  );
                } finally {
                  await app.close();
                }
                const older = await run(archivedQuery, readInput);
                assert.deepEqual(older, {
                  outcome: 'refused',
                  phase: 'load',
                  code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                  // X30: the staged-amendment reader is refused first.
                  message: `runtime capability northstar.runtime:capability.operation-catalog requires version ${STAGED_CHANGE_WRITER_OPERATION_READER} and this runtime supports 6`,
                });
                await assertStoredBytes(pool, boot.releaseId, tip);
              } finally {
                await publisher.close();
                await upgraded.close();
              }
              await assertStoredBytes(
                pool,
                old.resulting_release_id,
                preKeyRelease,
              );
            } finally {
              await opened.close();
            }
          },
        );
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
