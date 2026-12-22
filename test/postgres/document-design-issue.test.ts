// postgres-suite: postgres-61 (estimate 150 s)
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { templatePatchFromForm } from '../../packages/customization/src/index.js';
import type { DocumentMetadata } from '../../packages/runtime/src/document-gateway.js';
import { worldOver } from '../agent/agent-world.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const companyId = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
const type = 'custom_work_sheet';
const TYPED = '<script>alert(1)</script> (${7*7}) \\) Tj';

// OWNER-PRINT-1: what an ISSUED copy holds, on the composed application, whose
// demo people hold the file permissions no signed-in staff person holds yet.
// The design is built by the form's own builder from the form's own choices.
test('an issued document prints the record exactly and never changes afterwards', async () => {
  await withEphemeralPostgres(
    'document-design-issue',
    async ({ connection, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'document-design-issue',
        port: 0,
      };
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const app = await startComposedApplication({
        ...options,
        documentDemoScanner: true,
      });
      const customize = await openCustomizeService(options);
      try {
        const { service } = customize;
        const live = async (change: unknown) => {
          const draft = await service.draft(change, 'visualBuilder');
          assert.equal(draft.status, 'drafted', JSON.stringify(draft));
          await service.approve(draft.patchId);
          await service.activate(draft.patchId);
          return draft.renderedDiff;
        };
        await live({
          kind: 'changeSet',
          patches: [
            {
              kind: 'addRecordType',
              label: 'Work Sheet',
              companyOwnership: 'entityOwned',
              fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Note', type: 'text' },
                {
                  label: 'Priority',
                  type: 'choice',
                  options: ['Normal', 'Urgent'],
                },
              ],
            },
            {
              kind: 'addLineTable',
              entity: ns + 'entity.' + type,
              label: 'Entries',
              fields: [
                { label: 'Description', type: 'text', required: true },
                { label: 'Hours', type: 'decimal', scale: 9 },
                { label: 'Charge', type: 'decimal', scale: 2 },
              ],
            },
          ],
        });
        const world = worldOver(app.runtime, String(connection.database));
        const sheet = await world.create(type, {
          name: 'WS-1',
          note: null,
          priority: ns + 'option.' + type + '_priority_urgent',
        });
        // More digits than a binary number keeps, a refund, an empty value.
        const lines = [
          ['1', 'First', '0.100000001', '90071992547409.93'],
          ['2', TYPED, '0.2', '-0.03'],
          ['3', 'Third', null, '0.10'],
        ] as const;
        const saved = [];
        // Saved last line first: the paper follows the line numbers.
        for (const [line_number, description, hours, charge] of [
          ...lines,
        ].reverse())
          saved.push(
            await world.create(
              type + '_lines',
              { line_number, description, hours, charge },
              { parent: sheet.recordId },
            ),
          );

        const target = async () => {
          const found = (await service.targets()).documentTemplateTargets?.find(
            ({ entityId }) => entityId === ns + 'entity.' + type,
          );
          assert.ok(found);
          return found;
        };
        const header = (name: string) =>
          `${ns}query.${type}_get/${ns}field.${type}_${name}`;
        const column = (name: string) =>
          `${ns}query.${type}_lines_list/${ns}relation.${type}_lines_parent/${ns}field.${type}_lines_${name}`;
        const choices = {
          label: 'Work paper',
          documentKind: 'workOrder',
          identity: header('name'),
          heading: 'Work done',
          body: 'Opening words',
          field_0: header('note'),
          field_1: header('priority'),
          tableLabel: 'Entries',
          column_0: column('description'),
          column_1: column('hours'),
          total_1: 'on',
          column_2: column('charge'),
          total_2: 'on',
          closing: 'Due in 30 days.',
          locale: 'en-CA',
          timeZone: 'America/Edmonton',
          currency: 'CAD',
          dateStyle: 'medium',
          pageSize: 'LETTER',
          pageNumbers: 'on',
        };
        const first = templatePatchFromForm(choices, await target());
        assert.match(
          await live(first),
          /Adds up “Hours”, “Charge” in a last row\./u,
        );

        const files = (mode: string, extra: Record<string, string> = {}) =>
          new URL(
            '/documents?' +
              new URLSearchParams({
                surface: ns + 'surface.' + type + '_detail',
                record: sheet.recordId,
                company: companyId,
                template: first.templateId,
                mode,
                ...extra,
              }).toString(),
            app.baseUrl,
          );
        const issue = async () => {
          const url = files('generate', { retryKey: randomUUID() });
          const response = await fetch(url, {
            method: 'POST',
            headers: { origin: url.origin },
          });
          assert.equal(response.status, 201, await response.clone().text());
          return (await response.json()) as DocumentMetadata;
        };
        const download = async (file: DocumentMetadata) => {
          const response = await fetch(
            files('download', { link: file.linkId, version: file.versionId }),
          );
          assert.equal(response.status, 200, await response.clone().text());
          return Buffer.from(await response.arrayBuffer());
        };
        const issued = await issue();
        const bytes = await download(issued);
        const text = documentPdfText(bytes);
        // The stored lines, added up by the database.
        const stored = await pool.query<{ hours: string; charge: string }>(
          `SELECT trim_scale(sum(${physicalNameFor('column', ns + 'field.' + type + '_lines_hours')}))::text AS hours,
                  sum(${physicalNameFor('column', ns + 'field.' + type + '_lines_charge')})::text AS charge
             FROM north_star_module.${physicalNameFor('table', ns + 'entity.' + type + '_lines')}
            WHERE archived_at IS NULL`,
        );
        assert.deepEqual(stored.rows, [
          { hours: '0.300000001', charge: '90071992547410.00' },
        ]);
        const printed = text.split('\n');
        const from = printed.indexOf('Total');
        assert.deepEqual(
          printed.slice(from, from + 3),
          ['Total', stored.rows[0]!.hours, stored.rows[0]!.charge],
          'the totals on paper differ from the record',
        );
        assert.deepEqual(
          ['First', 'Third'].map((word) => printed.indexOf(word) > 0),
          [true, true],
        );
        assert.ok(printed.indexOf('First') < printed.indexOf('Third'));
        assert.ok(printed.indexOf('Third') < from);
        // An empty value is a dash, a choice its label, typed text is text.
        assert.match(text, /Note: \x97/u);
        assert.match(text, /Priority: Urgent/u);
        assert.ok(text.replaceAll('\n', ' ').includes('<script>alert(1)'));
        assert.doesNotMatch(
          bytes.toString('latin1'),
          /\/(?:JavaScript|JS|OpenAction|AA|Launch|URI)\b/u,
        );
        assert.match(text, /Due in 30 days\./u);

        // Afterwards the design, the record, its lines and the company change.
        await live(
          templatePatchFromForm(
            {
              ...choices,
              previousRevisionId: first.revisionId,
              heading: 'Other words',
              total_1: '',
              total_2: '',
            },
            await target(),
          ),
        );
        const renamed = async (
          table: string,
          field: string,
          value: string,
          record: string,
        ) => {
          const changed = await pool.query(
            `UPDATE north_star_module.${physicalNameFor('table', ns + 'entity.' + table)}
                SET ${physicalNameFor('column', ns + 'field.' + field)}=$1,
                    record_revision=record_revision+1
              WHERE record_id=$2`,
            [value, record],
          );
          assert.equal(changed.rowCount, 1);
        };
        await renamed(type, type + '_name', 'WS-1 changed', sheet.recordId);
        await renamed(
          type + '_lines',
          type + '_lines_charge',
          '1.00',
          saved[0]!.recordId,
        );
        await renamed(
          'legal_entity',
          'legal_entity_name',
          'Another name',
          companyId,
        );
        const again = await download(issued);
        const digest = (value: Buffer) =>
          createHash('sha256').update(value).digest('hex');
        assert.equal(digest(again), digest(bytes), 'an issued copy changed');
        const later = documentPdfText(await download(await issue()));
        assert.match(later, /Another name/u);
        assert.match(later, /WS-1 changed/u);
        assert.match(later, /Other words/u);
        assert.doesNotMatch(later, /^Total$/mu);

        // Nor can the stored version be pointed at other bytes.
        await assert.rejects(
          pool.query(
            `UPDATE platform.document_versions v SET digest=o.digest
               FROM platform.document_versions o
              WHERE v.version_id=$1 AND o.version_id<>$1`,
            [issued.versionId],
          ),
          /Published attachment evidence is immutable/u,
          'an issued copy could be replaced',
        );
      } finally {
        await customize.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
