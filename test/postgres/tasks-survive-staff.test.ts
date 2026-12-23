// postgres-suite: postgres-sales-tasks
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request } from 'node:https';
import test from 'node:test';
import { STAFF_ERP_PROCESS_APPLICATION } from '../helpers/staff-erp-process.js';

import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { sessionFor } from '../helpers/staff-preview-client.js';
import { startStaffWorkerProcess } from '../helpers/staff-worker-process.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';

// TASKS-SURVIVE-3 (B2, B3, M1-M6). The Task journal on the staff server, for
// a person signed in with a real passkey (Chromium's virtual authenticator,
// the identity service and the staff session the ERP verifies). The staff
// ERP runs in two processes of its own (A = 0, B = 1) behind the fixture's
// HTTPS front; a restart is SIGKILL. The Task is the released "Merge into
// another item" (an alias create, then an archive bound to the reviewed
// revision): two writes behind one Confirm, through the generic record doors.

const ns = 'northstar.app';
const action = `${ns}:action.item_merge`;
const survivorInput = `${ns}:input.item_survivor`;
const label = 'Merge into another item';
/** A finished merge: the item it retired is gone, so the Task says complete. */
const finishedPage = /: done|Task complete/u;

interface Answer {
  status: number;
  html: string;
  cookies: string[];
  instance: string;
}

/** One HTTPS request to the staff ERP front, with exactly these cookies. */
function call(
  f: BrowserStaffFixture,
  cookie: string,
  path: string,
  form?: URLSearchParams,
): Promise<Answer> {
  const url = new URL(f.realm.erpOrigin);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: '127.0.0.1',
        port: url.port,
        servername: url.hostname,
        ca: f.ca,
        path,
        method: form ? 'POST' : 'GET',
        headers: {
          host: url.host,
          origin: f.realm.erpOrigin,
          'sec-fetch-site': 'same-origin',
          cookie,
          'content-type': 'application/x-www-form-urlencoded',
        },
      },
      (res) => {
        let html = '';
        res.setEncoding('utf8');
        res.on('data', (part: string) => {
          html += part;
        });
        res.on('error', reject);
        res.on('end', () =>
          resolve({
            status: res.statusCode!,
            html,
            cookies: [res.headers['set-cookie'] ?? []].flat(),
            instance: String(res.headers['x-test-instance']),
          }),
        );
      },
    );
    req.on('error', reject);
    req.end(form?.toString());
  });
}

const decoded = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

/** The fields of the one rendered form holding a button that says `button`. */
function formFor(html: string, button: RegExp) {
  const forms = [
    ...html.matchAll(/<form\b[^>]*action="([^"]*)"[^>]*>(.*?)<\/form>/gsu),
  ].filter((match) =>
    [...match[2]!.matchAll(/<button\b[^>]*>(.*?)<\/button>/gsu)].some((b) =>
      button.test(decoded(b[1]!.replace(/<[^>]+>/gu, '').trim())),
    ),
  );
  assert.equal(forms.length, 1, `expected one form with a ${button} button`);
  const fields = new URLSearchParams();
  for (const input of forms[0]![2]!.matchAll(/<input\b[^>]*>/gu)) {
    const name = /\bname="([^"]+)"/u.exec(input[0])?.[1];
    if (name === undefined) continue;
    fields.set(
      decoded(name),
      decoded(/\bvalue="([^"]*)"/u.exec(input[0])?.[1] ?? ''),
    );
  }
  const pressed = [
    ...forms[0]![2]!.matchAll(
      /<button\b[^>]*name="([^"]+)"[^>]*value="([^"]*)"[^>]*>(.*?)<\/button>/gsu,
    ),
  ].find((b) => button.test(decoded(b[3]!.replace(/<[^>]+>/gu, '').trim())));
  if (pressed) fields.set(decoded(pressed[1]!), decoded(pressed[2]!));
  return { action: decoded(forms[0]![1]!), fields };
}

/** What the page says: its alert and status sentences, as text. */
function said(html: string): string {
  return [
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
}

/** The Task cookie a staff response set: `__Host-`, Secure, as a Cookie pair. */
function taskCookie(answer: Answer): string {
  const set = answer.cookies.find((cookie) =>
    cookie.startsWith('__Host-northstar-task-'),
  );
  assert.ok(set, 'the review set no Task cookie');
  assert.match(set, /; HttpOnly; SameSite=Strict; Secure$/u);
  return set.split(';')[0]!;
}

test(
  'TASKS-SURVIVE-3: a Task confirmed by a person signed in with a passkey survives SIGKILL of the staff ERP process and is finished on another process, once; another person cannot finish it; sign-out and idle timeout; reviewed values; Dismiss; the staff worker sweeps',
  { timeout: 1_500_000 },
  (t) =>
    withStaffBrowser(
      async (f) => {
        const { pool, realm, review } = f;
        assert.ok(review && f.erp);
        const { tenantId, environmentId } = realm;
        const browser = await launchStaffBrowser(f);
        review.onClose(() => browser.close());

        // ---- the owner signs in with a passkey, through Chromium ----
        const owner = await ownerPageFor(browser, f);
        const ownerSession = (
          await owner.context.cookies(realm.erpOrigin)
        ).find((entry) => entry.name === '__Host-erp-session');
        assert.ok(ownerSession?.secure && ownerSession.httpOnly);
        let ownerHandle = ownerSession.value;
        const ownerId = (
          await pool.query<{ principal_id: string }>(
            "SELECT principal_id FROM platform.staff_accounts WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Pilot owner'",
            [tenantId, environmentId],
          )
        ).rows[0]!.principal_id;
        // ---- a second person, invited by the owner, also signs in with a passkey ----
        await owner.page.goto(realm.identityOrigin + '/staff');
        await owner.page
          .getByLabel('Staff name', { exact: true })
          .fill('Second clerk');
        await owner.page
          .getByLabel('Verified recovery contact')
          .fill('attended handoff');
        await owner.page
          .getByRole('button', { name: 'Invite staff member' })
          .click();
        const link = await owner.page
          .getByLabel('Enrollment link')
          .inputValue();
        const memberContext = await browser.newContext();
        const memberPage = await memberContext.newPage();
        memberPage.setDefaultTimeout(15000);
        await passkeyDevice(memberContext, memberPage);
        await enroll(memberPage, f, link.split('#invite=')[1]!);
        await signIn(memberPage, f);
        const memberHandle = (
          await memberContext.cookies(realm.erpOrigin)
        ).find((entry) => entry.name === '__Host-erp-session')!.value;
        const memberId = (
          await pool.query<{ principal_id: string }>(
            "SELECT principal_id FROM platform.staff_accounts WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Second clerk'",
            [tenantId, environmentId],
          )
        ).rows[0]!.principal_id;
        // Disclosed fixture state: the clerk holds the owner's role, so
        // opens items and may edit them (and so may Dismiss).
        await pool.query(
          `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
           SELECT tenant_id,environment_id,role_id,gen_random_uuid(),$3 FROM platform.current_policy_roles
            WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL`,
          [tenantId, environmentId, memberId],
        );
        await owner.context.close();
        await memberContext.close();
        const session = (handle: string) => `__Host-erp-session=${handle}`;

        // ---- items, through the owner's signed-in gateway ----
        // Setup writes run in a session of their own: the cases below end the
        // owner's Task sessions on purpose (idle, sign-out).
        const setupHandle = await sessionFor(f, ownerId);
        const { invoke } = await staffStockCommands(f, setupHandle);
        const target = await governedStorageTarget();
        const itemEntity = target.entities.find(
          (value) => value.entityId === `${ns}:entity.item`,
        )!;
        const aliasEntity = target.entities.find(
          (value) => value.entityId === `${ns}:entity.item_alias`,
        )!;
        const aliasItem = target.relations.find(
          (value) => value.relationId === `${ns}:relation.item_alias_item`,
        )!.relationColumn.physicalName;
        let sku = 0;
        const item = async () => {
          const recordId = randomUUID();
          sku += 1;
          await invoke('item_create', {
            recordId,
            values: {
              [`${ns}:field.item_sku`]: `TS3-${String(sku)}`,
              [`${ns}:field.item_name`]: `Kit ${String(sku)}`,
              [`${ns}:field.item_base_unit`]: 'EA',
              [`${ns}:field.item_inventory_policy`]: `${ns}:option.item_inventory_policy_stocked`,
            },
            relations: {},
          });
          return recordId;
        };
        /** What the merge wrote for `duplicate`: its aliases on `survivor`, archived, revision. */
        const books = async (duplicate: string, survivor: string) => {
          const row = (
            await pool.query<{ archived: boolean; revision: string }>(
              `SELECT archived_at IS NOT NULL AS archived, revision::text AS revision
                 FROM ${fulfillmentTable(itemEntity)}
                WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
              [tenantId, environmentId, duplicate],
            )
          ).rows[0]!;
          const aliases = (
            await pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM ${fulfillmentTable(aliasEntity)}
                WHERE tenant_id=$1 AND environment_id=$2 AND "${aliasItem}"=$3
                  AND "${fulfillmentColumn(aliasEntity, 'item_alias_value')}" =
                      (SELECT "${fulfillmentColumn(itemEntity, 'item_sku')}" FROM ${fulfillmentTable(itemEntity)}
                        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$4)`,
              [tenantId, environmentId, survivor, duplicate],
            )
          ).rows[0]!.n;
          return { aliases, archived: row.archived, revision: row.revision };
        };
        const journals = async (duplicate: string) =>
          (
            await pool.query<{
              next_run: number;
              steps: number;
              staff_session: boolean;
              principal_id: string;
            }>(
              `SELECT j.next_run, j.staff_session, j.principal_id::text,
                      (SELECT count(*)::int FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest) AS steps
                 FROM platform.task_journals j
                WHERE j.tenant_id=$1 AND j.environment_id=$2 AND j.record_id=$3`,
              [tenantId, environmentId, duplicate],
            )
          ).rows;
        const itemPath = (recordId: string) =>
          '/?' +
          new URLSearchParams({
            surface: `${ns}:surface.item_detail`,
            record: recordId,
            [`${ns}:parameter.posted_stock_balance_list_legal_entity_scope`]:
              f.company,
          }).toString();
        /** Open the merge on A or B, choose the survivor and review it. */
        const reviewMerge = async (
          processIndex: number,
          handle: string,
          duplicate: string,
          survivor: string,
        ) => {
          f.erp!.use(processIndex);
          const page = await call(f, session(handle), itemPath(duplicate));
          assert.equal(page.status, 200, said(page.html));
          const start = formFor(page.html, new RegExp(`^${label}$`, 'u'));
          const opened = await call(
            f,
            session(handle),
            start.action,
            start.fields,
          );
          const token = /name="taskToken" value="([^"]+)"/u.exec(
            opened.html,
          )?.[1];
          assert.ok(token, `the merge did not open: ${said(opened.html)}`);
          const entry = new URLSearchParams({
            _csrf: csrf(handle),
            taskToken: token,
            compositionAction: action,
            taskStage: 'prepare',
            [survivorInput]: survivor,
          });
          const reviewed = await call(f, session(handle), start.action, entry);
          const confirm = formFor(reviewed.html, /^Confirm/u);
          return {
            token,
            path: start.action,
            reviewed,
            confirm,
            cookie: taskCookie(reviewed),
          };
        };
        /**
         * Confirm on `processIndex` and SIGKILL that process while the Task
         * waits at the held statement (`table`, `event`, `when`).
         */
        const killDuring = async (
          processIndex: number,
          reviewedMerge: Awaited<ReturnType<typeof reviewMerge>>,
          handle: string,
          table: string,
          event: 'INSERT' | 'UPDATE',
          when: string,
        ) => {
          await pool.query(`
            CREATE FUNCTION public.ts3_hold() RETURNS trigger
            LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
            BEGIN PERFORM pg_advisory_xact_lock_shared(774412); RETURN NEW; END $$;
            GRANT EXECUTE ON FUNCTION public.ts3_hold() TO PUBLIC;
            CREATE TRIGGER ts3_hold BEFORE ${event} ON ${table}
              FOR EACH ROW WHEN (${when}) EXECUTE FUNCTION public.ts3_hold();`);
          const holder = await pool.connect();
          try {
            await holder.query('SELECT pg_advisory_lock(774412)');
            f.erp!.use(processIndex);
            const confirming = call(
              f,
              session(handle),
              reviewedMerge.path,
              reviewedMerge.confirm.fields,
            ).catch((error: unknown) => ({
              status: 0,
              html: String(error),
              cookies: [],
              instance: '',
            }));
            let waiting = 0;
            for (let i = 0; i < 600 && !waiting; i++) {
              await new Promise((resolve) => setTimeout(resolve, 100));
              waiting = (
                await pool.query<{ n: number }>(
                  `SELECT count(*)::int AS n FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND wait_event = 'advisory'`,
                )
              ).rows[0]!.n;
            }
            assert.equal(
              waiting,
              1,
              `the Task never reached the held ${event} on ${table} (${when})`,
            );
            await f.erp!.kill(processIndex);
            const lost = await confirming;
            assert.ok(
              lost.status === 0 || lost.status === 502,
              'the killed process answered',
            );
            // BATCH-249D: a journal boundary is one statement outside a
            // transaction of its own, which the database would still commit
            // after its process died; its backend is ended too, so the cut
            // lands before the journal recorded it, as the explicit
            // transaction's rollback on the dead connection did.
            await holder.query(
              `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                WHERE wait_event_type = 'Lock' AND wait_event = 'advisory' AND pid <> pg_backend_pid()`,
            );
          } finally {
            await holder.query('SELECT pg_advisory_unlock(774412)');
            holder.release();
            await pool.query(
              `DROP TRIGGER ts3_hold ON ${table}; DROP FUNCTION public.ts3_hold();`,
            );
            await f.erp!.restart(processIndex);
          }
        };
        const finishButton = new RegExp(`^Finish ${label}$`, 'u');
        /** The record page's Finish on B, pressed with exactly `cookies`. */
        const finishOnB = async (duplicate: string, cookies: string) => {
          f.erp!.use(1);
          const page = await call(f, cookies, itemPath(duplicate));
          const finish = formFor(page.html, finishButton);
          return call(f, cookies, finish.action, finish.fields);
        };

        await t.test(
          'B2/B3: started on A, A is killed after the first write committed and before the journal recorded it; finished on B by the same person; every write once',
          async () => {
            const [duplicate, survivor] = [await item(), await item()];
            const merge = await reviewMerge(
              0,
              ownerHandle,
              duplicate,
              survivor,
            );
            await killDuring(
              0,
              merge,
              ownerHandle,
              'platform.task_journal_steps',
              'UPDATE',
              'NEW.run = 0 AND OLD.committed_at IS NULL',
            );
            assert.deepEqual(await books(duplicate, survivor), {
              aliases: 1,
              archived: false,
              revision: '1',
            });
            const [journal] = await journals(duplicate);
            assert.ok(journal, 'no journal after the kill');
            assert.equal(journal.staff_session, true);
            assert.equal(journal.principal_id, ownerId);
            assert.equal(journal.next_run, 0);
            assert.equal(journal.steps, 1);
            // A new Task on the same record and action is not opened.
            f.erp!.use(1);
            const page = await call(
              f,
              session(ownerHandle),
              itemPath(duplicate),
            );
            assert.match(page.html, /was started by you/u);
            assert.match(page.html, /may already be done/u);
            const start = formFor(page.html, new RegExp(`^${label}$`, 'u'));
            const again = await call(
              f,
              session(ownerHandle),
              start.action,
              start.fields,
            );
            assert.doesNotMatch(again.html, /name="taskToken"/u);
            assert.match(
              said(again.html),
              /did not finish\. Finish it or dismiss it/u,
            );
            // Another signed-in person presenting the owner's cookie and token.
            const stolen = await finishOnB(
              duplicate,
              `${session(memberHandle)}; ${merge.cookie}`,
            ).catch(() => null);
            assert.equal(stolen, null, 'another person was offered Finish');
            const forged = await call(
              f,
              `${session(memberHandle)}; ${merge.cookie}`,
              merge.path,
              new URLSearchParams({
                _csrf: csrf(memberHandle),
                taskToken: merge.token,
                compositionAction: action,
                taskStage: 'finish',
              }),
            );
            assert.doesNotMatch(
              forged.html,
              finishedPage,
              'another person finished the task',
            );
            assert.doesNotMatch(
              forged.html,
              /TS3-/u,
              'another person was shown a typed value',
            );
            assert.deepEqual(
              await books(duplicate, survivor),
              { aliases: 1, archived: false, revision: '1' },
              'another person finished the task',
            );
            // The owner finishes it on B: the alias is found by its receipt,
            // the archive runs once.
            const done = await finishOnB(
              duplicate,
              `${session(ownerHandle)}; ${merge.cookie}`,
            );
            assert.match(
              done.html,
              finishedPage,
              `Finish did not finish: ${said(done.html)}`,
            );
            assert.deepEqual(await books(duplicate, survivor), {
              aliases: 1,
              archived: true,
              revision: '2',
            });
            assert.deepEqual(await journals(duplicate), []);
            const clear = done.cookies.find((c) =>
              c.startsWith(merge.cookie.split('=')[0]!),
            );
            assert.match(
              clear ?? '',
              /Max-Age=0/u,
              'the Task cookie was not cleared',
            );
          },
        );

        await t.test(
          'sign-out and the 30-minute idle rule: the old session finishes nothing; the journal waits; the same person signed in again finishes it',
          async () => {
            const [duplicate, survivor] = [await item(), await item()];
            const merge = await reviewMerge(
              0,
              ownerHandle,
              duplicate,
              survivor,
            );
            await killDuring(
              0,
              merge,
              ownerHandle,
              'platform.task_journal_steps',
              'UPDATE',
              'NEW.run = 0 AND OLD.committed_at IS NULL',
            );
            // Idle: the session's last activity 31 minutes ago.
            await pool.query(
              `UPDATE platform.staff_sessions SET authenticated_at = now() - interval '40 minutes', absolute_deadline = now() + interval '11 hours', last_activity = now() - interval '31 minutes'
                WHERE tenant_id=$1 AND environment_id=$2 AND application_digest=$3`,
              [tenantId, environmentId, digest(ownerHandle)],
            );
            f.erp!.use(1);
            const idle = await call(
              f,
              `${session(ownerHandle)}; ${merge.cookie}`,
              merge.path,
              new URLSearchParams({
                _csrf: csrf(ownerHandle),
                compositionAction: action,
                taskStage: 'finish',
              }),
            );
            assert.doesNotMatch(idle.html, finishedPage);
            assert.equal((await books(duplicate, survivor)).archived, false);
            // Signed in again (a new passkey session of the same person):
            // sign out of it, and the signed-out session finishes nothing.
            const second = await sessionFor(f, ownerId);
            f.erp!.use(1);
            const out = await call(
              f,
              session(second),
              '/auth/signout',
              new URLSearchParams({ _csrf: csrf(second) }),
            );
            assert.equal(out.status, 303);
            const signedOut = await call(
              f,
              `${session(second)}; ${merge.cookie}`,
              merge.path,
              new URLSearchParams({
                _csrf: csrf(second),
                compositionAction: action,
                taskStage: 'finish',
              }),
            );
            assert.doesNotMatch(signedOut.html, finishedPage);
            assert.equal((await books(duplicate, survivor)).archived, false);
            assert.equal(
              (await journals(duplicate)).length,
              1,
              'the journal did not wait',
            );
            // Signed in again, in the same browser (its Task cookie kept).
            ownerHandle = await sessionFor(f, ownerId);
            const done = await finishOnB(
              duplicate,
              `${session(ownerHandle)}; ${merge.cookie}`,
            );
            assert.match(done.html, finishedPage, said(done.html));
            assert.deepEqual(await books(duplicate, survivor), {
              aliases: 1,
              archived: true,
              revision: '2',
            });
          },
        );

        await t.test(
          'M1: Finish binds the reviewed revision: the item changed after Confirm, so the archive is refused in plain words, never done with newer values; Dismiss by another person who may edit it ends the Task with an audit line',
          async () => {
            const [duplicate, survivor] = [await item(), await item()];
            const merge = await reviewMerge(
              0,
              ownerHandle,
              duplicate,
              survivor,
            );
            await killDuring(
              0,
              merge,
              ownerHandle,
              'platform.task_journal_steps',
              'UPDATE',
              'NEW.run = 0 AND OLD.committed_at IS NULL',
            );
            await invoke('item_update', {
              recordId: duplicate,
              expectedRevision: 1,
              patch: { [`${ns}:field.item_name`]: 'Renamed after Confirm' },
            });
            const done = await finishOnB(
              duplicate,
              `${session(ownerHandle)}; ${merge.cookie}`,
            );
            assert.match(
              said(done.html),
              /This record changed after the task was confirmed, so the next step was not done/u,
              `newer values were used: ${said(done.html)}`,
            );
            assert.deepEqual(await books(duplicate, survivor), {
              aliases: 1,
              archived: false,
              revision: '2',
            });
            // BATCH-249E (ruling over BATCH-249B P2 here): the archive's own
            // door refused the step (revision conflict, receipted, no
            // receipt), so the Task is refused, not running: the box says
            // "was refused" and offers Dismiss at once, with no two-minute
            // wait. (Running Tasks keep the wait: tasks-survive-today h.)
            f.erp!.use(1);
            const refusedPage = await call(
              f,
              session(memberHandle),
              itemPath(duplicate),
            );
            assert.match(refusedPage.html, /and was refused at /u);
            assert.doesNotMatch(refusedPage.html, /is still running/u);
            // The clerk, who may edit items, dismisses it from the record page.
            const page = await call(
              f,
              session(memberHandle),
              itemPath(duplicate),
            );
            const box =
              /<section[^>]*data-task-journal="[^"]*">[\s\S]*?<\/section>/u.exec(
                page.html,
              )?.[0];
            assert.ok(box, 'no unfinished-task box');
            assert.ok(
              !box.includes(survivor),
              'the record page showed a typed value',
            );
            assert.match(page.html, /was started by Pilot owner/u);
            const dismiss = formFor(
              page.html,
              new RegExp(`^Dismiss ${label}$`, 'u'),
            );
            const reviewPage = await call(
              f,
              session(memberHandle),
              dismiss.action,
              dismiss.fields,
            );
            assert.match(
              reviewPage.html,
              /Done, and staying done \(nothing is undone\): [^<]+\./u,
            );
            assert.match(reviewPage.html, /Will never be done: [^<]+\./u);
            const confirm = formFor(reviewPage.html, /^Dismiss task$/u);
            const dismissed = await call(
              f,
              session(memberHandle),
              confirm.action,
              confirm.fields,
            );
            assert.match(
              said(dismissed.html),
              /was dismissed/u,
              said(dismissed.html),
            );
            assert.deepEqual(
              await journals(duplicate),
              [],
              'the typed values were not erased',
            );
            const audit = (
              await pool.query<{
                starter: string;
                by: string;
                done: string[];
                never: string[];
                unknown: string[];
              }>(
                `SELECT starter_principal_id::text AS starter, dismissed_by::text AS by,
                        steps_done AS done, steps_never AS never, steps_unknown AS unknown
                   FROM platform.task_journal_dismissals WHERE tenant_id=$1 AND record_id=$2`,
                [tenantId, duplicate],
              )
            ).rows;
            assert.equal(audit.length, 1);
            assert.equal(audit[0]!.starter, ownerId);
            assert.equal(audit[0]!.by, memberId);
            assert.equal(audit[0]!.done.length, 1);
            assert.equal(audit[0]!.never.length, 1);
            assert.deepEqual(audit[0]!.unknown, []);
            // Nothing was undone; a new merge may start.
            assert.deepEqual(await books(duplicate, survivor), {
              aliases: 1,
              archived: false,
              revision: '2',
            });
          },
        );

        await t.test(
          'B1: a first step refused before anything committed leaves no journal, no record-page box and no typed values',
          async () => {
            const [duplicate, survivor] = [await item(), await item()];
            const merge = await reviewMerge(
              1,
              ownerHandle,
              duplicate,
              survivor,
            );
            // The alias's permission is withdrawn between review and Confirm.
            const revoked = await pool.query(
              `UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
                 FROM platform.current_policy_roles r
                WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                  AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
                  AND g.permission_id=$3 AND g.revoked_at IS NULL
                RETURNING g.role_id`,
              [tenantId, environmentId, `${ns}:permission.item_alias_create`],
            );
            assert.equal(revoked.rowCount, 1);
            try {
              f.erp!.use(1);
              const refused = await call(
                f,
                session(ownerHandle),
                merge.path,
                merge.confirm.fields,
              );
              assert.doesNotMatch(refused.html, finishedPage);
              assert.deepEqual(
                await journals(duplicate),
                [],
                'a refused Task left a journal',
              );
              const page = await call(
                f,
                session(ownerHandle),
                itemPath(duplicate),
              );
              assert.doesNotMatch(page.html, /Unfinished task/u);
              assert.deepEqual(await books(duplicate, survivor), {
                aliases: 0,
                archived: false,
                revision: '1',
              });
            } finally {
              await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                  WHERE tenant_id=$1 AND environment_id=$2 AND role_id=$3 AND permission_id=$4`,
                [
                  tenantId,
                  environmentId,
                  revoked.rows[0].role_id,
                  `${ns}:permission.item_alias_create`,
                ],
              );
            }
          },
        );

        // ---- Review 2, before STAFF_CONFIRMATION_GRANTS=issue: the processes
        // here run with issuing on (the second deploy). ----
        const { create } = await staffStockCommands(f, setupHandle);
        let parties = 0;
        const party = () => {
          parties += 1;
          return create('party', {
            number: `TS3-P${String(parties)}`,
            name: `Party ${String(parties)}`,
          });
        };
        const partyPath = (recordId: string) =>
          '/?' +
          new URLSearchParams({
            surface: `${ns}:surface.party_detail`,
            record: recordId,
          }).toString();
        const partyRevision = async (recordId: string) => {
          const entity = target.entities.find(
            (value) => value.entityId === `${ns}:entity.party`,
          )!;
          return (
            await pool.query<{ revision: string; archived: boolean }>(
              `SELECT revision::text, archived_at IS NOT NULL AS archived FROM ${fulfillmentTable(entity)}
                WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
              [tenantId, environmentId, recordId],
            )
          ).rows[0]!;
        };
        const reviewArchive = async (
          processIndex: number,
          handle: string,
          recordId: string,
        ) => {
          f.erp!.use(processIndex);
          const page = await call(f, session(handle), partyPath(recordId));
          const archive = formFor(page.html, /^Archive$/u);
          const reviewed = await call(
            f,
            session(handle),
            archive.action,
            archive.fields,
          );
          return { reviewed, archive };
        };
        const confirmArchive = (
          processIndex: number,
          handle: string,
          reviewed: Answer,
        ) => {
          f.erp!.use(processIndex);
          const confirm = formFor(reviewed.html, /^Confirm Archive$/u);
          confirm.fields.set('_csrf', csrf(handle));
          return call(f, session(handle), confirm.action, confirm.fields);
        };

        await t.test(
          'review 2 item 2: a passkey session reviews a stored page on A; A is killed; confirmed on B, once; the 30-minute idle rule, a later sign-in and sign-out each refuse it',
          async () => {
            const across = await party();
            const { reviewed } = await reviewArchive(0, ownerHandle, across);
            const grants = [
              ...reviewed.html.matchAll(
                /name="confirmationGrant" value="([^"]+)"/gu,
              ),
            ].map((m) => m[1]!);
            assert.ok(grants.length > 0, said(reviewed.html));
            for (const grant of grants)
              assert.match(
                grant,
                /^g2\.[A-Za-z0-9_-]{43}$/u,
                'a rendered grant is not a stored grant',
              );
            await f.erp!.kill(0);
            const onB = await confirmArchive(1, ownerHandle, reviewed);
            assert.match(onB.html, /Archive complete/u, said(onB.html));
            assert.deepEqual(await partyRevision(across), {
              revision: '2',
              archived: true,
            });
            await f.erp!.restart(0);
            // Another sign-in of the same person: the page belongs to the first.
            const later = await party();
            const first = await reviewArchive(0, ownerHandle, later);
            const other = await sessionFor(f, ownerId);
            const elsewhere = await confirmArchive(1, other, first.reviewed);
            assert.doesNotMatch(elsewhere.html, /Archive complete/u);
            assert.match(
              said(elsewhere.html),
              /This review has expired/u,
              said(elsewhere.html),
            );
            assert.deepEqual(await partyRevision(later), {
              revision: '1',
              archived: false,
            });
            // Idle for 31 minutes: the session ends and the page with it.
            const idler = await sessionFor(f, ownerId);
            const idle = await reviewArchive(0, idler, later);
            await pool.query(
              `UPDATE platform.staff_sessions SET authenticated_at = now() - interval '40 minutes', absolute_deadline = now() + interval '11 hours', last_activity = now() - interval '31 minutes'
                WHERE tenant_id=$1 AND environment_id=$2 AND application_digest=$3`,
              [tenantId, environmentId, digest(idler)],
            );
            const timedOut = await confirmArchive(1, idler, idle.reviewed);
            assert.doesNotMatch(timedOut.html, /Archive complete/u);
            assert.deepEqual(await partyRevision(later), {
              revision: '1',
              archived: false,
            });
            // Signed out: the page is refused, and refused for the next sign-in too.
            const leaver = await sessionFor(f, ownerId);
            const left = await reviewArchive(0, leaver, later);
            f.erp!.use(1);
            const out = await call(
              f,
              session(leaver),
              '/auth/signout',
              new URLSearchParams({ _csrf: csrf(leaver) }),
            );
            assert.equal(out.status, 303);
            const afterOut = await confirmArchive(1, leaver, left.reviewed);
            assert.doesNotMatch(afterOut.html, /Archive complete/u);
            const next = await sessionFor(f, ownerId);
            const afterNext = await confirmArchive(1, next, left.reviewed);
            assert.match(
              said(afterNext.html),
              /This review has expired/u,
              said(afterNext.html),
            );
            assert.deepEqual(await partyRevision(later), {
              revision: '1',
              archived: false,
            });
          },
        );

        await t.test(
          'review 2 item 6: a review that cannot be kept says so and keeps what was typed; it never reads as "confirmation required"',
          async () => {
            const full = await party();
            // The person's 500 live reviews (the cap), as rows.
            await pool.query(
              `INSERT INTO platform.confirmation_grants (token_digest, tenant_id, environment_id, principal_id,
                 release_id, release_content_hash, fence, operation_id, target_record_id, input_digest, expires_at)
               SELECT sha256(convert_to(gen_random_uuid()::text || i::text,'UTF8')), $1, $2, $3, gen_random_uuid(),
                 'h', 1, 'o', 'r', 'd', now() + interval '1 hour' FROM generate_series(1, 500) i`,
              [tenantId, environmentId, ownerId],
            );
            try {
              const { reviewed, archive } = await reviewArchive(
                1,
                ownerHandle,
                full,
              );
              assert.equal(reviewed.status, 503, said(reviewed.html));
              assert.doesNotMatch(reviewed.html, /Confirmation required/u);
              assert.match(said(reviewed.html), /Save unavailable/u);
              const again = formFor(reviewed.html, /^Review again$/u);
              for (const [name, value] of archive.fields)
                if (name !== 'confirmationGrant' && name !== 'confirmed')
                  assert.equal(
                    again.fields.get(name),
                    value,
                    `Review again lost ${name}`,
                  );
              assert.deepEqual(await partyRevision(full), {
                revision: '1',
                archived: false,
              });
            } finally {
              await pool.query(
                `DELETE FROM platform.confirmation_grants WHERE tenant_id=$1 AND principal_id=$2 AND operation_id='o'`,
                [tenantId, ownerId],
              );
            }
          },
        );

        await t.test(
          'a database connection that ends, idle or busy, never ends a staff ERP process; the next page loads',
          async () => {
            const end = async (state: string) =>
              (
                await pool.query(
                  `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                    WHERE application_name = $1 AND ${state}`,
                  [STAFF_ERP_PROCESS_APPLICATION],
                )
              ).rowCount ?? 0;
            const alive = (when: string) => {
              for (const index of [0, 1]) {
                const { child, output } = f.erp!.process(index);
                assert.ok(
                  child.exitCode === null && child.signalCode === null,
                  `staff ERP process ${String(index)} ended ${when}: ${output().slice(-1500)}`,
                );
              }
            };
            const settle = () =>
              new Promise((resolve) => setTimeout(resolve, 500));
            const record = itemPath(await item());
            const load = () => call(f, session(ownerHandle), record);
            for (const index of [0, 1]) {
              f.erp!.use(index);
              assert.equal((await load()).status, 200);
            }
            assert.ok((await end("state = 'idle'")) > 0, 'no idle connection');
            await settle();
            alive('with its idle connections');
            for (const index of [0, 1]) {
              f.erp!.use(index);
              assert.equal((await load()).status, 200);
            }
            const holder = await pool.connect();
            try {
              await holder.query('BEGIN');
              await holder.query(
                'LOCK TABLE platform.current_policy_epochs IN ACCESS EXCLUSIVE MODE',
              );
              const waiting = load().then(
                ({ status }) => status,
                () => 0,
              );
              let ended = 0;
              for (let i = 0; i < 300 && !ended; i++) {
                await new Promise((resolve) => setTimeout(resolve, 100));
                ended = await end("wait_event_type = 'Lock'");
              }
              assert.ok(ended > 0, 'no request waited on the lock');
              await holder.query('ROLLBACK');
              await waiting;
            } finally {
              await holder.query('ROLLBACK').catch(() => undefined);
              holder.release();
            }
            await settle();
            alive('with a busy connection');
            assert.equal((await load()).status, 200);
          },
        );

        await t.test(
          'M4: the staff worker process sweeps confirmation grants and Task journals on the workflow worker login; a journal with a step that committed, or whose outcome is unknown, is never swept',
          async () => {
            const journal = async (
              receipted: boolean,
              key: string,
              principal: string,
              withStep: boolean,
              age: string,
            ) => {
              const token = randomUUID() + randomUUID();
              await pool.query(
                `INSERT INTO platform.task_journals (token_digest, tenant_id, environment_id, principal_id, staff_session,
                   release_id, fence, surface_id, action_id, record_id, task_label, run_labels, frame, run_count, touched_at)
                 VALUES (sha256(convert_to($1,'UTF8')), $2, $3, $4, true, 'r', 1, 's', 'a', $5, 'Swept?',
                   '["one","two"]', jsonb_build_object('keys', jsonb_build_array($6::text, gen_random_uuid()::text),
                   'receipted', jsonb_build_array($7::boolean, true)), 2, now() - $8::interval)`,
                [
                  token,
                  tenantId,
                  environmentId,
                  principal,
                  randomUUID(),
                  key,
                  receipted,
                  age,
                ],
              );
              if (withStep)
                await pool.query(
                  `INSERT INTO platform.task_journal_steps (token_digest, tenant_id, environment_id, run, input)
                   VALUES (sha256(convert_to($1,'UTF8')), $2, $3, 0, '{}')`,
                  [token, tenantId, environmentId],
                );
              return token;
            };
            const exists = async (token: string) =>
              (
                await pool.query(
                  "SELECT FROM platform.task_journals WHERE token_digest = sha256(convert_to($1,'UTF8'))",
                  [token],
                )
              ).rowCount === 1;
            const receipt = (
              await pool.query<{ key: string; principal: string }>(
                `SELECT idempotency_key::text AS key, principal_id::text AS principal
                   FROM platform.semantic_operation_receipts WHERE tenant_id=$1 AND principal_id=$2 LIMIT 1`,
                [tenantId, ownerId],
              )
            ).rows[0]!;
            const unstarted = await journal(
              true,
              randomUUID(),
              ownerId,
              false,
              '2 hours',
            );
            const neverCommitted = await journal(
              true,
              randomUUID(),
              ownerId,
              true,
              '8 days',
            );
            const committed = await journal(
              true,
              receipt.key,
              receipt.principal,
              true,
              '8 days',
            );
            const unknown = await journal(
              false,
              randomUUID(),
              ownerId,
              true,
              '8 days',
            );
            const young = await journal(
              true,
              randomUUID(),
              ownerId,
              true,
              '2 days',
            );
            const grant = randomUUID() + randomUUID();
            await pool.query(
              `INSERT INTO platform.confirmation_grants (token_digest, tenant_id, environment_id, principal_id,
                 release_id, release_content_hash, fence, operation_id, target_record_id, input_digest, expires_at)
               VALUES (sha256(convert_to($1,'UTF8')), $2, $3, $4, gen_random_uuid(), 'h', 1, 'o', 'r', 'd',
                 now() - interval '25 hours')`,
              [grant, tenantId, environmentId, ownerId],
            );
            const worker = startStaffWorkerProcess(f);
            await worker.until(
              async () =>
                !(await exists(unstarted)) && !(await exists(neverCommitted)),
              'the staff worker did not sweep the unstarted journals',
            );
            await worker.until(
              async () =>
                (
                  await pool.query(
                    "SELECT FROM platform.confirmation_grants WHERE token_digest = sha256(convert_to($1,'UTF8'))",
                    [grant],
                  )
                ).rowCount === 0,
              'the staff worker did not sweep the expired grant',
            );
            assert.ok(
              await exists(committed),
              'the sweep erased a journal whose step committed',
            );
            assert.ok(
              await exists(unknown),
              'the sweep erased a journal whose outcome is unknown',
            );
            assert.ok(
              await exists(young),
              'the sweep erased a journal younger than its cookie',
            );
            await worker.stop();
            assert.match(worker.output(), /STAFF_SWEEP /u);
            assert.doesNotMatch(worker.output(), /STAFF_SWEEP_FAILED/u);
          },
        );
      },
      { drafts: true, erpProcesses: 2, confirmationGrantRows: 'issue' },
    ),
);
