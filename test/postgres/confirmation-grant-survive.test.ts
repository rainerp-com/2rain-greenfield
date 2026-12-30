// postgres-suite: postgres-342 (estimate 130 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import type { Pool } from 'pg';

import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { startErpProcess, type ErpProcess } from '../helpers/erp-process.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

// TASKS-SURVIVE-2 (S2a accept, S2b issue): a confirmation page survives a
// second server and a restart. The order-entry fixture's in-process server
// is A (accept only: still issues process tokens, as after the first
// deploy); `issuer` is a separate Node process with issuing on (the second
// deploy); `other` is a separate accept-only process. A restart is SIGKILL
// and a fresh process. Every case asserts what the person sees and the row.

const ns = 'northstar.app';
type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];
const MANAGER = 'northstar-demo-actor=manager';

async function post(
  base: string,
  path: string,
  form: Record<string, string>,
  cookie?: string,
) {
  const response = await fetch(new URL(path, base), {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      ...(cookie ? { cookie } : {}),
    },
    body: new URLSearchParams(form).toString(),
    redirect: 'manual',
  });
  return { status: response.status, html: await response.text() };
}
const decode = (value: string) =>
  value
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&amp;/gu, '&');
function form(html: string, button: string) {
  for (const match of html.matchAll(
    /<form[^>]*method="post"[^>]*action="([^"]*)"[^>]*>([\s\S]*?)<\/form>/gu,
  )) {
    if (!new RegExp(`<button[^>]*>${button}</button>`, 'u').test(match[2]!))
      continue;
    const fields: Record<string, string> = {};
    for (const input of match[2]!.matchAll(
      /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
    ))
      fields[decode(input[1]!)] = decode(input[2]!);
    return { action: decode(match[1]!), fields };
  }
  assert.fail(`no form with a "${button}" button: ${html.slice(-1500)}`);
}
/** Every confirmation grant a page carries. */
const grantsOn = (html: string) =>
  [...html.matchAll(/name="confirmationGrant" value="([^"]*)"/gu)].map((m) =>
    decode(m[1]!),
  );
function said(html: string): string {
  const alerts = [
    ...html.matchAll(
      /<(?:p|div|section)[^>]*role="(?:alert|status)"[^>]*>([\s\S]*?)<\/(?:p|div|section)>/gu,
    ),
  ]
    .map((m) =>
      m[1]!
        .replace(/<[^>]+>/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join(' | ');
  return (
    alerts ||
    html
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gu, ' ')
      .replace(/<[^>]+>/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim()
      .slice(0, 300)
  );
}
function databaseUrl(pool: Pool): string {
  const o = pool.options as {
    user: string;
    host: string;
    port: number;
    database: string;
  };
  return `postgresql://${o.user}@${o.host}:${String(o.port)}/${o.database}`;
}

async function partyRows(fixture: Fixture) {
  const target = await governedStorageTarget();
  const entity = target.entities.find(
    (value) => value.entityId === `${ns}:entity.party`,
  )!;
  void fulfillmentColumn;
  return (
    await fixture.pool.query<{
      record_id: string;
      revision: string;
      archived: string | null;
    }>(
      `SELECT record_id::text, revision::text, archived_at::text AS archived
         FROM ${fulfillmentTable(entity)} WHERE tenant_id = $1 AND environment_id = $2`,
      [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
      ],
    )
  ).rows;
}

test(
  'TASKS-SURVIVE-2: a confirmation page issued by one server is confirmed on another and after a restart, once; another person, record, revision or release is refused',
  { timeout: 1_500_000 },
  async (t) => {
    await withOrderEntryFixture(async (fixture) => {
      const url = databaseUrl(fixture.pool);
      const A = fixture.app.baseUrl;
      const processes: ErpProcess[] = [];
      const start = async (setting: 'accept' | 'issue') => {
        const started = await startErpProcess(url, 'order-entry', setting);
        processes.push(started);
        return started;
      };
      try {
        let issuer = await start('issue');
        const other = await start('accept');
        const party = async (name: string) =>
          (
            await fixture.create(
              'party',
              { number: name.toUpperCase().replace(/\W/gu, '-'), name },
              {},
              false,
            )
          ).recordId;
        const partyPath = (recordId: string) =>
          `/?surface=${encodeURIComponent(`${ns}:surface.party_detail`)}&record=${recordId}`;
        const row = async (recordId: string) =>
          (await partyRows(fixture)).find((r) => r.record_id === recordId)!;
        const reviewArchive = async (
          base: string,
          recordId: string,
          cookie?: string,
        ) => {
          const page = await (
            await fetch(new URL(partyPath(recordId), base), {
              headers: cookie ? { cookie } : {},
            })
          ).text();
          const archive = form(page, 'Archive');
          const review = await post(
            base,
            archive.action,
            archive.fields,
            cookie,
          );
          assert.match(review.html, /<h1>Confirm Archive<\/h1>/u);
          return {
            confirm: form(review.html, 'Confirm Archive'),
            html: review.html,
          };
        };
        const storedGrant = (token: string) =>
          createHash('sha256').update(token, 'utf8').digest();

        await t.test(
          'a page drawn with issuing on carries only stored grants and is confirmed on another server, once',
          async () => {
            const across = await party('Across servers');
            const { confirm, html } = await reviewArchive(
              issuer.baseUrl,
              across,
            );
            const grants = grantsOn(html);
            assert.ok(grants.length > 0);
            for (const grant of grants)
              assert.match(
                grant,
                /^g2\.[A-Za-z0-9_-]{43}$/u,
                'a rendered grant is not a stored grant',
              );
            const onOther = await post(
              other.baseUrl,
              confirm.action,
              confirm.fields,
            );
            assert.match(
              onOther.html,
              /Archive complete/u,
              'a stored page was not confirmed on another server: ' +
                said(onOther.html),
            );
            assert.equal((await row(across)).revision, '2');
            t.diagnostic(
              `reviewed on the issuer, confirmed on another server: "${said(onOther.html)}"`,
            );
          },
        );

        await t.test(
          'a page survives a restart of the server that drew it',
          async () => {
            const restart = await party('Across a restart');
            const { confirm } = await reviewArchive(issuer.baseUrl, restart);
            await issuer.kill();
            issuer = await start('issue');
            const after = await post(
              issuer.baseUrl,
              confirm.action,
              confirm.fields,
            );
            assert.match(
              after.html,
              /Archive complete/u,
              'a stored page did not survive a restart: ' + said(after.html),
            );
            assert.equal((await row(restart)).revision, '2');
          },
        );

        await t.test(
          'a second press after a lost reply is answered from the receipt on any server and writes nothing twice',
          async () => {
            const lost = await party('Answer lost');
            const { confirm } = await reviewArchive(issuer.baseUrl, lost);
            const first = await post(
              other.baseUrl,
              confirm.action,
              confirm.fields,
            );
            assert.match(
              first.html,
              /Archive complete/u,
              'a stored page was not confirmed on another server: ' +
                said(first.html),
            );
            // The answer was lost; the person presses again, on whichever
            // server the request reaches, including after a restart.
            for (const base of [A, other.baseUrl]) {
              const again = await post(base, confirm.action, confirm.fields);
              assert.match(
                again.html,
                /Archive complete/u,
                'a second press was not answered from the receipt: ' +
                  said(again.html),
              );
            }
            await issuer.kill();
            issuer = await start('issue');
            const afterRestart = await post(
              issuer.baseUrl,
              confirm.action,
              confirm.fields,
            );
            assert.match(
              afterRestart.html,
              /Archive complete/u,
              'a second press was not answered from the receipt: ' +
                said(afterRestart.html),
            );
            const stored = await row(lost);
            assert.equal(stored.revision, '2', 'the archive was written twice');
            assert.ok(stored.archived);
            const receipts = await fixture.pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM platform.semantic_operation_receipts
                WHERE idempotency_key = $1::uuid`,
              [confirm.fields.idempotencyKey],
            );
            assert.equal(receipts.rows[0]!.n, 1);
          },
        );

        await t.test(
          'another person, another record, another revision or a moved release is refused; nothing is written',
          async () => {
            const target = await party('Foreign confirm');
            const decoy = await party('Foreign decoy');
            const { confirm } = await reviewArchive(issuer.baseUrl, target);
            const foreign = await post(
              other.baseUrl,
              confirm.action,
              confirm.fields,
              MANAGER,
            );
            assert.doesNotMatch(foreign.html, /Archive complete/u);
            t.diagnostic(
              `another person: HTTP ${String(foreign.status)} "${said(foreign.html)}"`,
            );
            const otherRecord = await post(other.baseUrl, confirm.action, {
              ...confirm.fields,
              recordId: decoy,
            });
            assert.doesNotMatch(otherRecord.html, /Archive complete/u);
            const otherRevision = await post(other.baseUrl, confirm.action, {
              ...confirm.fields,
              expectedRevision: '2',
            });
            assert.doesNotMatch(otherRevision.html, /Archive complete/u);
            // The release the page was drawn under is not the serving one.
            const token = confirm.fields.confirmationGrant!;
            await fixture.pool.query(
              'UPDATE platform.confirmation_grants SET fence = fence - 1 WHERE token_digest = $1',
              [storedGrant(token)],
            );
            const moved = await post(
              other.baseUrl,
              confirm.action,
              confirm.fields,
            );
            assert.doesNotMatch(moved.html, /Archive complete/u);
            assert.equal((await row(target)).revision, '1');
            assert.equal((await row(decoy)).revision, '1');
            await fixture.pool.query(
              'UPDATE platform.confirmation_grants SET fence = fence + 1 WHERE token_digest = $1',
              [storedGrant(token)],
            );
            // The person who reviewed it still confirms it.
            const own = await post(
              other.baseUrl,
              confirm.action,
              confirm.fields,
            );
            assert.match(
              own.html,
              /Archive complete/u,
              'the reviewer could not confirm their own page: ' +
                said(own.html),
            );
            assert.equal((await row(target)).revision, '2');
          },
        );

        await t.test(
          'an expired page is refused, writes nothing, and the record still offers the review',
          async () => {
            const late = await party('Expired review');
            const { confirm } = await reviewArchive(issuer.baseUrl, late);
            await fixture.pool.query(
              "UPDATE platform.confirmation_grants SET expires_at = clock_timestamp() - interval '1 second' WHERE token_digest = $1",
              [storedGrant(confirm.fields.confirmationGrant!)],
            );
            const expired = await post(
              other.baseUrl,
              confirm.action,
              confirm.fields,
            );
            assert.doesNotMatch(expired.html, /Archive complete/u);
            t.diagnostic(
              `expired: HTTP ${String(expired.status)} "${said(expired.html)}"`,
            );
            assert.equal((await row(late)).revision, '1');
            const again = await reviewArchive(issuer.baseUrl, late);
            const done = await post(
              other.baseUrl,
              again.confirm.action,
              again.confirm.fields,
            );
            assert.match(
              done.html,
              /Archive complete/u,
              'a fresh review was not confirmed on another server: ' +
                said(done.html),
            );
          },
        );

        await t.test(
          'mixed servers: a stored grant is accepted by an accept-only server; an accept-only server still confirms its own page',
          async () => {
            const own = await party('Accept-only page');
            const { confirm, html } = await reviewArchive(A, own);
            for (const grant of grantsOn(html))
              assert.doesNotMatch(
                grant,
                /^g2\./u,
                'an accept-only server issued a stored grant',
              );
            const onA = await post(A, confirm.action, confirm.fields);
            assert.match(onA.html, /Archive complete/u);
            const stored = await party('Issued, confirmed on accept-only');
            const issued = await reviewArchive(issuer.baseUrl, stored);
            const onAcceptOnly = await post(
              A,
              issued.confirm.action,
              issued.confirm.fields,
            );
            assert.match(
              onAcceptOnly.html,
              /Archive complete/u,
              'an accept-only server refused a stored page: ' +
                said(onAcceptOnly.html),
            );
            assert.equal((await row(own)).revision, '2');
            assert.equal((await row(stored)).revision, '2');
          },
        );
      } finally {
        await Promise.all(processes.map((p) => p.kill()));
      }
    });
  },
);
