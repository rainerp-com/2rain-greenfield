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
import { billButtonsOf } from '../../packages/runtime/src/bill-stages.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { clicksOn } from '../helpers/happened-world.js';
import { heldAt } from '../helpers/held-at.js';
import { visibleText } from '../helpers/visible-text.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  CLIENT,
  NS,
  PARENT,
  PHASES,
  PROJECT,
  SHARE,
  shares,
  types,
} from '../helpers/billed-shares-fixture.js';
import { DOCGEN_BILL } from '../helpers/docgen-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const f = DOCGEN_BILL.field;
const b = DOCGEN_BILL;
const BILL = 'custom_project_invoice_generate';
const asManager = { headers: { cookie: 'northstar-demo-actor=manager' } };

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
          await ship(shares());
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
            for (const [phase, agreed, deposit] of phases)
              lines.push(
                await made('custom_project_lines_create', {
                  legalEntityId: COMPANY,
                  values: {
                    [f('project_lines_line_number')]: String(lines.length + 1),
                    [f('project_lines_phase')]: phase,
                    [f('project_lines_agreed')]: agreed,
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
          /** Up to which percent each line is billed; none: the bare press. */
          const press = async (
            { id, lines }: { id: string; lines: readonly string[] },
            upTo: readonly (string | null)[] = [],
            operation = BILL,
          ) =>
            (
              await world.invoke(operation, {
                recordId: id,
                expectedRevision: await revision(PROJECT, id),
                ...(upTo.length && {
                  shares: upTo.flatMap((percent, k) =>
                    percent === null
                      ? []
                      : [{ lineId: lines[k]!, upTo: percent }],
                  ),
                }),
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
          const outcomeOf = (run: Promise<{ outcome: string }>) =>
            run.then(
              ({ outcome }) => outcome,
              (error: unknown) => (error as Error).message,
            );
          /** What the Close and Issue pages say is not billed yet. */
          const left = (id: string) =>
            app.runtime.entry.run(asManager, (view) =>
              app.runtime.unbilledLines.lines(
                view,
                COMPANY,
                billButtonsOf(view, PROJECT).find(
                  (one) => one.label === 'Bill phases',
                )!,
                id,
              ),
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
            return outcomeOf(
              world.invoke('custom_invoice_action_issue', {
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
              }),
            );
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
                `SELECT trim_scale(share_from)::text AS start, trim_scale(share_percent)::text AS percent, share_agreed_minor::text AS agreed, share_minor::text AS amount,
                        share_deposit_minor::text AS deposit
                   FROM platform.open_item_supplied_lines
                  WHERE share_line_id = $1 AND released_at IS NULL ORDER BY supplied_at`,
                [line],
              )
            ).rows.map((r) => [
              r.start,
              r.percent,
              r.agreed,
              r.amount,
              r.deposit,
            ]);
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
              const p = await project('Hall', [['Frame', '10000', '2000']]);
              const line = p.lines[0]!;
              assert.match(
                await page(p.id),
                /Frame\s*Billed so far 0 %, CAD 0\.00 of CAD 10,000\.00\. At most 100 % more, CAD 10,000\.00, is still to bill\./u,
              );
              assert.match(
                await said(press(p)),
                /Say up to which percent each line is billed; nothing was billed\./u,
                'a press without a percent billed something',
              );
              const first = (await press(p, ['40'])).documentId!;
              const says =
                'Frame: 40 % of 10,000.00 (0 % to 40 %); deposit to take off this bill 800.00';
              assert.deepEqual(await billed(first), [[says, '4000.00']]);
              assert.deepEqual(await kept(line), [
                ['0', '40', '1000000', '400000', '80000'],
              ]);
              assert.match(
                await said(press(p, ['40'])),
                /Nothing new to bill on Hall\./u,
                'the same press twice billed the share twice',
              );
              assert.equal(await issue(first, '4000'), 'succeeded');
              assert.match(
                await said(press(p, ['40'])),
                /Nothing new to bill on Hall\./u,
                'an issued share was billed again',
              );
              const shown = await page(p.id);
              assert.match(
                shown,
                /Billed so far 40 %, CAD 4,000\.00 of CAD 10,000\.00\. At most 60 % more, CAD 6,000\.00, is still to bill\./u,
              );
              assert.match(
                shown,
                /Deposit agreed CAD 2,000\.00: CAD 800\.00 of it belongs to these bills\.\s*FN-000001: deposit to take off this bill CAD 800\.00; money really applied to it so far CAD 0\.00\./u,
              );
              // What is left stays visible where a person closes or issues.
              assert.deepEqual(
                await left(p.id),
                { status: 'open', amount: 'CAD 6000.00' },
                'what is not billed yet went out of sight',
              );
              assert.match(
                await said(press(p, ['100.5'])),
                /cannot be billed above 100 %\. Billed so far: 40 % \(4,000\.00\), so at most 60 % more\./u,
              );
              assert.match(
                await said(press(p, ['30'])),
                /is billed up to 40 % \(4,000\.00\) already, which is more than you typed\./u,
              );
              // The line an issued bill stands on stays as it was agreed.
              for (const [patch, name] of [
                [{ [f('project_lines_agreed')]: '5000' }, 'Agreed'],
                [{ [SHARE.deposit]: '0' }, 'Deposit'],
              ] as const)
                assert.equal(
                  await said(edit(line, patch)),
                  `“${name}” cannot change: it is on issued invoice FN-000001. Void that invoice first, or leave the record as it is and credit the invoice.`,
                );
              assert.match(
                await said(
                  world.invoke('custom_project_lines_archive', {
                    recordId: line,
                    expectedRevision: await revision(PHASES, line),
                  }),
                ),
                /^This record cannot be archived: it is on issued invoice FN-000001\./u,
                'a billed line was archived, to be typed and billed again',
              );
              // What the bill was not made from stays free.
              await edit(line, { [f('project_lines_phase')]: 'Frame, east' });
              await edit(line, { [f('project_lines_phase')]: 'Frame' });
              const last = (await press(p, ['100'])).documentId!;
              assert.notEqual(last, first);
              assert.deepEqual(await billed(last), [
                [
                  'Frame: 60 % of 10,000.00 (40 % to 100 %); deposit to take off this bill 1,200.00',
                  '6000.00',
                ],
              ]);
              assert.match(
                await page(p.id),
                /Billed so far 100 %, CAD 10,000\.00 of CAD 10,000\.00, CAD 6,000\.00 of it on a draft\. Nothing is left to bill\./u,
              );
              assert.equal(await issue(last, '6000'), 'succeeded');
              assert.deepEqual(await left(p.id), { status: 'none' });
              // Every bill it stands on is named, so none is voided in vain.
              assert.match(
                await said(edit(line, { [f('project_lines_agreed')]: '1' })),
                /it is on issued invoice FN-000001 and issued invoice FN-000002\. Void all of them first/u,
              );
              assert.deepEqual(await kept(line), [
                ['0', '40', '1000000', '400000', '80000'],
                ['40', '60', '1000000', '600000', '120000'],
              ]);
              assert.deepEqual(await billed(first), [[says, '4000.00']]);
            },
          );

          await t.test(
            'a void gives its percent, amount and deposit back, and only those, in any order',
            async () => {
              const p = await project('Shed', [['Walls', '10000', '2000']]);
              const line = p.lines[0]!;
              const bills: string[] = [];
              for (const [upTo, total] of [
                ['40', '4000'],
                ['70', '3000'],
                ['100', '3000'],
              ] as const) {
                const { documentId } = await press(p, [upTo]);
                assert.equal(await issue(documentId!, total), 'succeeded');
                bills.push(documentId!);
              }
              await cancel(bills[1]!);
              assert.match(
                await page(p.id),
                /Billed so far 70 %, CAD 7,000\.00 of CAD 10,000\.00\. At most 30 % more, CAD 3,000\.00/u,
              );
              await cancel(bills[0]!);
              const again = (await press(p, ['100'])).documentId!;
              assert.deepEqual(
                (await bill(again)).map((l) => l.amount),
                ['7000.00'],
                'a void freed too much or nothing',
              );
              assert.deepEqual(await kept(line), [
                ['70', '30', '1000000', '300000', '60000'],
                ['30', '70', '1000000', '700000', '140000'],
              ]);
            },
          );

          await t.test(
            'between the press and Issue: another percent, another agreed amount, an amount typed over by hand',
            async () => {
              const p = await project('Barn', [['Roof', '10000', '2000']]);
              const line = p.lines[0]!;
              const draft = (await press(p, ['40'])).documentId!;
              const more = await press(p, ['55.5']);
              assert.equal(more.documentId, draft);
              assert.deepEqual(
                (await bill(draft)).map((l) => l.amount),
                ['5550.00'],
              );
              await edit(line, { [f('project_lines_agreed')]: '8000' });
              assert.match(
                await issue(draft, '5550'),
                /lineSourceChanged/u,
                'a share of an amount that is no longer agreed was issued',
              );
              // The bare press keeps the percent the draft was made with.
              await press(p);
              assert.deepEqual(await kept(line), [
                ['0', '55.5', '800000', '444000', '111000'],
              ]);
              const [one] = await bill(draft);
              const typedOver = await world.invoke(
                'custom_invoice_lines_update',
                {
                  recordId: one!.id,
                  expectedRevision: one!.revision,
                  patch: { [f('invoice_lines_amount')]: '100' },
                },
              );
              assert.equal(typedOver.outcome, 'succeeded');
              assert.notEqual(
                await issue(draft, '100'),
                'succeeded',
                'a bill of 100.00 was issued with a claim of 4,440.00',
              );
            },
          );

          await t.test(
            'cents: thirds of 100.00 and of a deposit of 10.00 come out whole',
            async () => {
              const p = await project('Fence', [['Posts', '100', '10']]);
              const amounts: string[] = [];
              for (const percent of ['33.3333', '66.6667', '100']) {
                const { documentId } = await press(p, [percent]);
                const [one] = await bill(documentId!);
                amounts.push(one!.amount);
                assert.equal(
                  await issue(documentId!, one!.amount.replace(/\.?0+$/u, '')),
                  'succeeded',
                );
              }
              assert.deepEqual(amounts, ['33.33', '33.34', '33.33']);
              assert.deepEqual(
                (await kept(p.lines[0]!)).map((row) => row.at(-1)),
                ['333', '334', '333'],
              );
            },
          );

          await t.test(
            'one line now, the other later; a deposit above its amount is refused',
            async () => {
              const p = await project('Dock', [
                ['Piles', '1000', '100'],
                ['Deck', '500'],
                ['Lights', '50', '60'],
              ]);
              const { documentId } = await press(p, ['50', null, null]);
              assert.deepEqual(
                (await bill(documentId!)).map((l) => l.amount),
                ['500.00'],
              );
              const both = await press(p, [null, '20', null]);
              assert.equal(both.documentId, documentId);
              assert.deepEqual(
                (await bill(documentId!)).map((l) => l.amount).sort(),
                ['100.00', '500.00'],
              );
              assert.match(
                await said(press(p, [null, null, '10'])),
                /Lights on Dock has a deposit that is not an amount from 0\.00 to its agreed amount/u,
              );
              assert.deepEqual(await left(p.id), {
                status: 'open',
                amount: 'CAD 950.00',
              });
            },
          );

          await t.test('two people bill the same share at once', async () => {
            const p = await project('Pier', [['Rails', '10000', '2000']]);
            const both = await Promise.all([
              said(press(p, ['40'])),
              said(press(p, ['40'])),
            ]);
            assert.equal(
              both.filter((one) => one === 'done').length,
              1,
              both.join(' | '),
            );
            assert.deepEqual(await kept(p.lines[0]!), [
              ['0', '40', '1000000', '400000', '80000'],
            ]);
          });

          await t.test(
            'another button and another kind of bill: one line is never billed above 100 %',
            async () => {
              const p = await project('Quay', [['Stairs', '1000', '100']]);
              const line = p.lines[0]!;
              const share = 'custom_project_share_bill_generate';
              const first = (await press(p, ['60'])).documentId!;
              assert.equal(await issue(first, '600'), 'succeeded');
              assert.match(
                await said(press(p, ['60'], share)),
                /Nothing new to bill on Quay\./u,
                'two buttons billed one share twice',
              );
              assert.equal((await press(p, ['100'], share)).drafted, 1);
              assert.deepEqual(await kept(line), [
                ['0', '60', '100000', '60000', '6000'],
                ['60', '40', '100000', '40000', '4000'],
              ]);
              assert.match(
                await said(press(p, [], 'custom_project_whole_bill_generate')),
                /Stairs on Quay is already billed on FN-\d+, so it is not billed here\./u,
                'a phase billed in shares was billed whole as well',
              );
              // Two buttons at the same moment: each has read that nothing is
              // billed, and only the database stands between them.
              const { environmentId } = app.runtime.identity;
              const atOnce = (
                { id, lines }: Awaited<ReturnType<typeof project>>,
                other: readonly [readonly string[], string],
              ) =>
                heldAt(
                  pool,
                  `northstar.openitem.origin:${tenant}:${environmentId}:${lines[0]!}`,
                  () => [
                    said(press({ id, lines }, ['40'])),
                    said(press({ id, lines }, ...other)),
                  ],
                );
              const q = await project('Lock', [['Gates', '1000', '100']]);
              const both = await atOnce(q, [['40'], share]);
              assert.equal(
                (await kept(q.lines[0]!)).length,
                1,
                `one share was billed by two buttons: ${both.join(' | ')}`,
              );
              assert.match(
                both.find((one) => one !== 'done')!,
                /Somebody else billed a share of this line at the same moment\. Nothing was billed\./u,
              );
              const u = await project('Weigh house', [['Floor', '1000']]);
              const mixed = await atOnce(u, [
                [],
                'custom_project_whole_bill_generate',
              ]);
              assert.deepEqual(
                mixed.filter((one) => one === 'done').length,
                1,
                'a line was billed whole and in shares',
              );
              assert.match(
                mixed.find((one) => one !== 'done')!,
                /already billed another way, in full or by what was taken\./u,
              );
              // And one after the other: whole first, then a share.
              const w = await project('Mole', [['Stones', '700']]);
              await press(w, [], 'custom_project_whole_bill_generate');
              assert.match(
                await said(press(w, ['10'])),
                /Stones on Mole is already billed on .*, so it is not billed here\./u,
              );
              // Another company asks for the same line and is told of none.
              const seenBy = async (company: string) => {
                const asking = await pool.connect();
                try {
                  await asking.query('BEGIN');
                  await asking.query(
                    `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)`,
                    [tenant, environmentId],
                  );
                  return (
                    await asking.query(
                      'SELECT 1 FROM platform.open_item_shares_of($1,$2::uuid[])',
                      [company, [line]],
                    )
                  ).rowCount;
                } finally {
                  await asking.query('ROLLBACK');
                  asking.release();
                }
              };
              assert.deepEqual(
                [await seenBy(COMPANY), await seenBy(randomUUID())],
                [2, 0],
                'the bills of one company were told to another',
              );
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

          await t.test(
            'by clicking: a box says what is billed and what is left, and the page the same after it',
            async () => {
              const p = await project('Clicked hall', [
                ['Frame', '10000', '2000'],
              ]);
              const { o, page: tab, close } = await clicksOn(app.baseUrl);
              const fill = async (starts: string, percent: string) => {
                const label = tab
                  .locator('label')
                  .filter({ hasText: 'Frame · bill up to how many percent' });
                assert.match(await label.innerText(), new RegExp(starts, 'u'));
                await label.locator('input').fill(percent);
              };
              try {
                await o.home();
                await o.sidebar('Project');
                await o.open('Clicked hall');
                const address = o.address();
                await o.press('Bill phases');
                await fill(
                  '0 % billed, CAD 0\\.00 · at most 100 % more, CAD 10,000\\.00',
                  '140',
                );
                await o.press('Review Bill phases');
                assert.match(
                  await o.text(),
                  /It cannot be billed above 100 %\. Billed so far: 0 % \(0\.00\), so at most 100 % more\./u,
                );
                await fill('0 % billed', '40');
                await o.press('Review Bill phases');
                await o.press('Confirm Bill phases');
                assert.match(await o.text(), /Bill phases: done/u);
                await o.visit(address);
                assert.match(
                  await o.text(),
                  /Billed so far 40 %, CAD 4,000\.00 of CAD 10,000\.00, CAD 4,000\.00 of it on a draft\. At most 60 % more, CAD 6,000\.00, is still to bill\./u,
                );
                assert.deepEqual(await kept(p.lines[0]!), [
                  ['0', '40', '1000000', '400000', '80000'],
                ]);
              } finally {
                await close();
              }
            },
          );

          await t.test(
            'who may not read the bills is told no figure',
            async () => {
              const p = await project('Ramp', [['Slab', '900']]);
              await press(p, ['10']);
              const set = (value: string) =>
                pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE permission_id=$1`,
                  [`${NS}permission.custom_invoice_lines_read`],
                );
              await set('now()');
              try {
                assert.match(
                  await page(p.id),
                  /^Billed so far\s*Not shown to you\.$/u,
                );
                assert.deepEqual(await left(p.id), { status: 'withheld' });
              } finally {
                await set('NULL');
              }
            },
          );

          await t.test(
            'back to the design that bills whole lines, and forward again: never above 10,000.00',
            async () => {
              const p = await project('Weir', [['Sill', '10000', '2000']]);
              const line = p.lines[0]!;
              const issued = (await press(p, ['40'])).documentId!;
              assert.equal(await issue(issued, '4000'), 'succeeded');
              await press(p, ['70']);
              assert.equal(
                (await opened.service.rollback()).status,
                'rolledBack',
              );
              // The design before has no such button at all.
              assert.notEqual(await said(press(p)), 'done');
              assert.deepEqual(
                (await kept(line)).map((row) => row[3]),
                ['400000', '300000'],
              );
              await ship(shares());
              const rest = (await press(p, ['100'])).documentId!;
              assert.equal(await issue(rest, '6000'), 'succeeded');
              assert.deepEqual(
                (await kept(line)).map((row) => row[3]),
                ['400000', '600000'],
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
