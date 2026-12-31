// postgres-suite: postgres-661 (estimate 120 s)
/**
 * GOING-OUT-1 on PostgreSQL, through the pages: a date that is further away
 * than a year is said before it is saved, and the same yes goes on; a company
 * that named another distance for a record type is told after that one. An edit
 * says nothing of a date that stood there. Permits and visits are a test case
 * only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { NS } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'tenantShared',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Ends on', type: 'date' },
  ],
});
const ahead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const words = (html: string) =>
  html
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;/gu, '"')
    .replace(/\s+/gu, ' ');

test(
  'a date that is far away is said before the yes',
  { timeout: 600_000 },
  (t) =>
    withEphemeralPostgres(
      'going-out-far-dates',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const options = { databaseUrl, tenantSlug: 'going-out-far-dates' };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const change = await opened.service.draft(
            {
              kind: 'changeSet',
              patches: [
                type('Permits'),
                type('Visits'),
                {
                  kind: 'declareFarDates',
                  entity: `${NS}:entity.custom_visits`,
                  days: '90',
                },
              ],
            },
            'visualBuilder',
          );
          assert.equal(change.status, 'drafted', JSON.stringify(change));
          await opened.service.approve(change.patchId);
          await opened.service.activate(change.patchId);

          const headers = {
            cookie: 'northstar-demo-actor=manager',
            origin: new URL(app.baseUrl).origin,
          };
          const inputsOf = (html: string) => {
            const body = new URLSearchParams();
            for (const [input] of html.matchAll(/<input\b[^>]*>/gu)) {
              const name = /\bname="([^"]+)"/u.exec(input)?.[1];
              if (name)
                body.set(
                  name,
                  (/\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '')
                    .replace(/&quot;/gu, '"')
                    .replace(/&amp;/gu, '&'),
                );
            }
            for (const [, name, options] of html.matchAll(
              /<select\b[^>]*\bname="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gu,
            ))
              body.set(
                name!,
                /<option value="([^"]*)"(?: selected)?>/u.exec(options!)?.[1] ??
                  '',
              );
            return body;
          };
          /** The form as a person fills it: opened, typed and sent. */
          const form = async (
            local: string,
            values: Record<string, string>,
            record?: string,
          ) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${NS}:surface.${local}_form`);
            if (record) url.searchParams.set('record', record);
            const html = await (await fetch(url, { headers })).text();
            const found =
              /<form id="surface-record-form"[^>]*>([\s\S]*?)<\/form>/u.exec(
                html,
              );
            assert.ok(found, words(html).slice(0, 600));
            const body = inputsOf(found[1]!);
            for (const [name, value] of Object.entries(values)) {
              const field = `${NS}:field.${local}_${name}`;
              body.set(`value:${field}`, value);
            }
            const send = async (sent: URLSearchParams) => {
              const answer = await fetch(url, {
                method: 'POST',
                headers,
                body: sent,
                redirect: 'manual',
              });
              return { status: answer.status, html: await answer.text() };
            };
            const first = await send(body);
            assert.doesNotMatch(first.html, /OPERATION_INPUT_INVALID/u);
            return {
              id: body.get('recordId')!,
              asked: first.html.includes('data-confirmation-step="farDates"'),
              said: words(first.html),
              yes: async () => {
                const done = await send(
                  inputsOf(
                    /data-confirmation-step="farDates">([\s\S]*?)<\/form>/u.exec(
                      first.html,
                    )![1]!,
                  ),
                );
                assert.ok(
                  // The panel at the side keeps an empty one ready, hidden.
                  done.status < 400 &&
                    !/role="alert"(?![^>]*\bhidden\b)/u.test(done.html),
                  `${String(done.status)} ${words(done.html).slice(-1500)}`,
                );
              },
            };
          };
          const saved = async (local: string) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${NS}:surface.${local}_list`);
            return words(await (await fetch(url, { headers })).text());
          };

          await t.test('a year, where nothing was named', async () => {
            const near = await form('custom_permits', {
              name: 'Near',
              ends_on: ahead(360),
            });
            assert.equal(near.asked, false, near.said.slice(0, 400));
            assert.match(await saved('custom_permits'), /Near/u);
            const far = await form('custom_permits', {
              name: 'Far',
              ends_on: ahead(3650),
            });
            assert.match(
              far.said,
              new RegExp(
                `Nothing is saved yet\\. “Ends on” is ${ahead(3650)}, 3650 days from today\\. That is further away than a year\\. Check that it is the date you mean\\.`,
                'u',
              ),
            );
            assert.doesNotMatch(await saved('custom_permits'), /Far/u);
            // A warning, never a refusal: the ordinary yes goes on.
            await far.yes();
            assert.match(await saved('custom_permits'), /Far/u);
            // It stood there: another change of the record asks nothing.
            const named = await form(
              'custom_permits',
              { name: 'Renamed' },
              far.id,
            );
            assert.equal(named.asked, false, named.said.slice(0, 400));
            assert.match(await saved('custom_permits'), /Renamed/u);
            const moved = await form(
              'custom_permits',
              { ends_on: ahead(4000) },
              far.id,
            );
            assert.match(moved.said, /4000 days from today/u);
          });

          await t.test('the distance the company named', async () => {
            const near = await form('custom_visits', {
              name: 'Soon',
              ends_on: ahead(80),
            });
            assert.equal(near.asked, false, near.said.slice(0, 400));
            const far = await form('custom_visits', {
              name: 'Later',
              ends_on: ahead(120),
            });
            assert.match(
              far.said,
              /120 days from today\. That is further away than the 90 days your company set\./u,
            );
            await far.yes();
            assert.match(await saved('custom_visits'), /Later/u);
          });
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
