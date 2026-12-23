// postgres-suite: postgres-302 (estimate 200 s)
/**
 * EVERY-LINKED-1 on PostgreSQL, through the Customize service and the presses
 * a person makes: a phase agreed at 10,000.00 with a deposit of 2,000.00 is
 * billed at 40 % and then at 100 %. Each bill keeps its own figures, a void
 * gives its share back, nothing is billed twice by two people, and the
 * database refuses what a press would never ask for.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { billedSharesPanel } from '../../apps/web/src/bill-stage-words.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { visibleText } from '../helpers/visible-text.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { DOCGEN_BILL, docgenBillTypes } from '../helpers/docgen-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const b = DOCGEN_BILL;
const f = b.field;
const PROJECT = `${NS}entity.custom_project`;
const PHASES = `${NS}entity.custom_project_lines`;
const PARENT = `${NS}relation.custom_project_lines_parent`;
const CLIENT = `${NS}relation.custom_project_client`;
const BILL = 'custom_project_invoice_generate';
const stored = { kind: 'stored', fieldLabel: 'Currency' };
const asManager = { headers: { cookie: 'northstar-demo-actor=manager' } };

const types = () => {
  const invoice = docgenBillTypes().patches.filter(
    (patch) =>
      !JSON.stringify(patch).includes('work_order') &&
      (patch as { label?: string }).label !== 'Work order',
  );
  // Two more kinds of bill, for buttons that do not see the first one's.
  const another = (label: string) =>
    JSON.parse(
      JSON.stringify(
        invoice.filter(
          (patch) =>
            (patch as { label?: string }).label !== 'Client' ||
            (patch as { kind: string }).kind !== 'addRecordType',
        ),
      )
        .replaceAll('custom_invoice', `custom_${label.toLowerCase()}_bill`)
        .replaceAll('"Invoice"', `"${label} bill"`)
        .replaceAll('"FN"', `"${label.slice(0, 2).toUpperCase()}"`),
    ) as object[];
  return {
    kind: 'changeSet',
    patches: [
      ...invoice,
      ...another('Share'),
      ...another('Whole'),
      {
        kind: 'addRecordType',
        label: 'Project',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
        ],
      },
      {
        kind: 'addLink',
        entity: PROJECT,
        label: 'Client',
        target: b.client,
        required: true,
      },
      {
        kind: 'addLineTable',
        entity: PROJECT,
        label: 'Phases',
        fields: [
          { label: 'Phase', type: 'text' },
          { label: 'Agreed', type: 'money', currency: stored },
          { label: 'Bill up to percent', type: 'decimal', scale: 4 },
          { label: 'Deposit', type: 'money', currency: stored },
        ],
      },
    ],
  };
};
const SHARE = {
  percent: f('project_lines_bill_up_to_percent'),
  deposit: f('project_lines_deposit'),
  describe: f('invoice_lines_item'),
};
const button = (
  share: object | undefined,
  label = 'Bill phases',
  document: string = b.invoice,
) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: PROJECT,
  target: {
    kind: 'bill',
    document,
    counterparty: CLIENT,
    currency: { fieldId: f('project_currency') },
    lines: {
      kind: 'relation',
      relation: PARENT,
      amount: f('project_lines_agreed'),
      ...(share && { share }),
    },
    earned: { kind: 'pressDay' },
  },
});

interface Plan {
  entities: {
    entityId: string;
    physicalTableName: string;
    columns: { canonicalFieldId: string; physicalName: string }[];
  }[];
  relations: { relationId: string; relationColumn: { physicalName: string } }[];
}

test(
  'a phase is billed 4,000.00 and then 6,000.00 of 10,000.00, and never a cent more',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billed-shares',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'billed-shares',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            assert.equal(
              activated.status,
              'activated',
              JSON.stringify(activated),
            );
          };
          await ship(types());
          await ship({
            kind: 'changeSet',
            patches: [
              button(SHARE),
              button(
                { ...SHARE, describe: f('share_bill_lines_item') },
                'Share phases',
                `${NS}entity.custom_share_bill`,
              ),
              button(
                undefined,
                'Whole phases',
                `${NS}entity.custom_whole_bill`,
              ),
            ],
          });
          const world = worldOver(app.runtime, String(connection.database));
          const { tenantId: tenant } = app.runtime.identity;
          const plan = (
            await pool.query<{ plan: Plan }>(
              `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                  AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
              [tenant],
            )
          ).rows[0]!.plan;
          const entity = (id: string) =>
            plan.entities.find((e) => e.entityId === id)!;
          const table = (id: string) =>
            `north_star_module.${escapeIdentifier(entity(id).physicalTableName)}`;
          const col = (id: string, field: string) =>
            escapeIdentifier(
              entity(id).columns.find((c) => c.canonicalFieldId === field)!
                .physicalName,
            );
          const rel = (id: string) =>
            escapeIdentifier(
              plan.relations.find((r) => r.relationId === id)!.relationColumn
                .physicalName,
            );
          const revision = async (id: string, recordId: string) =>
            Number(
              (
                await pool.query<{ revision: string }>(
                  `SELECT revision::text FROM ${table(id)} WHERE (tenant_id, record_id) = ($1,$2)`,
                  [tenant, recordId],
                )
              ).rows[0]!.revision,
            );
          const made = async (operation: string, input: object) => {
            const result = await world.invoke(operation, {
              recordId: randomUUID(),
              ...input,
            } as never);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!.recordId;
          };
          const client = await made('custom_client_create', {
            relations: {},
            values: { [f('client_name')]: 'Acme' },
          });
          type Phase = readonly [
            name: string,
            agreed: string,
            upTo: string | null,
            deposit?: string,
          ];
          const project = async (name: string, phases: readonly Phase[]) => {
            const id = await made('custom_project_create', {
              legalEntityId: COMPANY,
              values: {
                [f('project_name')]: name,
                [f('project_currency')]: 'CAD',
              },
              relations: { [CLIENT]: client },
            });
            const lines: string[] = [];
            for (const [phase, agreed, upTo, deposit] of phases)
              lines.push(
                await made('custom_project_lines_create', {
                  legalEntityId: COMPANY,
                  values: {
                    [f('project_lines_line_number')]: String(lines.length + 1),
                    [f('project_lines_phase')]: phase,
                    [f('project_lines_agreed')]: agreed,
                    ...(upTo !== null && { [SHARE.percent]: upTo }),
                    ...(deposit && { [SHARE.deposit]: deposit }),
                  },
                  relations: { [PARENT]: id },
                }),
              );
            return { id, lines };
          };
          const edit = async (line: string, patch: object) => {
            const result = await world.invoke('custom_project_lines_update', {
              recordId: line,
              expectedRevision: await revision(PHASES, line),
              patch,
            } as never);
            assert.equal(result.outcome, 'succeeded');
          };
          const upTo = (line: string, percent: string) =>
            edit(line, { [SHARE.percent]: percent });
          const press = async (id: string, operation = BILL) =>
            (
              await world.invoke(operation, {
                recordId: id,
                expectedRevision: await revision(PROJECT, id),
              })
            ).capabilityResult as {
              documentId: string | null;
              drafted: number;
              withdrawn: number;
              notes: string[];
            };
          const said = (run: Promise<unknown>) =>
            run.then(
              () => 'done',
              (error: unknown) => (error as Error).message,
            );
          const bill = async (invoice: string) =>
            (
              await pool.query<{
                id: string;
                revision: number;
                says: string;
                amount: string;
              }>(
                `SELECT record_id::text AS id, revision::int AS revision,
                        ${col(b.invoiceLines, f('invoice_lines_item'))} AS says,
                        ${col(b.invoiceLines, f('invoice_lines_amount'))}::text AS amount
                   FROM ${table(b.invoiceLines)}
                  WHERE tenant_id=$1 AND ${rel(b.invoiceLinesParent)}=$2 AND archived_at IS NULL
                  ORDER BY 3`,
                [tenant, invoice],
              )
            ).rows;
          const billed = async (invoice: string) =>
            (await bill(invoice)).map((l) => [l.says, l.amount]);
          const issue = async (invoice: string, total: string) => {
            const patched = await world.invoke('custom_invoice_update', {
              recordId: invoice,
              expectedRevision: await revision(b.invoice, invoice),
              patch: {
                [f('invoice_document_date')]: new Date(Date.now() - 86_400_000)
                  .toISOString()
                  .slice(0, 10),
              },
            });
            assert.equal(patched.outcome, 'succeeded');
            const result = await world.invoke('custom_invoice_action_issue', {
              recordId: invoice,
              expectedRevision: await revision(b.invoice, invoice),
              arguments: {
                total,
                lineSetDigest: openItemLineSetDigest(
                  (await bill(invoice)).map((l) => ({
                    recordId: l.id,
                    revision: l.revision,
                  })),
                ),
              },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          const cancel = async (invoice: string) => {
            const result = await world.invoke('custom_invoice_action_void', {
              recordId: invoice,
              expectedRevision: await revision(b.invoice, invoice),
              arguments: {},
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          /** What is kept with each live bill line of a phase. */
          const kept = async (line: string) =>
            (
              await pool.query<Record<string, string>>(
                `SELECT trim_scale(share_percent)::text AS percent, share_agreed_minor::text AS agreed, share_minor::text AS amount,
                        share_deposit_minor::text AS deposit
                   FROM platform.open_item_supplied_lines
                  WHERE share_line_id = $1 AND released_at IS NULL ORDER BY supplied_at`,
                [line],
              )
            ).rows.map((r) => [r.percent, r.agreed, r.amount, r.deposit]);
          /** The record page's own panel, for whoever is signed in. */
          const page = async (id: string) =>
            visibleText(
              await app.runtime.entry.run(asManager, (view) =>
                billedSharesPanel(
                  view,
                  app.runtime.unbilledLines,
                  { entityId: PROJECT, recordId: id },
                  COMPANY,
                ),
              ),
            );

          await t.test(
            'the first press bills 40 %, the second the rest, and each bill keeps its figures',
            async () => {
              const p = await project('Hall', [
                ['Frame', '10000', '40', '2000'],
              ]);
              const line = p.lines[0]!;
              assert.match(
                await page(p.id),
                /Frame, agreed CAD 10,000\.00\. Billed so far 0 %, CAD 0\.00\. At most 100 % more, CAD 10,000\.00\./u,
              );
              const first = (await press(p.id)).documentId!;
              const says =
                'Frame: 40 % of 10,000.00 (0 % to 40 %); from the deposit 800.00';
              assert.deepEqual(await billed(first), [[says, '4000.00']]);
              assert.deepEqual(await kept(line), [
                ['40', '1000000', '400000', '80000'],
              ]);
              assert.match(
                await said(press(p.id)),
                /Nothing new to bill on Hall\./u,
                'the same press twice billed the share twice',
              );
              await issue(first, '4000');
              assert.match(
                await said(press(p.id)),
                /Nothing new to bill on Hall\./u,
                'an issued share was billed again',
              );
              assert.match(
                await page(p.id),
                /Billed so far 40 %, CAD 4,000\.00\. At most 60 % more, CAD 6,000\.00\. Of the deposit CAD 800\.00 of CAD 2,000\.00 is used by these bills\./u,
              );
              await upTo(line, '100.5');
              assert.match(
                await said(press(p.id)),
                /cannot be billed above 100 %\. Billed so far: 40 % \(4,000\.00\), so at most 60 % more\./u,
              );
              await upTo(line, '100');
              const last = (await press(p.id)).documentId!;
              assert.notEqual(last, first);
              assert.deepEqual(await billed(last), [
                [
                  'Frame: 60 % of 10,000.00 (40 % to 100 %); from the deposit 1,200.00',
                  '6000.00',
                ],
              ]);
              assert.match(
                await page(p.id),
                /Billed so far 100 %, CAD 10,000\.00 \(60 %, CAD 6,000\.00 of it on a draft\)\. Nothing is left to bill\./u,
              );
              await issue(last, '6000');
              // The line changes; what was billed does not.
              await edit(line, {
                [f('project_lines_agreed')]: '12000',
                [SHARE.deposit]: '2400',
              });
              assert.deepEqual(
                await kept(line),
                [
                  ['40', '1000000', '400000', '80000'],
                  ['60', '1000000', '600000', '120000'],
                ],
                'the figures of a bill changed after it was made',
              );
              assert.deepEqual(await billed(first), [[says, '4000.00']]);
              const more = (await press(p.id)).documentId!;
              assert.deepEqual(await billed(more), [
                [
                  'Frame: 0 % of 12,000.00 (100 % to 100 %); from the deposit 400.00',
                  '2000.00',
                ],
              ]);
            },
          );

          await t.test(
            'a void gives its percent, amount and deposit back, and only those',
            async () => {
              const p = await project('Shed', [
                ['Walls', '10000', '40', '2000'],
              ]);
              const line = p.lines[0]!;
              const first = (await press(p.id)).documentId!;
              await issue(first, '4000');
              await upTo(line, '100');
              const second = (await press(p.id)).documentId!;
              await issue(second, '6000');
              await cancel(first);
              assert.deepEqual(await kept(line), [
                ['60', '1000000', '600000', '120000'],
              ]);
              assert.match(
                await page(p.id),
                /Billed so far 60 %, CAD 6,000\.00\. At most 40 % more, CAD 4,000\.00\. Of the deposit CAD 1,200\.00 of CAD 2,000\.00/u,
              );
              const again = (await press(p.id)).documentId!;
              assert.deepEqual(
                (await bill(again)).map((l) => l.amount),
                ['4000.00'],
                'a void freed too much or nothing',
              );
              assert.deepEqual((await kept(line)).at(-1), [
                '40',
                '1000000',
                '400000',
                '80000',
              ]);
            },
          );

          await t.test(
            'a draft share is drafted again as the line says now, also after an earlier bill is void',
            async () => {
              const p = await project('Barn', [
                ['Roof', '10000', '40', '2000'],
              ]);
              const line = p.lines[0]!;
              const draft = (await press(p.id)).documentId!;
              await upTo(line, '55.5');
              const same = await press(p.id);
              assert.equal(same.documentId, draft);
              assert.deepEqual(
                (await bill(draft)).map((l) => l.amount),
                ['5550.00'],
              );
              await issue(draft, '5550');
              await upTo(line, '100');
              const rest = (await press(p.id)).documentId!;
              assert.deepEqual(
                (await bill(rest)).map((l) => l.amount),
                ['4450.00'],
              );
              await cancel(draft);
              const whole = await press(p.id);
              assert.equal(whole.documentId, rest);
              assert.deepEqual(await kept(line), [
                ['100', '1000000', '1000000', '200000'],
              ]);
            },
          );

          await t.test(
            'cents: thirds of 100.00 and of a deposit of 10.00 come out whole',
            async () => {
              const p = await project('Fence', [['Posts', '100', null, '10']]);
              const line = p.lines[0]!;
              assert.match(
                await said(press(p.id)),
                /Posts on Fence says no percent to bill up to and was not billed\./u,
              );
              const amounts: string[] = [];
              for (const percent of ['33.3333', '66.6667', '100']) {
                await upTo(line, percent);
                const { documentId } = await press(p.id);
                const [one] = await bill(documentId!);
                amounts.push(one!.amount);
                await issue(documentId!, one!.amount.replace(/\.?0+$/u, ''));
              }
              assert.deepEqual(amounts, ['33.33', '33.34', '33.33']);
              assert.deepEqual(
                (await kept(line)).map(([, , , deposit]) => deposit),
                ['333', '334', '333'],
              );
            },
          );

          await t.test(
            'less than is billed is refused in words, and nothing is drafted',
            async () => {
              const p = await project('Dock', [
                ['Piles', '1000', '50', '100'],
                ['Deck', '500', '50'],
              ]);
              const { documentId } = await press(p.id);
              assert.deepEqual(
                (await bill(documentId!)).map((l) => l.amount).sort(),
                ['250.00', '500.00'],
              );
              await issue(documentId!, '750');
              const line = p.lines[0]!;
              await upTo(line, '30');
              assert.match(
                await said(press(p.id)),
                /Piles on Dock is billed up to 50 % \(500\.00\) already, which is more than it now says\. Void a bill of it, or raise the percent\./u,
              );
              await edit(line, {
                [SHARE.percent]: '60',
                [f('project_lines_agreed')]: '800',
              });
              assert.match(
                await said(press(p.id)),
                /now comes to less than its bills charge already \(50 % \(500\.00\)\)/u,
                'a contract cut below its bills was billed',
              );
              await edit(line, {
                [f('project_lines_agreed')]: '1000',
                [SHARE.deposit]: '50',
              });
              assert.match(
                await said(press(p.id)),
                /agreed deposit that is now less than its bills used already \(50\.00\)/u,
              );
              assert.equal((await kept(line)).length, 1);
            },
          );

          await t.test('two people bill the same share at once', async () => {
            const p = await project('Pier', [['Rails', '10000', '40', '2000']]);
            const both = await Promise.all([
              said(press(p.id)),
              said(press(p.id)),
            ]);
            assert.equal(
              both.filter((one) => one === 'done').length,
              1,
              both.join(' | '),
            );
            assert.deepEqual(await kept(p.lines[0]!), [
              ['40', '1000000', '400000', '80000'],
            ]);
          });

          await t.test(
            'another button that cannot see these bills is refused by the database',
            async () => {
              const p = await project('Quay', [
                ['Stairs', '1000', '60', '100'],
              ]);
              const line = p.lines[0]!;
              await issue((await press(p.id)).documentId!, '600');
              assert.match(
                await said(press(p.id, 'custom_project_share_bill_generate')),
                /Together the bills of this line would charge more than is agreed for it\./u,
                'two buttons billed 120 % of one phase',
              );
              assert.match(
                await said(press(p.id, 'custom_project_whole_bill_generate')),
                /This line is already billed another way, in full or by what was taken\./u,
                'a phase billed in shares was billed whole as well',
              );
              assert.deepEqual(await kept(line), [
                ['60', '100000', '60000', '6000'],
              ]);
              // Stored figures never change, not even by hand.
              await assert.rejects(
                pool.query(
                  'UPDATE platform.open_item_supplied_lines SET share_percent = 10 WHERE share_line_id = $1',
                  [line],
                ),
                /openItem\.suppliedImmutable/u,
              );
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
