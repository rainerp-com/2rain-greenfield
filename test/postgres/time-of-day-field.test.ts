// postgres-suite: postgres-72 (estimate 120 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../agent/agent-world.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app';
// SDG-S4 on a running server: a tenant Site gets a time-of-day "Opens"
// field (addField timeOfDay). The record form takes 09:30 and 07:00 as
// typed, refuses 25:00 and 07:00:30 by the sentence, stores zero seconds in
// time(0) and the list query reads them back in time order.
const site = (local: string) => `${ns}:field.custom_site_${local}`;
const siteChange = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Site',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addField',
      entity: `${ns}:entity.custom_site`,
      field: { label: 'Opens', type: 'timeOfDay' },
    },
  ],
};

test(
  'a time-of-day field is entered HH:MM, stored as time(0) and read back sorted',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'time-of-day-field',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'time-of-day-field',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const drafted = await opened.service.draft(
            siteChange,
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await opened.service.approve(drafted.patchId);
          await opened.service.activate(drafted.patchId);

          const formUrl = new URL(app.baseUrl);
          formUrl.searchParams.set('surface', `${ns}:surface.custom_site_form`);
          formUrl.searchParams.set(
            `${ns}:parameter.custom_site_get_legal_entity_scope`,
            COMPANY,
          );
          const headers = {
            cookie: 'northstar-demo-actor=manager',
            origin: formUrl.origin,
          };
          const post = async (name: string, opens: string) => {
            const formPage = await (await fetch(formUrl, { headers })).text();
            const formMatch =
              /<form id="surface-record-form" method="post" action="([^"]*)">([\s\S]*?)<\/form>/u.exec(
                formPage,
              );
            assert.ok(formMatch, formPage.slice(0, 1500));
            assert.match(
              formMatch[2]!,
              /<input type="time" step="60"[^>]*data-logical-field="timeOfDay">/u,
            );
            const body = new URLSearchParams();
            for (const [input] of formMatch[2]!.matchAll(/<input\b[^>]*>/gu)) {
              const key = /\bname="([^"]+)"/u.exec(input)?.[1];
              if (key)
                body.set(key, /\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '');
            }
            body.set(`value:${site('name')}`, name);
            body.set(`value:${site('opens')}`, opens);
            body.set('idempotencyKey', randomUUID());
            const response = await fetch(
              new URL(formMatch[1]!.replaceAll('&amp;', '&'), formUrl),
              { method: 'POST', headers, body },
            );
            return {
              status: response.status,
              html: await response.text(),
              recordId: body.get('recordId'),
            };
          };
          for (const typed of ['25:00', '07:00:30']) {
            const refused = await post(`Refused ${typed}`, typed);
            assert.equal(refused.status, 422, refused.html.slice(-800));
            assert.match(
              refused.html,
              /Enter a time of day as HH:MM on a 24-hour clock, such as 07:00 or 17:30\./u,
              typed,
            );
          }
          const depot = await post('Depot', '09:30');
          assert.equal(depot.status, 200, depot.html.slice(-1500));
          const yard = await post('Yard', '07:00');
          assert.equal(yard.status, 200, yard.html.slice(-1500));

          // Stored as the wall-clock time itself, zero seconds, no zone.
          const column = await pool.query<{ data_type: string }>(
            `SELECT format_type(atttypid, atttypmod) AS data_type
               FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
              WHERE a.attnum > 0 AND NOT a.attisdropped
                AND format_type(atttypid, atttypmod) LIKE 'time%'
                AND format_type(atttypid, atttypmod) NOT LIKE 'timestamp%'
                AND c.relname LIKE 'nsm_%'`,
          );
          assert.deepEqual(
            column.rows.map((r) => r.data_type),
            ['time(0) without time zone'],
          );

          const sorted = await app.runtime.entry.run(
            { headers },
            async (view) =>
              (
                await app.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${ns}:query.custom_site_list`,
                  arguments: {
                    includeArchived: false,
                    [`${ns}:parameter.custom_site_list_legal_entity_scope`]:
                      COMPANY,
                    list: {
                      cursor: null,
                      matchMode: 'substring',
                      pageSize: 100,
                      relationLabels: [],
                      schemaVersion: SHARED_LIST_QUERY_VERSION,
                      search: '',
                      sort: [
                        { direction: 'ascending', fieldId: site('opens') },
                      ],
                    },
                  },
                })
              ).records,
          );
          assert.deepEqual(
            sorted.map((r) => [
              r.values[site('name')],
              r.values[site('opens')],
            ]),
            [
              ['Yard', '07:00:00'],
              ['Depot', '09:30:00'],
            ],
          );
          assert.deepEqual(
            sorted.map((r) => r.recordId),
            [yard.recordId, depot.recordId],
          );

          // The list shows each time of day as HH:MM.
          const url = new URL(app.baseUrl);
          url.searchParams.set('surface', `${ns}:surface.custom_site_list`);
          url.searchParams.set(
            `${ns}:parameter.custom_site_list_legal_entity_scope`,
            COMPANY,
          );
          const html = await (await fetch(url, { headers })).text();
          const row = new RegExp(
            `data-record-id="${String(depot.recordId)}">([\\s\\S]*?)</tr>`,
            'u',
          ).exec(html);
          assert.ok(row, 'the depot is listed');
          assert.match(row[1]!, />09:30</u);
          assert.doesNotMatch(html, /Refused/u);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
