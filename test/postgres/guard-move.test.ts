// postgres-suite: postgres-785 (estimate 1068 s)
/**
 * CROSS-RECORD-RULES S1 (docs/design-notes/CROSS-RECORD-RULES.md §2): an
 * owner puts "Start on Assembly waits for the linked Fabrication to be Done"
 * on a record type through Customize (`guardMove`, the screen form's member),
 * and the serving runtime refuses Start in the move's own transaction until
 * the linked Fabrication is Done. The refusal names the blocking record only
 * to a person who may read it (A8): a crossed company, an archived or a
 * dangling link, an empty link (A9) and a person without the Fabrication get
 * all read the same sentence that names no record and no count.
 *
 * Controls (test/evidence/CROSS-RECORD-RULES-S1.expected-red.json): C-a1 the
 * guard binds; C-a2 a crossed company is never named; C-a3 the title only to
 * a reader. Assembly and Fabrication are test cases only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const assembly = `${NS}:entity.custom_assembly`;
const fabrication = `${NS}:entity.custom_fabrication`;
const link = `${NS}:relation.custom_assembly_fabrication`;
const assemblyNumber = `${NS}:field.custom_assembly_number`;
const fabricationNumber = `${NS}:field.custom_fabrication_number`;
const GUARD = 'MODULE_TRANSITION_GUARD_REFUSED';
const READ = `${NS}:permission.custom_fabrication_read`;

interface Outcome {
  readonly code: string;
  readonly message: string;
}
async function outcomeOf(
  run: () => Promise<{ outcome: string }>,
): Promise<Outcome> {
  try {
    const result = await run();
    return { code: `accepted:${result.outcome}`, message: '' };
  } catch (error) {
    const caught = error as { code?: unknown; message?: unknown };
    return {
      code: String(caught.code ?? error),
      message: String(caught.message ?? ''),
    };
  }
}
const refused = (message: string): Outcome => ({ code: GUARD, message });

test(
  'a move waits for its linked record and names it only to a reader (CROSS-RECORD-RULES S1)',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'guard-move',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'guard-move',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const { service } = opened;
          const world = worldOver(app.runtime, String(connection.database));
          const apply = async (change: unknown, channel: string) => {
            const drafted = await service.draft(
              change as Parameters<typeof service.draft>[0],
              channel as Parameters<typeof service.draft>[1],
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            await service.activate(drafted.patchId);
            return drafted;
          };
          await apply(
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Fabrication',
                  companyOwnership: 'entityOwned',
                  fields: [{ label: 'Number', type: 'text', required: true }],
                },
                {
                  kind: 'addRecordType',
                  label: 'Assembly',
                  companyOwnership: 'entityOwned',
                  fields: [{ label: 'Number', type: 'text', required: true }],
                },
                {
                  kind: 'addLink',
                  entity: assembly,
                  label: 'Fabrication',
                  target: fabrication,
                  required: false,
                },
                {
                  kind: 'declareLifecycle',
                  entity: fabrication,
                  initial: 'Open',
                  states: [
                    { label: 'Open' },
                    { label: 'In progress' },
                    { label: 'Done' },
                  ],
                  transitions: [
                    { label: 'Begin', from: 'Open', to: 'In progress' },
                    { label: 'Finish', from: 'In progress', to: 'Done' },
                  ],
                },
                {
                  kind: 'declareLifecycle',
                  entity: assembly,
                  initial: 'Planned',
                  states: [
                    { label: 'Planned' },
                    { label: 'Started' },
                    { label: 'Held' },
                  ],
                  transitions: [
                    { label: 'Start', from: 'Planned', to: 'Started' },
                    { label: 'Resume', from: 'Held', to: 'Started' },
                    { label: 'Hold', from: 'Planned', to: 'Held' },
                  ],
                },
              ],
            },
            'declarativeEditor',
          );
          // The screen form's choice, from the live catalog.
          const offer = (await service.targets()).guardMoves?.find(
            (target) => target.entityId === assembly,
          );
          assert.ok(offer, 'Assembly is offered a rule on an action');
          const drafted = await apply(
            {
              kind: 'guardMove',
              entity: assembly,
              action: offer.moves.find((m) => m.label === 'Start')!.label,
              requires: {
                kind: 'linkedIn',
                link: offer.linkedLifecycles[0]!.link,
                states: ['Done'],
              },
            },
            'visualBuilder',
          );

          const otherCompany = randomUUID();
          const company = await world.invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
              [`${NS}:field.legal_entity_code`]: 'GM-B',
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
          type Stored = { recordId: string; revision: number };
          const createFabrication = async (
            legalEntityId: string,
            number: string,
          ): Promise<Stored> => {
            const result = await world.invoke('custom_fabrication_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: { [fabricationNumber]: number },
            });
            assert.ok(result.readBack, JSON.stringify(result));
            return result.readBack;
          };
          const createAssembly = async (
            legalEntityId: string,
            number: string,
            linked: string | null,
          ): Promise<Stored> => {
            const result = await world.invoke('custom_assembly_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: { [assemblyNumber]: number },
              relations: linked ? { [link]: linked } : {},
            });
            assert.ok(result.readBack, JSON.stringify(result));
            return result.readBack;
          };
          const move = (type: string, action: string, record: Stored) =>
            outcomeOf(() =>
              world.invoke(`custom_${type}_action_${action}`, {
                recordId: record.recordId,
                expectedRevision: record.revision,
              }),
            );
          const next = (record: Stored): Stored => ({
            ...record,
            revision: record.revision + 1,
          });
          const tableOf = async (recordId: string) => {
            const candidates = await pool.query<{ table_name: string }>(
              `SELECT table_name FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`,
            );
            for (const { table_name } of candidates.rows) {
              const hit = await pool.query(
                `SELECT 1 FROM ONLY north_star_module."${table_name}" WHERE record_id::text = $1`,
                [recordId],
              );
              if (hit.rowCount) return table_name;
            }
            throw new Error(`no table holds ${recordId}`);
          };
          const unnamed = (number: string) =>
            refused(
              `${number} cannot start yet: it needs the linked Fabrication to be Done.`,
            );

          await t.test(
            'C-a1: Start waits for the linked Fabrication, names it to a reader, and passes once it is Done',
            async () => {
              const f1 = await createFabrication(COMPANY, 'F-1');
              const a1 = await createAssembly(COMPANY, 'A-1', f1.recordId);
              assert.deepEqual(
                await move('assembly', 'start', a1),
                refused(
                  'A-1 cannot start yet: Fabrication F-1 is Open, not Done.',
                ),
                'C-a1 guard skipped: A-1 started while F-1 was Open',
              );
              assert.equal(
                (await move('fabrication', 'begin', f1)).code,
                'accepted:succeeded',
              );
              assert.deepEqual(
                await move('assembly', 'start', a1),
                refused(
                  'A-1 cannot start yet: Fabrication F-1 is In progress, not Done.',
                ),
                'C-a1 guard skipped: A-1 started while F-1 was In progress',
              );
              // Every move into Started waits (X3 A3): Resume as well.
              const a2 = await createAssembly(COMPANY, 'A-2', f1.recordId);
              assert.equal(
                (await move('assembly', 'hold', a2)).code,
                'accepted:succeeded',
              );
              assert.deepEqual(
                await move('assembly', 'resume', next(a2)),
                refused(
                  'A-2 cannot resume yet: Fabrication F-1 is In progress, not Done.',
                ),
                'C-a1 guard skipped: Resume entered Started unguarded',
              );
              assert.equal(
                (await move('fabrication', 'finish', next(f1))).code,
                'accepted:succeeded',
              );
              assert.equal(
                (await move('assembly', 'start', a1)).code,
                'accepted:succeeded',
              );
              // The preview the owner approved says the same (note §2.4, A9).
              assert.match(
                drafted.renderedDiff,
                /Start and Resume on Assembly will be refused unless the linked Fabrication is Done\. If no Fabrication is linked, start is refused\./u,
              );
            },
          );

          await t.test(
            'A9: an empty link refuses with the sentence that names no record',
            async () => {
              const empty = await createAssembly(COMPANY, 'A-3', null);
              assert.deepEqual(
                await move('assembly', 'start', empty),
                unnamed('A-3'),
                'A9 empty link: A-3 started with no Fabrication linked',
              );
            },
          );

          await t.test(
            'review FIX 1: pressing Start on the record page shows the sentence, escaped, with the code as reference',
            async () => {
              const f5 = await createFabrication(COMPANY, '<b>F-5</b>');
              const a5 = await createAssembly(COMPANY, 'A-5', f5.recordId);
              const pageUrl =
                '/?' +
                new URLSearchParams({
                  surface: `${NS}:surface.custom_assembly_detail`,
                  record: a5.recordId,
                  [`${NS}:parameter.custom_assembly_get_legal_entity_scope`]:
                    COMPANY,
                });
              const gateways = {
                queryGateway: app.runtime.queryGateway,
                operationGateway: app.runtime.operationGateway,
                operationMediation: app.runtime.operationMediation,
              };
              const manager = {
                headers: { cookie: 'northstar-demo-actor=manager' },
              };
              const page = await app.runtime.entry.run(manager, (view) =>
                renderSurfaceRuntimeWithData(view, pageUrl, gateways),
              );
              assert.equal(page.statusCode, 200);
              // The record page's own Start control, as a person presses it.
              const start = Array.from(
                page.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu),
                (m) => m[1]!,
              ).find((form) => />\s*Start\s*<\/button>/u.test(form));
              assert.ok(start, 'the record page offers Start');
              const fields: Record<string, string> = Object.fromEntries(
                Array.from(
                  start.matchAll(
                    /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                  ),
                  (m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')],
                ),
              );
              const button =
                /<button[^>]*\bname="([^"]+)"[^>]*\bvalue="([^"]*)"[^>]*>\s*Start\s*<\/button>/u.exec(
                  start,
                );
              if (button) fields[button[1]!] = button[2]!;
              const press = (input: Record<string, string>) =>
                app.runtime.entry.run(manager, (view) =>
                  submitSurfaceRuntimeIntent(view, pageUrl, input, gateways),
                );
              let refusedPage = await press(fields);
              // A move a person confirms: confirm, as the page asks.
              if (refusedPage.statusCode === 200)
                refusedPage = await press(
                  Object.fromEntries(
                    Array.from(
                      refusedPage.html.matchAll(
                        /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                      ),
                      (m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')],
                    ),
                  ),
                );
              assert.equal(refusedPage.statusCode, 422, refusedPage.html);
              assert.ok(
                refusedPage.html.includes(
                  '<p data-move-refusal-sentence>A-5 cannot start yet: Fabrication &lt;b&gt;F-5&lt;/b&gt; is Open, not Done.</p>',
                ),
                refusedPage.html,
              );
              assert.ok(!refusedPage.html.includes('<b>F-5</b>'));
              assert.match(
                refusedPage.html,
                /Reference: <code>MODULE_TRANSITION_GUARD_REFUSED<\/code>/u,
              );
              assert.ok(
                !refusedPage.html.includes(
                  'cannot yet present in plain language',
                ),
              );
            },
          );

          await t.test(
            'C-a2: a crossed, archived or dangling link never passes and is never named',
            async () => {
              const foreign = await createFabrication(otherCompany, 'F-B');
              const archived = await createFabrication(COMPANY, 'F-ARCH');
              const home = await createFabrication(COMPANY, 'F-HOME');
              const crossed = await createAssembly(
                COMPANY,
                'A-X',
                home.recordId,
              );
              const gone = await createAssembly(COMPANY, 'A-Y', home.recordId);
              const dangling = await createAssembly(
                COMPANY,
                'A-Z',
                home.recordId,
              );
              const assemblyTable = await tableOf(crossed.recordId);
              const fabricationTable = await tableOf(home.recordId);
              const links = await pool.query<{ link_column: string }>(
                `SELECT a.attname AS link_column
                   FROM pg_constraint c
                   JOIN LATERAL unnest(c.conkey) AS k(attnum) ON true
                   JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
                  WHERE c.contype = 'f'
                    AND c.conrelid = ('north_star_module."' || $1 || '"')::regclass
                    AND c.confrelid = ('north_star_module."' || $2 || '"')::regclass
                    AND a.attname NOT IN ('tenant_id', 'environment_id', 'legal_entity_id')`,
                [assemblyTable, fabricationTable],
              );
              assert.equal(links.rowCount, 1, JSON.stringify(links.rows));
              const { link_column } = links.rows[0]!;
              const client = await pool.connect();
              try {
                await client.query('SET session_replication_role = replica');
                const relink = (recordId: string, to: string) =>
                  client.query(
                    `UPDATE north_star_module."${assemblyTable}" SET "${link_column}" = $2 WHERE record_id = $1`,
                    [recordId, to],
                  );
                await relink(crossed.recordId, foreign.recordId);
                await relink(gone.recordId, archived.recordId);
                await relink(dangling.recordId, randomUUID());
                await client.query(
                  `UPDATE north_star_module."${fabricationTable}" SET archived_at = clock_timestamp() WHERE record_id = $1`,
                  [archived.recordId],
                );
              } finally {
                await client.query('SET session_replication_role = origin');
                client.release();
              }
              const crossedOutcome = await move('assembly', 'start', crossed);
              assert.ok(
                !crossedOutcome.message.includes('F-B'),
                `C-a2 crossed company named: ${crossedOutcome.message}`,
              );
              assert.deepEqual(
                crossedOutcome,
                unnamed('A-X'),
                'C-a2 crossed company passed',
              );
              assert.deepEqual(
                await move('assembly', 'start', gone),
                unnamed('A-Y'),
                'an archived Fabrication was named or read',
              );
              assert.deepEqual(
                await move('assembly', 'start', dangling),
                unnamed('A-Z'),
              );
            },
          );

          await t.test(
            'the record page shows the sentence when Start is pressed too early (review FIX 1)',
            async () => {
              const f = await createFabrication(COMPANY, 'F-WEB');
              const a = await createAssembly(COMPANY, 'A-WEB', f.recordId);
              const cookie = 'northstar-demo-actor=manager';
              const url = new URL('/', app.baseUrl);
              url.searchParams.set(
                'surface',
                `${NS}:surface.custom_assembly_detail`,
              );
              url.searchParams.set('record', a.recordId);
              url.searchParams.set(
                `${NS}:parameter.custom_assembly_get_legal_entity_scope`,
                COMPANY,
              );
              const page = new URL(
                (await fetch(url, { headers: { cookie } })).url,
              );
              const formOf = (html: string, label: string) =>
                [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gu)]
                  .map(([form]) => form)
                  .find((form) =>
                    new RegExp(`<button\\b[^>]*>\\s*${label}\\s*<`, 'u').test(
                      form,
                    ),
                  );
              const fieldsOf = (form: string) => {
                const values: Record<string, string> = {};
                for (const [input] of form.matchAll(/<input\b[^>]*>/gu)) {
                  const name = /name="([^"]*)"/u.exec(input)?.[1];
                  const value = /value="([^"]*)"/u.exec(input)?.[1] ?? '';
                  if (name && /type="hidden"/u.test(input))
                    values[name] = value.replaceAll('&amp;', '&');
                }
                const button = /<button\b[^>]*>\s*Start\s*</u.exec(form)?.[0];
                const name = button && /name="([^"]*)"/u.exec(button)?.[1];
                const value = button && /value="([^"]*)"/u.exec(button)?.[1];
                if (name) values[name] = value ?? '';
                return values;
              };
              let html = await (
                await fetch(page, { headers: { cookie } })
              ).text();
              const expected =
                'A-WEB cannot start yet: Fabrication F-WEB is Open, not Done.';
              for (
                let step = 0;
                step < 3 && !html.includes(expected);
                step += 1
              ) {
                const form =
                  formOf(html, 'Confirm Start') ?? formOf(html, 'Start');
                assert.ok(
                  form,
                  `no Start form on the page: ${html.slice(-3000)}`,
                );
                const response = await fetch(page, {
                  method: 'POST',
                  headers: { origin: page.origin, cookie },
                  body: new URLSearchParams(fieldsOf(form)),
                });
                html = await response.text();
              }
              assert.ok(
                html.includes(expected),
                `the page did not show the guard's sentence: ${html.slice(-3000)}`,
              );
              assert.match(html, /data-move-refusal/u);
              assert.match(
                html,
                /Reference: <code>MODULE_TRANSITION_GUARD_REFUSED<\/code>/u,
              );
            },
          );

          await t.test(
            'C-a3: a person who cannot read Fabrications is refused without its title',
            async () => {
              const hidden = await createFabrication(COMPANY, 'F-SECRET');
              const blocked = await createAssembly(
                COMPANY,
                'A-4',
                hidden.recordId,
              );
              const [tenantId, environmentId, principalId] =
                await app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  async (view) => [
                    view.tenantId,
                    view.environmentId,
                    view.principalId,
                  ],
                );
              const revoked = await pool.query(
                `UPDATE platform.current_policy_permission_grants AS g
                    SET revoked_at = transaction_timestamp()
                   FROM platform.current_policy_memberships AS m
                  WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
                    AND m.revoked_at IS NULL
                    AND (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
                    AND g.permission_id = $4 AND g.revoked_at IS NULL`,
                [tenantId, environmentId, principalId, READ],
              );
              assert.ok(
                revoked.rowCount,
                'the manager could read Fabrications',
              );
              const outcome = await move('assembly', 'start', blocked);
              assert.ok(
                !outcome.message.includes('F-SECRET'),
                `C-a3 title named to a person who cannot read it: ${outcome.message}`,
              );
              assert.deepEqual(
                outcome,
                unnamed('A-4'),
                'C-a3 unreadable link passed',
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
