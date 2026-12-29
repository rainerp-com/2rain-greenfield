// postgres-suite: postgres-772 (estimate 120 s)
/**
 * PARTNER-CODES-1 on PostgreSQL, an issued bill that is made again: beside each
 * bulb stands the code its grower had for it at the Issue, whatever became of
 * that code since. The types are a made-up garden's; the program knows none.
 *
 * By hand: at the Issue Ada calls Hinge "4710" and, added later, "4711", and
 * Bolt "B-1". Then 4711 is archived and "4712" added, and B-1 is moved to Nut.
 * The bill still says 4711 and B-1 and nothing for Nut; a draft says 4712 and,
 * for Nut, B-1.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { auditFieldId } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import type { DocumentRequestError } from '../../packages/runtime/src/document-gateway.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  entity,
  field,
  id,
  invoiceTemplate,
  invoiceWordsTypes,
  relation,
  TEMPLATE,
} from '../helpers/invoice-words-fixture.js';
import { gardenTypes, TAGS_ARE_CODES } from '../helpers/partner-codes-types.js';

const MARK = 'Bulb · Mark of Grower';
const bulbStep = {
  relationId: relation('invoice_lines_bulb'),
  queryId: id('query', 'custom_bulb_list'),
};
const markVia = [
  bulbStep,
  {
    relationId: relation('tag_bulb'),
    queryId: id('query', 'custom_tag_list'),
    partner: relation('invoice_grower'),
  },
];
const paper = () => {
  const plain = invoiceTemplate();
  return {
    ...plain,
    layout: [
      plain.layout[0],
      ...plain.layout.slice(1).map((block) => ({
        ...block,
        columns: [
          ...(block as { columns: object[] }).columns,
          { fieldId: field('bulb_name'), label: 'Bulb', via: [bulbStep] },
          {
            fieldId: field('tag_mark'),
            label: MARK,
            via: markVia,
          },
        ],
        // PAPERS-GAPS-1 beside it: the lines stand by that code.
        order: {
          fieldId: field('tag_mark'),
          label: MARK,
          via: markVia,
          direction: 'descending',
        },
      })),
    ],
  };
};
const link = (of: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(target),
  label,
  required: false,
});

test(
  'an issued bill made again says the codes of the day it was issued',
  { timeout: 600_000 },
  (t) =>
    withCustomerLink('partner-codes-issued', async (f) => {
      const party = id('entity', 'party');
      const types = JSON.parse(
        JSON.stringify(
          invoiceWordsTypes().filter(
            (change) =>
              change.kind !== 'declareOpenItemPosting' &&
              ((change as { entity?: string }).entity === entity('invoice') ||
                (change.kind === 'addRecordType' &&
                  (change as { label?: string }).label === 'Invoice')),
          ),
        ).replaceAll(
          `"target":"${entity('client')}"`,
          `"target":"${party}","recipientScope":"tenantShared"`,
        ),
      ) as unknown[];
      await f.live({
        kind: 'changeSet',
        patches: [
          ...types,
          ...gardenTypes(),
          TAGS_ARE_CODES,
          link('invoice', 'grower', 'Grower'),
          link('invoice_lines', 'bulb', 'Bulb'),
          paper(),
        ],
      });

      const { world } = f;
      const add = async (
        of: string,
        values: Record<string, string>,
        links: Record<string, string> = {},
      ) => (await world.create(`custom_${of}`, values, links)).recordId;
      const [ada, bo] = [
        await add('grower', { name: 'Ada' }),
        await add('grower', { name: 'Bo' }),
      ];
      const bulbs = {
        Hinge: await add('bulb', { name: 'Hinge' }),
        Bolt: await add('bulb', { name: 'Bolt' }),
        Nut: await add('bulb', { name: 'Nut' }),
      };
      const tag = (grower: string, bulb: string, mark: string) =>
        add('tag', { mark }, { grower, bulb });
      const press = async (what: string, of: string, recordId: string) => {
        const { rows } = await f.pool.query<{ at: string }>(
          `SELECT max(revision)::text AS at FROM platform.trust_business_change_documents WHERE record_id=$1`,
          [recordId],
        );
        const done = await world.invoke(`custom_${of}_${what}`, {
          recordId,
          expectedRevision: Number(rows[0]!.at),
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      const invoice = async (names: readonly string[], grower = ada) => {
        const { recordId } = await world.create(
          'custom_invoice',
          {
            name: 'Invoice',
            currency: 'CAD',
            document_date: new Date().toISOString().slice(0, 10),
          },
          { client: f.morgan, grower },
        );
        const lines = [];
        for (const [at, name] of names.entries())
          lines.push(
            await world.create(
              'custom_invoice_lines',
              { line_number: String(at + 1), item: 'Sold', amount: '10' },
              { parent: recordId, bulb: bulbs[name as keyof typeof bulbs] },
            ),
          );
        return { recordId, lines };
      };
      const issue = async ({
        recordId,
        lines,
      }: Awaited<ReturnType<typeof invoice>>) => {
        const { revision } = await world.read('custom_invoice', recordId);
        const done = await world.invoke('custom_invoice_action_issue', {
          recordId,
          expectedRevision: revision,
          arguments: {
            total: String(lines.length * 10),
            lineSetDigest: openItemLineSetDigest(
              lines.map((one) => ({
                recordId: one.recordId,
                revision: one.revision,
              })),
            ),
          },
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      const make = (recordId: string, without?: string) =>
        f.app.runtime.entry.run({}, (view) =>
          f.app.runtime.documents!.generate!(
            view,
            {
              surfaceId: id('surface', 'custom_invoice_detail'),
              recordId,
              companyId: company,
            },
            TEMPLATE,
            randomUUID(),
            new AbortController().signal,
            undefined,
            without ?? null,
          ),
        );
      const text = async (made: ReturnType<typeof make>) => {
        const { versionId } = await made;
        const { rows } = await f.pool.query<{ bytes: Buffer }>(
          `SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
             USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`,
          [versionId],
        );
        return documentPdfText(rows[0]!.bytes);
      };

      /** No change of Customize lets these links change on a saved record yet, so
       * what such a write leaves is written here: the link and its document. */
      const setLink = async (
        local: string,
        recordId: string,
        name: string,
        from: string,
        to: string,
      ) => {
        const relationId = relation(`${local}_${name}`);
        const state = (value: string) => ({
          state: 'VALUE',
          representation: 'VALUE',
          value,
        });
        const client = await f.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          const moved = await client.query(
            `UPDATE north_star_module.${physicalNameFor('table', entity(local))}
                SET ${physicalNameFor('column', `${relationId}/target-record-id`)}=$2 WHERE record_id=$1`,
            [recordId, to],
          );
          assert.equal(moved.rowCount, 1);
          const written = await client.query(
            `INSERT INTO platform.trust_business_change_documents OVERRIDING USER VALUE
               SELECT (jsonb_populate_record(NULL::platform.trust_business_change_documents,
                 to_jsonb(d) - 'stored_order' || jsonb_build_object('change_document_id',gen_random_uuid(),
                   'invocation_id',gen_random_uuid(),'changes',$2::jsonb))).*
                 FROM platform.trust_business_change_documents d WHERE d.record_id=$1 ORDER BY d.stored_order DESC LIMIT 1`,
            [
              recordId,
              JSON.stringify([
                {
                  fieldId: auditFieldId(relationId),
                  oldState: state(from),
                  newState: state(to),
                },
              ]),
            ],
          );
          assert.equal(written.rowCount, 1);
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };

      await tag(ada, bulbs.Hinge, '4710');
      const newer = await tag(ada, bulbs.Hinge, '4711');
      const gone = await tag(ada, bulbs.Hinge, 'GONE-1');
      const moves = await tag(ada, bulbs.Bolt, 'B-1');
      await tag(bo, bulbs.Hinge, 'HX-9');
      // Taken off before the Issue: it was no code of that day.
      await press('archive', 'tag', gone);
      const issued = await invoice(['Hinge', 'Bolt', 'Nut']);
      const draft = await invoice(['Hinge', 'Bolt', 'Nut']);
      await issue(issued);

      await t.test('the first paper says the codes of that day', async () => {
        const said = await text(make(issued.recordId));
        assert.match(said, /Hinge\s+4711/u, said);
        assert.match(said, /Bolt\s+B-1/u, said);
        assert.doesNotMatch(said, /4710|GONE|HX-9/u, said);
        // B-1 before 4711, and the line without a code last.
        assert.match(said, /Bolt[\s\S]*Hinge[\s\S]*Nut/u, said);
      });

      await press('archive', 'tag', newer);
      await tag(ada, bulbs.Hinge, '4712');
      await press('restore', 'tag', gone);
      await setLink('tag', moves, 'bulb', bulbs.Bolt, bulbs.Nut);

      await t.test(
        'archived, replaced and moved since, it says the same',
        async () => {
          const said = await text(make(issued.recordId));
          assert.match(said, /Hinge\s+4711/u, said);
          assert.match(said, /Bolt\s+B-1/u, said);
          assert.doesNotMatch(said, /Nut\s+B-1/u, said);
          assert.doesNotMatch(said, /4710|4712|GONE|HX-9/u, said);
          // A draft goes by what stands today.
          const today = await text(make(draft.recordId));
          assert.match(today, /Hinge\s+4712/u, today);
          assert.match(today, /Nut\s+B-1/u, today);
          assert.doesNotMatch(today, /4711|Bolt\s+B-1/u, today);
        },
      );

      await t.test('the grower the bill named that day', async () => {
        await setLink('invoice', issued.recordId, 'grower', ada, bo);
        const said = await text(make(issued.recordId));
        assert.match(said, /Hinge\s+4711/u, said);
        assert.doesNotMatch(said, /HX-9/u, said);
      });

      await t.test(
        'where nothing says when a code came, it is said and none is printed',
        async () => {
          const cap = await add('bulb', { name: 'Cap' });
          Object.assign(bulbs, { Cap: cap });
          const cy = await add('grower', { name: 'Cy' });
          const known = await tag(cy, cap, 'C-1');
          const table = physicalNameFor('table', entity('tag'));
          const { rows } = await f.pool.query<{ name: string }>(
            `SELECT column_name AS name FROM information_schema.columns
              WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER'`,
            [table],
          );
          // A row that came with a copy of the data, and without its history.
          await f.pool.query(
            `INSERT INTO north_star_module.${table} (${rows.map(({ name }) => name).join(',')})
             SELECT ${rows.map(({ name }) => (name === 'record_id' ? 'gen_random_uuid()' : name)).join(',')}
               FROM north_star_module.${table} WHERE record_id=$1`,
            [known],
          );
          const bill = await invoice(['Cap'], cy);
          await issue(bill);
          const asked = await make(bill.recordId).then(
            () => assert.fail('made without a word'),
            (error: DocumentRequestError) => error,
          );
          assert.match(
            asked.message,
            /^Nothing says any more which code stood here on the day of the Issue: “Bulb · Mark of Grower” in “Lines”\. It stays empty\. Nothing was made\./u,
          );
          const said = await text(
            make(
              bill.recordId,
              (asked as unknown as { ask: { without: string } }).ask.without,
            ),
          );
          assert.match(said, /Cap/u);
          assert.doesNotMatch(said, /C-1/u, said);
        },
      );
    }),
);
