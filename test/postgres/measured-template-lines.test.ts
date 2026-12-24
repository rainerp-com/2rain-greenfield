// postgres-suite: postgres-176 (estimate 285 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { draftTemplateBinding } from '../../packages/customization/src/record-template-binding.js';
import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { measuredTemplateFixture } from '../helpers/measured-entry-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'A template create checks the measured pair on an entered line and a published member',
  { timeout: 900_000 },
  async () => {
    const tenantSlug = 'measured-template';
    const { authored, bindings, entry: b } = measuredTemplateFixture();
    const compiledApplication = rentalApplication(authored, bindings);
    await withEphemeralPostgres(
      tenantSlug,
      async ({ pool, connection }) => {
        const client = await pool.connect();
        try {
          await runMigrations(client, await loadMigrations('db/migrations'));
        } finally {
          client.release();
        }
        const scope = await ensureScope(pool, tenantSlug, 'production');
        const parsed = parseCompiledApplication(compiledApplication);
        await provisionLocalDemoAuthorization(
          pool,
          scope.runtime,
          releasePolicyBindings(
            parsed.application.normalizedDefinitionBytes,
            true,
          ),
        );
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const runtime = await startRuntime(databaseUrl, tenantSlug, {
          compiledApplication,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const form = 'northstar.app:surface.custom_specification_form';
          const name = 'northstar.app:field.custom_specification_lines_name';
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug,
            compiledApplication: compiledApplication as never,
          });
          try {
            const offers = (await opened.service.targets()).templateBindings!;
            const offer = offers.find((o) => o.frame.formId === form)!;
            const draft = await opened.service.draft(
              draftTemplateBinding(offers, {
                formId: form,
                contextId: null,
                required: false,
                lifecycle: 'active',
                fields: offer.columns.map((col) => ({
                  fieldId: col.fieldId,
                  copyEligible: true,
                })),
              }),
              'visualBuilder',
            );
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
          } finally {
            await opened.close();
          }
          const u = b.unit,
            c = b.conversion;
          const unit = async (code: string) =>
            (
              await world.invoke('custom_measure_create', {
                recordId: randomUUID(),
                values: {
                  [u.labelId]: code,
                  [u.codeId]: code,
                  [u.placesId]: '0',
                },
              })
            ).readBack!.recordId;
          const base = await unit('L');
          const entered = await unit('DRUM');
          await world.invoke('custom_ratio_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            relations: { [c.fromRelationId]: entered, [c.toRelationId]: base },
            values: {
              'northstar.app:field.custom_ratio_name': 'Meter ratio',
              [c.numeratorId]: '1',
              [c.denominatorId]: '3',
            },
          });
          const run = <T>(fn: (v: RequestRuntimeView) => Promise<T>) =>
            runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              fn,
            );
          const lib = runtime.recordTemplates,
            target = { company: COMPANY, form };
          const assign = async (partial: boolean, expected: number) => {
            const columns = [
              { fieldId: name, caption: 'Reading' },
              ...(partial
                ? [{ fieldId: b.enteredCodeId, caption: 'Symbol' }]
                : []),
            ];
            const reviewed = await run((v) =>
              lib.review(v, target, null, 0, {
                version: 1,
                label: partial ? 'Incomplete' : 'Readings',
                columns,
                members: [
                  {
                    key: 'meter',
                    kind: 'row',
                    caption: 'Meter',
                    cells: {
                      [name]: 'Reading',
                      ...(partial ? { [b.enteredCodeId]: 'DRUM' } : {}),
                    },
                  },
                ],
              }),
            );
            const published = await run((v) =>
              lib.publish(v, reviewed.reviewId, reviewed.digest),
            );
            await run((v) =>
              lib.assign(
                v,
                target,
                'wholeType',
                expected,
                published.revisionId,
              ),
            );
          };
          await assign(false, 0);
          const create = async (qty: string) => {
            const key = randomUUID(),
              line = randomUUID();
            const input = {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              relations: {},
              values: {
                'northstar.app:field.custom_specification_name': 'Batch',
                [b.owner!.baseCodeId]: 'L',
              },
              templateLines: [
                {
                  recordId: line,
                  values: {
                    [name]: 'Meter',
                    [b.enteredFieldId]: qty,
                    [b.enteredCodeId]: 'DRUM',
                  },
                },
              ],
            };
            await run((v) => lib.prepareCreate(v, form, key, input));
            await world.invoke('custom_specification_create', input, {
              idempotencyKey: key,
            });
            return line;
          };
          await assert.rejects(
            create('1'),
            { code: 'UNIT_CONVERSION_NOT_EXACT' },
            'an entered template line bypassed conversion',
          );
          const line = await create('3');
          const read = await run((v) =>
            runtime.queryGateway.invoke(v, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: 'northstar.app:query.custom_specification_lines_get',
              arguments: {
                recordId: line,
                'northstar.app:parameter.custom_specification_lines_get_legal_entity_scope':
                  COMPANY,
              },
            }),
          );
          assert.equal(Number(read.records[0]?.values[b.fieldId]), 1);
          assert.equal(read.records[0]?.values[b.evidence.denominator], '3');
          // A published member can supply a symbol. Its column contract currently
          // admits no decimal; a partial pair must refuse before any line is saved.
          await assign(true, 1);
          await assert.rejects(
            create('3'),
            { code: 'UNIT_ENTRY_GROUP_INVALID' },
            'a published member bypassed group validation',
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
