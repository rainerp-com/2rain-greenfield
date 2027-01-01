/**
 * READ-STOCK-REASON-1, the reader's own case (copy into test/postgres to run):
 * the real sign-in with nothing opened. A colleague who is no owner corrects
 * stock by the page of a stock document, which is what the buttons do after the
 * opening; and what each page says where a reason is left out.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import { N } from '../helpers/engine-press.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { notAnOwner } from '../helpers/not-an-owner.js';
import { signedInOwnerOf } from '../helpers/staff-engine-part.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  createMaterial,
  ownerSession,
  sessionFor,
  transport,
} from '../helpers/staff-preview-client.js';
import { visibleText } from '../helpers/visible-text.js';

const plain = (html: string) =>
  html.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#39;', "'");
/** What the forms of a page would send as they stand, for one form or button. */
const standing = (html: string, form: string) => {
  const sent: Record<string, string> = {};
  const inside = new RegExp(`<form id="${form}"[^>]*>([\\s\\S]*?)</form>`, 'u').exec(html)?.[1] ?? '';
  for (const [tag] of html.matchAll(/<(?:input|select|textarea)\b[^>]*>/gu)) {
    if (!tag.includes(`form="${form}"`) && !inside.includes(tag)) continue;
    const name = /\bname="([^"]*)"/u.exec(tag)?.[1];
    if (name) sent[plain(name)] = plain(/\bvalue="([^"]*)"/u.exec(tag)?.[1] ?? '');
  }
  return sent;
};
const alerts = (html: string) =>
  [...html.matchAll(/role="alert"[^>]*>([\s\S]*?)<\/(?:section|p|div)>/gu)]
    .map(([, text]) => visibleText(text!).replace(/\s+/gu, ' ').trim())
    .join(' | ')
    .slice(0, 700);

test('the reader: the page of today', { timeout: 900_000 }, async () =>
  withStaffBrowser(
    async (f) => {
      const who = await signedInOwnerOf(f);
      const product = await createMaterial(f, await ownerSession(f));
      const { tenantId, environmentId } = f.realm;
      await anotherApprover(f.pool, { tenantId, environmentId });
      const second = (
        await f.pool.query<{ id: string }>(
          "SELECT principal_id::text AS id FROM platform.staff_accounts WHERE tenant_id=$1 AND display_name='Second approver'",
          [tenantId],
        )
      ).rows[0]!.id;
      await notAnOwner(f.pool, { tenantId, environmentId }, second);
      const session = await sessionFor(f, second);
      const send = transport(f, session);
      const go = async (path: string, body?: Record<string, string>) => {
        let r = await send(
          path,
          body && new URLSearchParams({ _csrf: csrf(session), ...body }),
        );
        let on = path;
        for (let i = 0; i < 4 && r.location; i += 1) {
          on = r.location.slice(r.location.indexOf('/?'));
          r = await send(on);
        }
        return { ...r, on };
      };
      await who.signInAgain();
      // A second place, made by its own form.
      const at = `/?${new URLSearchParams({ surface: `${N}surface.location_form` }).toString()}`;
      const { html: blank } = await who.visit(at);
      const filled = standing(blank, 'surface-record-form');
      for (const [key, value] of [
        ['location_code', 'LOFT'],
        ['location_name', 'Loft'],
        ['location_type', 'Warehouse'],
        ['location_status', `${N}option.location_status_usable`],
      ] as const) {
        delete filled[`empty:${N}field.${key}`];
        filled[`value:${N}field.${key}`] = value;
      }
      delete filled._csrf;
      const shelf = filled.recordId!;
      const made = await who.visit(at, filled);
      console.log('OUT second place', made.status, alerts(made.html));
      const place = (
        await f.pool.query<{ id: string }>(
          `SELECT record_id::text AS id FROM north_star_module.${f.locationTable} WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL ORDER BY record_id='${shelf}' LIMIT 1`,
          [tenantId, environmentId],
        )
      ).rows[0]!.id;
      const list = await go(
        `/?${new URLSearchParams({ surface: `${N}surface.inventory_transaction_list` }).toString()}`,
      );
      const link = plain(/href="([^"]*inventory_transaction_form[^"]*)"/u.exec(list.html)![1]!);
      const paper = async (type: string, reason: string, from: string, to: string) => {
        const form = await go(link.slice(link.indexOf('/?')));
        const sent = standing(form.html, 'draft-editor-form');
        for (const name of Object.keys(sent)) {
          const set = (end: string, value: string) => {
            if (name.startsWith('draft:') && name.endsWith(end)) sent[name] = value;
          };
          set('.inventory_transaction_type', `${N}option.inventory_transaction_type_${type}`);
          set('_reason_code', reason);
          set('_effective_at', new Date(Date.now() - 86_400_000).toISOString().slice(0, 19));
          set('_line_item_id', product);
          set('_from_location_id', from);
          set('_to_location_id', to);
          set('_line_quantity', '5');
        }
        const saved = await go(form.on, { ...sent, draftAction: 'save' });
        console.log('OUT saved', type, reason || '(none)', saved.status, alerts(saved.html));
        const id = /record=([0-9a-f-]{36})/u.exec(saved.on)?.[1];
        const posts = [...saved.html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gu)]
          .map(([one]) => one)
          .filter((one) => one.includes('inventory_post_'));
        console.log('OUT at', id, 'post forms', posts.length);
        if (!posts[0]) return saved;
        const fields: Record<string, string> = {};
        for (const [tag] of posts[0].matchAll(/<(?:input|button)\b[^>]*>/gu)) {
          const name = /\bname="([^"]*)"/u.exec(tag)?.[1];
          if (name && name !== '_csrf') fields[plain(name)] = plain(/\bvalue="([^"]*)"/u.exec(tag)?.[1] ?? '');
        }
        let posted = await go(saved.on, fields);
        // The steps of the task: look at it, then the yes.
        for (let step = 0; step < 4; step += 1) {
          const next = [...posted.html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gu)]
            .map(([one]) => one)
            .filter((one) => one.includes('name="taskToken"'))
            .find((one) => /name="taskStage" value="(?!edit|cancel)/u.test(one));
          if (!next) break;
          const body: Record<string, string> = {};
          for (const [tag] of next.matchAll(/<(?:input|button)\b[^>]*>/gu)) {
            const name = /\bname="([^"]*)"/u.exec(tag)?.[1];
            if (/name="taskStage" value="(?:edit|cancel)"/u.test(tag)) continue;
            if (name && name !== '_csrf' && !(name in body))
              body[plain(name)] = plain(/\bvalue="([^"]*)"/u.exec(tag)?.[1] ?? '');
          }
          posted = await go(saved.on, body);
          console.log('OUT step', type, reason || '(none)', body.taskStage, posted.status, alerts(posted.html.replaceAll('The task response is unavailable. You can retry this step or refresh the page.', '')));
        }
        return posted;
      };
      const posted = (page: { readonly html: string }) =>
        /Post: done/u.test(visibleText(page.html));
      assert.equal(posted(await paper('adjustment', '', '', place)), false);
      // A colleague who is no owner, with nothing opened: five more stand.
      assert.equal(posted(await paper('adjustment', 'FOUND', '', place)), true);
      const bare = await paper('transfer', '', place, shelf);
      const text = visibleText(bare.html).replace(/\s+/gu, ' ');
      console.log('OUT transfer', posted(bare), /.{300}reason.{200}/iu.exec(text.slice(text.indexOf('Fence')))?.[0]);
      assert.equal(posted(bare), false);
      assert.equal(posted(await paper('transfer', 'RELOCATION', place, shelf)), true);
      void who;
    },
    { drafts: true, customize: {} },
  ),
);
