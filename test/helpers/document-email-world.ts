/**
 * SEND-MAIL-1 on PostgreSQL: one running application over the fee note, the
 * credit note and the quote of document-email-fixture.ts, its pages as a
 * person's browser posts them, and the worker with senders of the tests' own.
 * No sender here is reachable from product code.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { registerDocumentEmailWork } from '../../packages/postgres-provider/src/document-email.js';
import {
  NO_MAIL_SERVICE,
  type MailAnswer,
  type MailSender,
  type OutgoingEmail,
} from '../../packages/runtime/src/mail-sender.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  creditEmail,
  emailTypes,
  noteEmail,
  quoteEmail,
} from './document-email-fixture.js';
import {
  line,
  note,
  NOTE_ACCOUNT,
  NOTE_LINES_PARENT,
  NS,
  openItemApplication,
} from './open-item-fixture.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const field = (local: string) => `${NS}:field.custom_${local}`;

/** A sender of the tests: it answers what it is told, and counts. */
export function testSender(
  answer: (email: OutgoingEmail) => MailAnswer | Promise<MailAnswer> = () => ({
    outcome: 'sent',
    reference: 'test-1',
  }),
  id = NO_MAIL_SERVICE.id,
) {
  const handed: OutgoingEmail[] = [];
  const sender: MailSender = {
    id,
    nothingLeaves: null,
    async send(email) {
      handed.push(email);
      return answer(email);
    },
  };
  return { sender, handed };
}

export async function openEmailWorld(input: {
  readonly connection: {
    user?: unknown;
    host?: unknown;
    port?: unknown;
    database?: unknown;
  };
  readonly pool: Pool;
  readonly slug: string;
  readonly emails?: readonly unknown[];
  /** Another application than the fixture's own. */
  readonly application?: ReturnType<typeof openItemApplication>;
}) {
  const { connection, pool } = input;
  const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
  await pool.query(
    "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
  );
  const options = {
    compiledApplication:
      input.application ??
      openItemApplication({
        customize: [
          ...emailTypes(),
          ...(input.emails ?? [noteEmail(), creditEmail(), quoteEmail()]),
        ],
      }),
    databaseUrl,
    tenantSlug: input.slug,
    port: 0,
    documentDemoScanner: true as const,
  };
  const app = await startComposedApplication(options);
  const { runtime } = app;
  const workerPool = rolePool(databaseUrl, 'north_star_workflow_worker', 2);
  const world = worldOver(runtime, String(connection.database));
  const scope = await runtime.entry.run(MANAGER, (view) =>
    Promise.resolve([view.tenantId, view.environmentId, view.principalId]),
  );
  const invoke = async (local: string, value: ImmutableJsonValue) => {
    const result = await world.invoke(local, value);
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.readBack!;
  };
  const read = (type: string, recordId: string, company: string = COMPANY) =>
    runtime.entry.run(MANAGER, async (view) => {
      const found = await runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${NS}:query.custom_${type}_get`,
        arguments: {
          recordId,
          [`${NS}:parameter.custom_${type}_get_legal_entity_scope`]: company,
        },
      });
      return found.records[0]!;
    });
  const account = async (name: string, email: string | null) =>
    (
      await invoke('custom_account_create', {
        recordId: randomUUID(),
        relations: {},
        values: {
          [field('account_name')]: name,
          [field('account_email')]: email,
        },
      })
    ).recordId;
  const setAccount = async (
    recordId: string,
    values: Readonly<Record<string, string | null>>,
  ) => {
    const revision = await runtime.entry.run(MANAGER, async (view) => {
      const found = await runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${NS}:query.custom_account_get`,
        arguments: { recordId },
      });
      return found.records[0]!.revision;
    });
    await invoke('custom_account_update', {
      recordId,
      expectedRevision: revision,
      patch: values,
    });
  };
  const draftNote = async (
    accountId: string,
    name = 'Visit',
    company: string = COMPANY,
    amount = '40',
    more: Readonly<Record<string, string>> = {},
  ) => {
    const { recordId } = await invoke('custom_fee_note_create', {
      recordId: randomUUID(),
      legalEntityId: company,
      values: { [note('name')]: name, [note('currency')]: 'CAD', ...more },
      relations: { [NOTE_ACCOUNT]: accountId },
    });
    const row = await invoke('custom_fee_note_lines_create', {
      recordId: randomUUID(),
      legalEntityId: company,
      values: {
        [line('line_number')]: '1',
        [line('item')]: 'Service',
        [line('amount')]: amount,
      },
      relations: { [NOTE_LINES_PARENT]: recordId },
    });
    return { recordId, lines: [row] };
  };
  const issuedNote = async (
    accountId: string,
    name?: string,
    company: string = COMPANY,
    amount = '40',
    more: Readonly<Record<string, string>> = {},
  ) => {
    const { recordId, lines } = await draftNote(
      accountId,
      name,
      company,
      amount,
      more,
    );
    await invoke('custom_fee_note_action_issue', {
      recordId,
      expectedRevision: (await read('fee_note', recordId, company)).revision,
      arguments: {
        total: `${amount}.00`,
        lineSetDigest: openItemLineSetDigest(lines),
      },
    });
    return recordId;
  };
  const move = async (type: string, recordId: string, action: string) =>
    invoke(`custom_${type}_action_${action}`, {
      recordId,
      expectedRevision: (await read(type, recordId)).revision,
      arguments: {},
    });

  const path = (type: string, recordId: string, company: string = COMPANY) =>
    `/?${new URLSearchParams({
      surface: `${NS}:surface.custom_${type}_detail`,
      record: recordId,
      [`${NS}:parameter.custom_${type}_get_legal_entity_scope`]: company,
    }).toString()}`;
  const page = async (
    at: string,
    form?: Readonly<Record<string, string>>,
    cookie = MANAGER.headers.cookie,
  ) => {
    const response = await fetch(app.baseUrl + at, {
      headers: {
        cookie,
        origin: app.baseUrl,
        'sec-fetch-site': 'same-origin',
      },
      redirect: 'manual',
      ...(form ? { method: 'POST', body: new URLSearchParams(form) } : {}),
    });
    return { status: response.status, html: await response.text() };
  };
  const plain = (value: string) =>
    value
      .replaceAll('&quot;', '"')
      .replaceAll('&#39;', "'")
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&amp;', '&');
  /** The fields of the first form with this action, as a browser posts them. */
  const formOf = (html: string, action: string): Record<string, string> => {
    const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
      .map(([whole]) => whole)
      .find((whole) => whole.includes(`name="emailAction" value="${action}"`));
    assert.ok(form, `no form offers ${action}: ${html.slice(0, 3000)}`);
    return Object.fromEntries([
      ...[...form.matchAll(/<input\b[^>]*>/gu)].flatMap(([input]) => {
        const name = /\bname="([^"]*)"/u.exec(input)?.[1];
        return name
          ? [[name, plain(/\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '')]]
          : [];
      }),
      ...[
        ...form.matchAll(
          /<textarea name="([^"]*)"[^>]*>\n?([\s\S]*?)<\/textarea>/gu,
        ),
      ].map(([, name, value]) => [name!, plain(value!)]),
    ]) as Record<string, string>;
  };
  /** Press "Send by email": the page with the address, words and PDF. */
  const prepare = async (at: string) =>
    page(at, formOf((await page(at)).html, 'prepare'));
  /** Up to the page that shows it as it will go. */
  const review = async (
    at: string,
    change: Readonly<Record<string, string>> = {},
  ) => {
    const form = await prepare(at);
    assert.equal(form.status, 200, form.html);
    return page(at, { ...formOf(form.html, 'review'), ...change });
  };
  /** The whole way, with the yes. */
  const send = async (
    at: string,
    change: Readonly<Record<string, string>> = {},
  ) => {
    const read_ = await review(at, change);
    assert.equal(read_.status, 200, read_.html);
    return page(at, formOf(read_.html, 'confirm'));
  };

  /** What stands in the outbox for a document. */
  const outbox = async (recordId: string) =>
    (
      await pool.query<{
        id: string;
        no: number;
        to: string;
        field: string | null;
        subject: string;
        words: string;
        digest: string;
        company: string;
        mine: boolean;
        events: string[];
      }>(
        `SELECT m.message_id::text AS id, m.email_no AS no, m.to_address AS "to", m.to_field_id AS field, m.subject, m.words,
                m.digest, m.company_id::text AS company, m.approved_by = $2 AS mine,
                ARRAY(SELECT v.state || coalesce(':' || v.reason,'') FROM platform.document_email_events v
                       WHERE v.message_id = m.message_id ORDER BY v.event_no) AS events
           FROM platform.document_emails m WHERE m.record_id = $1 ORDER BY m.email_no`,
        [recordId, scope[2]],
      )
    ).rows;
  const sends = async (recordId: string) =>
    (
      await pool.query<{ n: number; way: string; to: string }>(
        `SELECT send_no AS n, way, sent_to AS "to" FROM platform.open_item_sends WHERE record_id=$1 ORDER BY 1`,
        [recordId],
      )
    ).rows;
  const logs: string[] = [];
  /** One pass of the product's worker with this sender. */
  const work = (sender: MailSender = NO_MAIL_SERVICE, seconds?: number) =>
    registerDocumentEmailWork(
      sender,
      (text) => logs.push(text),
      seconds,
    )(workerPool).poll();

  return {
    app,
    runtime,
    pool,
    workerPool,
    world,
    scope,
    invoke,
    read,
    account,
    setAccount,
    draftNote,
    issuedNote,
    move,
    path,
    page,
    formOf,
    prepare,
    review,
    send,
    outbox,
    sends,
    logs,
    work,
    customize: () => openCustomizeService(options),
    async close() {
      await workerPool.end();
      await app.close();
    },
  };
}
export type EmailWorld = Awaited<ReturnType<typeof openEmailWorld>>;
