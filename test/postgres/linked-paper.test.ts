// postgres-suite: postgres-452 (estimate 180 s)
/**
 * PAPERS-LINKED-1 on PostgreSQL: a paper prints the records that link to its
 * record, what stands under each, their sum and the total the page works out,
 * by the page's own requests. What the maker may not see is named before the
 * paper is made and never printed as 0; a made paper keeps its bytes whatever
 * happens to those records; another company's records never count.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { installableRelease } from '../helpers/combined-business.js';
import { HIRE, JOB } from '../helpers/linked-paper-design.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const parsed = (patch: unknown): CustomizationPatch => {
  const result = parseCustomizationPatch(patch);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
const TYPES = parsed({
  kind: 'changeSet',
  patches: [
    ...JOB.type,
    ...HIRE.type,
    // What was bought for the job, each in the currency it was paid in.
    {
      kind: 'addRecordType',
      label: 'Purchase',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        {
          label: 'Cost',
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Currency' },
          required: true,
        },
      ],
    },
    {
      kind: 'addLink',
      entity: 'northstar.app:entity.custom_purchase',
      target: JOB.entity,
      label: 'Job',
      required: false,
    },
  ],
});
const applied = applyCustomizationPatches(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  [TYPES],
  undefined,
  true,
);
assert.ok(applied.status === 'applied', JSON.stringify(applied));
const papers = {
  job: JOB.paper(applied.authored),
  hire: HIRE.paper(applied.authored),
};
const bought = 'northstar.app:field.custom_purchase_';
/** Only a figure of the linked records, none of their rows. */
const figureOnly = JOB.paper(applied.authored, {
  label: 'Total sheet',
  documentKind: 'quote',
  identityField: JOB.field('name'),
  fields: [JOB.field('name')],
  under: [JOB.agreed],
  format: { currency: 'CAD' },
});
const costs = JOB.paper(applied.authored, {
  label: 'Cost sheet',
  documentKind: 'workOrder',
  identityField: JOB.field('name'),
  fields: [JOB.field('name')],
  linked: {
    relation: 'northstar.app:relation.custom_purchase_job',
    label: 'Bought',
    columns: [`${bought}name`, `${bought}cost`],
    sum: `${bought}cost`,
  },
  format: { currency: 'CAD' },
});
/** The same job without the new choice: only its own fields. */
const plain = JOB.paper(applied.authored, {
  label: 'Plain sheet',
  documentKind: 'quote',
  identityField: JOB.field('name'),
  fields: [JOB.field('name'), JOB.field('discount')],
  format: { currency: 'CAD' },
});

test(
  'a paper shows what stands on linked records',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres('linked-paper', async ({ connection: c, pool }) => {
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const app = await startComposedApplication({
        compiledApplication: installableRelease([
          TYPES,
          parsed(papers.job),
          parsed(papers.hire),
          parsed(plain),
          parsed(figureOnly),
          parsed(costs),
        ]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'linked-paper',
        documentDemoScanner: true,
      });
      try {
        const world = worldOver(app.runtime, String(c.database));
        const make = async (
          surface: string,
          record: string,
          template: string,
          more: Record<string, string> = {},
          company = COMPANY,
        ) => {
          const url = new URL('/documents', app.baseUrl);
          url.search = new URLSearchParams({
            surface: `northstar.app:surface.${surface}_detail`,
            record,
            company,
            template,
            ...more,
          }).toString();
          return fetch(
            url,
            more.mode === 'generate'
              ? { method: 'POST', headers: { origin: app.baseUrl } }
              : {},
          );
        };
        const pdf = async (response: Response) => {
          assert.equal(response.status, 200, await response.clone().text());
          return Buffer.from(await response.arrayBuffer());
        };
        const made = async (
          surface: string,
          record: string,
          template: string,
          more: Record<string, string> = {},
          company = COMPANY,
        ) => {
          const response = await make(
            surface,
            record,
            template,
            { mode: 'generate', retryKey: randomUUID(), ...more },
            company,
          );
          assert.equal(response.status, 201, await response.clone().text());
          const paper = (await response.json()) as {
            versionId: string;
            linkId: string;
          };
          const bytes = async () =>
            pdf(
              await make(
                surface,
                record,
                template,
                {
                  mode: 'download',
                  version: paper.versionId,
                  link: paper.linkId,
                },
                company,
              ),
            );
          return { ...paper, bytes };
        };
        const inOrder = (text: string, words: readonly string[]) => {
          let from = 0;
          for (const word of words) {
            const at = text.indexOf(word, from);
            assert.ok(at >= 0, `${word} after ${String(from)} in:\n${text}`);
            from = at + word.length;
          }
        };
        const sectionsOf = async (
          design: typeof JOB,
          names: readonly (readonly [string, string, string | null])[],
        ) => {
          const [type, part] = [design.entity, design.partEntity].map(
            (one) => one.split(':entity.')[1]!,
          ) as [string, string];
          const record = (
            await world.create(type, { name: 'Gate', discount: '-30' })
          ).recordId;
          const parts: string[] = [];
          for (const [index, [name, price, note]] of names.entries()) {
            const { recordId } = await world.create(
              part,
              // Entered last first: the paper's order is its own.
              { name, position: String(100 - index), price, note },
              { [type.replace('custom_', '')]: record },
            );
            parts.push(recordId);
            for (const n of [1, 2])
              await world.create(
                `${part}_lines`,
                {
                  line_number: String(n),
                  what: `${name} part ${String(n)}`,
                  quantity: String(n),
                },
                { parent: recordId },
              );
          }
          return { record, parts, part, type };
        };
        const change = async (
          type: string,
          record: string,
          values: Record<string, string>,
        ) => {
          const { revision } = await world.read(type, record);
          const done = await world.invoke(`${type}_update`, {
            recordId: record,
            expectedRevision: revision,
            patch: Object.fromEntries(
              Object.entries(values).map(([name, value]) => [
                `northstar.app:field.${type}_${name}`,
                value,
              ]),
            ),
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const job = await sectionsOf(JOB, [
          ['Doors', '700', null],
          ['Frame', '1500', 'Painted'],
          ['Posts', '2400', 'Set in concrete'],
        ]);
        const job2 = await sectionsOf(JOB, [['Other', '99', null]]);
        let first: Awaited<ReturnType<typeof made>>;
        let original: Buffer;

        await t.test(
          'sections in their order, the lines under each, the sum, the discount and the total of the page',
          async () => {
            const page = await world.read(job.type, job.record);
            assert.equal(Number(page.values[JOB.agreed]), 4570);
            first = await made(job.type, job.record, papers.job.templateId);
            original = await first.bytes();
            const text = documentPdfText(original);
            inOrder(text, [
              'Name: Gate',
              'Section',
              'Posts',
              'Set in concrete',
              '2,400.00',
              'Posts part 1',
              'Posts part 2',
              'Frame',
              '1,500.00',
              'Frame part 1',
              'Doors',
              '-',
              '700.00',
              'Doors part 2',
              'Total',
              '4,600.00',
              'Discount: -30.00',
              'Agreed total: 4,570.00',
            ]);
            assert.ok(!text.includes('Other'), 'another job’s section');
          },
        );

        await t.test('the same paper of another trade', async () => {
          const hire = await sectionsOf(HIRE, [
            ['Second drop', '40.5', null],
            ['First drop', '59.5', null],
          ]);
          const text = documentPdfText(
            await (
              await made(hire.type, hire.record, papers.hire.templateId)
            ).bytes(),
          );
          inOrder(text, [
            'First drop',
            '59.50',
            'First drop part 1',
            'Second drop',
            '40.50',
            '100.00',
            'Agreed total: 70.00',
          ]);
        });

        await t.test(
          'a section changed, taken off or added later leaves the made paper as it was',
          async () => {
            const [doors, , posts] = job.parts as [string, string, string];
            await change(job.part, doors, { price: '900' });
            const second = documentPdfText(
              await (
                await made(job.type, job.record, papers.job.templateId)
              ).bytes(),
            );
            inOrder(second, ['900.00', '4,800.00', 'Agreed total: 4,770.00']);
            const archive = async (type: string, record: string) => {
              const { revision } = await world.read(type, record);
              const gone = await world.invoke(`${type}_archive`, {
                recordId: record,
                expectedRevision: revision,
              });
              assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
            };
            for (const line of await world.list(JOB.lineList, {
              parentScope: { recordId: posts, relationId: JOB.lines },
            }))
              await archive(`${job.part}_lines`, line.recordId);
            await archive(job.part, posts);
            assert.ok((await first.bytes()).equals(original));
            const third = documentPdfText(
              await (
                await made(job.type, job.record, papers.job.templateId)
              ).bytes(),
            );
            assert.ok(!third.includes('Posts'));
            inOrder(third, ['2,400.00', 'Agreed total: 2,370.00']);
          },
        );

        await t.test(
          'amounts in two currencies are never added up',
          async () => {
            const buy = (name: string, currency: string, cost: string) =>
              world.create(
                'custom_purchase',
                { name, currency, cost },
                { job: job.record },
              );
            await buy('Steel', 'CAD', '100.1');
            await buy('Paint', 'CAD', '20.05');
            const text = documentPdfText(
              await (
                await made(job.type, job.record, costs.templateId)
              ).bytes(),
            );
            inOrder(text, [
              'Paint',
              '20.05',
              'Steel',
              '100.10',
              'Total',
              '120.15',
            ]);
            await buy('Motor', 'USD', '5');
            const refused = await make(job.type, job.record, costs.templateId, {
              mode: 'generate',
              retryKey: randomUUID(),
            });
            assert.equal(refused.status, 422, 'two currencies in one sum');
            assert.match(
              ((await refused.json()) as { message: string }).message,
              /“Bought” are in more than one currency/u,
            );
          },
        );

        const withdraw = async (permission: string) => {
          const taken = await pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL',
            [permission],
          );
          assert.ok(taken.rowCount, permission);
          return () =>
            pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
              [permission],
            );
        };

        await t.test(
          'lines the maker may not see are left out by name, the sections stay',
          async (one) => {
            const back = await withdraw(
              `northstar.app:permission.${job.part}_lines_read`,
            );
            // Also when a claim below fails: the next case starts whole.
            one.after(back);
            const asked = await make(
              job.type,
              job.record,
              papers.job.templateId,
              { mode: 'generate', retryKey: randomUUID() },
            );
            const question = (await asked.json()) as {
              message: string;
              without: string;
            };
            assert.equal(asked.status, 409, question.message);
            assert.match(
              question.message,
              /may not see: the lines under “Section”\. Nothing was made\./u,
            );
            const paper = await made(
              job.type,
              job.record,
              papers.job.templateId,
              { without: question.without },
            );
            const text = documentPdfText(await paper.bytes());
            inOrder(text, ['Frame', '1,500.00', 'Doors', '2,400.00']);
            assert.ok(!text.includes('part 1'), text);
            assert.ok(text.includes('Agreed total: 2,370.00'), text);
            await back();
          },
        );

        await t.test(
          'what the maker may not see is named, asked about and never printed as 0',
          async (one) => {
            const sheet = await made(
              job.type,
              job.record,
              figureOnly.templateId,
            );
            assert.match(
              documentPdfText(await sheet.bytes()),
              /Agreed total: 2,370\.00/u,
            );
            const permission = `northstar.app:permission.${job.part}_read`;
            const back = await withdraw(permission);
            // Also when a claim below fails: the next case starts whole.
            one.after(back);
            const count = async () =>
              Number(
                (
                  await pool.query<{ n: string }>(
                    'SELECT count(*) AS n FROM platform.document_versions',
                  )
                ).rows[0]!.n,
              );
            const before = await count();
            const asked = await make(
              job.type,
              job.record,
              papers.job.templateId,
              { mode: 'generate', retryKey: randomUUID() },
            );
            const question = (await asked.json()) as {
              message: string;
              without: string;
            };
            assert.equal(asked.status, 409, question.message);
            assert.match(
              question.message,
              /^This paper leaves out what you may not see: “Section”, “Agreed total”\. Nothing was made\./u,
            );
            assert.equal(await count(), before, 'nothing is made unasked');
            const preview = documentPdfText(
              await pdf(
                await make(job.type, job.record, papers.job.templateId, {
                  mode: 'template-preview',
                }),
              ),
            );
            assert.ok(
              preview.includes('may not see: “Section”') ||
                preview.includes('may not see: \u0093Section\u0094'),
              preview,
            );
            const wrong = await make(
              job.type,
              job.record,
              papers.job.templateId,
              {
                mode: 'generate',
                retryKey: randomUUID(),
                without: createHash('sha256').update('yes').digest('hex'),
              },
            );
            assert.equal(wrong.status, 409, 'a yes to another list');
            const text = documentPdfText(
              await (
                await made(job.type, job.record, papers.job.templateId, {
                  without: question.without,
                })
              ).bytes(),
            );
            assert.ok(text.includes('Discount: -30.00'), text);
            for (const word of ['Section', 'Frame', 'Agreed total', '0.00\n'])
              assert.ok(
                !text.replace('-30.00', '').includes(word),
                `${word} in\n${text}`,
              );
            // A figure alone was added up from sections too.
            const figure = await make(
              job.type,
              job.record,
              figureOnly.templateId,
              {
                mode: 'download',
                version: sheet.versionId,
                link: sheet.linkId,
              },
            );
            assert.equal(figure.status, 404, 'a figure of unseen records');
            // The earlier paper was made from sections: it is closed as well.
            const closed = await make(
              job.type,
              job.record,
              papers.job.templateId,
              {
                mode: 'download',
                version: first.versionId,
                link: first.linkId,
              },
            );
            assert.equal(closed.status, 404, 'a paper of unseen records');
            await back();
            assert.ok((await first.bytes()).equals(original));
          },
        );

        await t.test(
          'more sections than a paper holds are refused in words',
          async () => {
            for (let n = 0; n < 100; n++)
              await world.create(
                job2.part,
                { name: `S${String(n)}`, position: String(n), price: '1' },
                { job: job2.record },
              );
            const refused = await make(
              job2.type,
              job2.record,
              papers.job.templateId,
              { mode: 'generate', retryKey: randomUUID() },
            );
            assert.equal(refused.status, 422);
            assert.match(
              ((await refused.json()) as { message: string }).message,
              /“Section” takes in 101 records and a paper shows or adds up at most 100/u,
            );
          },
        );

        await t.test(
          'a paper without the new choice says what it did',
          async () => {
            const sheet = await made(job.type, job.record, plain.templateId);
            const { rows } = await pool.query<{
              source: Record<string, unknown>;
            }>(
              'SELECT generated_source AS source FROM platform.document_versions WHERE version_id=$1',
              [sheet.versionId],
            );
            const { source } = rows[0]!;
            assert.ok(!('leftOut' in source));
            assert.deepEqual(
              Object.keys((source.queries as object[])[0]!).sort(),
              [
                'companyId',
                'entityId',
                'fields',
                'parentRelationId',
                'queryDigest',
                'queryId',
                'rows',
              ],
            );
          },
        );
      } finally {
        await app.close();
      }
    }),
);
