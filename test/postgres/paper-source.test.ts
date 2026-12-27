// postgres-suite: postgres-752 (estimate 60 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: issued papers as rows of a list that Customize
 * makes over a paper a company invented, and "Sent" beside each. It says what
 * the page of the paper says, and to whom only to who may see the customer.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  DOCUMENT_SEND_SUFFIX,
  documentSendNamed,
  type ShownDocumentSend,
} from '../../packages/canonical-model/src/document-send.js';
import {
  openItemLineSetDigest,
  PAPER_STATES,
  PAPERS,
  PAPERS_SOURCE,
  paperFigureId,
} from '../../packages/canonical-model/src/index.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { applied } from '../helpers/line-host-fixture.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  applicationFromFixture,
  line,
  NOTE,
  note,
  NOTE_ACCOUNT,
  NOTE_LINES_PARENT,
  openItemAuthored,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';

const NS = 'northstar.app:';
const ISSUE = 'custom_fee_note_action_issue';
const LIST = `${NS}surface.custom_issued_papers_list`;
const SENT = paperFigureId(NOTE);
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

function design() {
  const fixture = openItemAuthored();
  const base = fixture.authored as Record<string, unknown>;
  const listed = applied(base, [
    readyList(PAPERS_SOURCE)(base) as unknown as CustomizationPatch,
    {
      kind: 'saveListView',
      surface: `${NS}surface.custom_fee_note_list`,
      label: 'With sending',
      columns: [`${NS}list_column.custom_fee_note_list_name`, SENT],
      sort: [],
      filters: [],
    } as unknown as CustomizationPatch,
  ]);
  return applicationFromFixture({
    ...fixture,
    authored: { ...listed, package: base.package } as never,
  });
}

test('issued papers as rows of any list', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'paper-source',
    async ({ connection, pool }) => {
      const app = await startComposedApplication({
        compiledApplication: design() as never,
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'paper-source',
        port: 0,
      });
      const { runtime } = app;
      try {
        const world = worldOver(runtime, String(connection.database));
        const invoke = async (local: string, input: ImmutableJsonValue) => {
          const result = await world.invoke(local, input);
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return result.readBack!;
        };
        const companyB = randomUUID();
        await invoke('legal_entity_create', {
          recordId: companyB,
          relations: {},
          values: {
            [`${NS}field.legal_entity_name`]: 'Second company',
            [`${NS}field.legal_entity_code`]: 'PAPB',
            [`${NS}field.legal_entity_is_default`]: false,
            [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
          },
        });
        const { recordId: account } = await invoke('custom_account_create', {
          recordId: randomUUID(),
          relations: {},
          values: { [`${NS}field.custom_account_name`]: 'Harbour Clinic' },
        });
        const revision = (recordId: string, company: string) =>
          runtime.entry.run(MANAGER, async (view) => {
            const { records } = await runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${NS}query.custom_fee_note_get`,
              arguments: {
                recordId,
                [`${NS}parameter.custom_fee_note_get_legal_entity_scope`]:
                  company,
              },
            });
            return records[0]!.revision;
          });
        const paper = async (
          name: string,
          issue = true,
          company: string = COMPANY,
        ) => {
          const { recordId } = await invoke('custom_fee_note_create', {
            recordId: randomUUID(),
            legalEntityId: company,
            values: { [note('name')]: name, [note('currency')]: 'CAD' },
            relations: { [NOTE_ACCOUNT]: account },
          });
          const row = await invoke('custom_fee_note_lines_create', {
            recordId: randomUUID(),
            legalEntityId: company,
            values: {
              [line('line_number')]: '1',
              [line('item')]: 'Service',
              [line('amount')]: '40',
            },
            relations: { [NOTE_LINES_PARENT]: recordId },
          });
          if (issue)
            await invoke(ISSUE, {
              recordId,
              expectedRevision: await revision(recordId, company),
              arguments: {
                total: '40.00',
                lineSetDigest: openItemLineSetDigest([row]),
              },
            });
          return recordId;
        };
        const press = async (
          recordId: string,
          operation: string,
          args: ImmutableJsonValue,
          company: string = COMPANY,
        ) =>
          invoke(operation, {
            recordId,
            expectedRevision: await revision(recordId, company),
            arguments: args,
          });
        const mark = (
          recordId: string,
          way: string,
          company: string = COMPANY,
        ) =>
          press(
            recordId,
            ISSUE + DOCUMENT_SEND_SUFFIX.sent,
            { sentOn: '2026-06-03', way, sentTo: 'Accounts, Harbour' },
            company,
          );
        const read = (label: string, company: string = COMPANY) =>
          runtime.entry.run(MANAGER, (view) =>
            readSourceView(runtime.queryGateway, view, LIST, label, company),
          );
        const said = (
          { rows }: Awaited<ReturnType<typeof read>>,
          ...columns: string[]
        ) =>
          rows
            .map(({ text }) => columns.map((column) => text[column] ?? ''))
            .sort();

        await paper('Still a draft', false);
        await paper('Never sent');
        const sent = await paper('Sent by hand');
        await mark(sent, 'byHand');
        const again = await paper('Sent, taken back');
        await mark(again, 'email');
        const back = await runtime.entry.run(MANAGER, (view) =>
          runtime.documentSends(view, NOTE, [COMPANY], [again]),
        );
        await press(again, ISSUE + DOCUMENT_SEND_SUFFIX.notSent, {
          ...documentSendNamed(back.get(again)!.sends[0] as ShownDocumentSend),
          reason: 'Wrong address',
        });
        const gone = await paper('Sent, then voided');
        await mark(gone, 'post');
        await press(gone, 'custom_fee_note_action_void', {});
        const there = await paper('Of the other company', true, companyB);
        await mark(there, 'email', companyB);

        await t.test('what is issued and stands, sent or not', async () => {
          const all = await read('All');
          assert.deepEqual(
            said(all, PAPERS.title, PAPERS.state, PAPERS.way, PAPERS.to),
            [
              ['Never sent', 'Not sent yet', '', ''],
              ['Sent by hand', 'Sent', 'By hand', 'Accounts, Harbour'],
              ['Sent, taken back', 'Not sent yet', '', ''],
            ],
          );
          const open = await read('Issued, not sent');
          assert.equal(open.total, 2);
          assert.deepEqual(said(open, PAPERS.title), [
            ['Never sent'],
            ['Sent, taken back'],
          ]);
        });

        await t.test('beside each paper, as its page says it', async () => {
          const { records } = await runtime.entry.run(MANAGER, (view) =>
            runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${NS}query.custom_fee_note_list`,
              arguments: {
                [`${NS}parameter.custom_fee_note_list_legal_entity_scope`]:
                  COMPANY,
                includeArchived: false,
                list: {
                  cursor: null,
                  matchMode: 'substring',
                  pageSize: 25,
                  relationLabels: [],
                  schemaVersion: SHARED_LIST_QUERY_VERSION,
                  search: '',
                  sort: [],
                  engine: [SENT],
                },
              },
            } as never),
          );
          assert.deepEqual(
            records
              .map(({ values }) => [
                values[note('name')],
                values[SENT] ?? null,
                values[PAPERS.note] ?? null,
              ])
              .sort(),
            [
              ['Never sent', PAPER_STATES.notSent, null],
              ['Sent by hand', PAPER_STATES.sent, '2026-06-03, by hand'],
              ['Sent, taken back', PAPER_STATES.notSent, null],
              [
                'Sent, then voided',
                PAPER_STATES.sent,
                '2026-06-03, by post; voided after',
              ],
              ['Still a draft', null, null],
            ],
          );
        });

        await t.test('another company reads its own', async () => {
          assert.deepEqual(said(await read('All', companyB), PAPERS.title), [
            ['Of the other company'],
          ]);
        });

        await t.test('without one list, each in turn', async () => {
          const { asked } = await oneListAway({
            admin: pool,
            gateway: runtime.queryGateway,
            run: (work) =>
              runtime.entry.run(MANAGER, (view) => work(view as never)),
            company: COMPANY,
          });
          assert.deepEqual(asked, ['northstar.papers:source.issued', SENT]);
        });
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
