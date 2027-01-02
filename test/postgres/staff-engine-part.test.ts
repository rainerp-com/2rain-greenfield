// postgres-suite: postgres-712 (estimate 103 s)
/**
 * PART-OPEN-1: a new company in the real sign-in has no act of the books. Its
 * owner puts "Books" on the page of the company by clicking, a second person says
 * yes, and the first day of the books is set by the button. Until the installer's
 * command names `declareEnginePart`, with the owner's ruling, none of it is there.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import { booksAct } from '../../packages/canonical-model/src/books-acts.js';
import { placedButton } from '../helpers/engine-press.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  COMPANY_PAGE,
  CUSTOMIZE,
  NOT_OPEN,
  signedInOwnerOf,
} from '../helpers/staff-engine-part.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { sessionFor, transport } from '../helpers/staff-preview-client.js';
import { visibleText } from '../helpers/visible-text.js';

const FORM = `${CUSTOMIZE}=&changeKind=declareEnginePart&offer=`;
const START = booksAct('setBooksStart')!.label;

test(
  'a signed-in owner adds the books by clicking, once the kind is opened, and works with them',
  { timeout: 900_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const company = (
          await f.pool.query<{ id: string }>(
            'SELECT legal_entity_id::text AS id FROM platform.inventory_posting_configurations WHERE tenant_id=$1',
            [f.realm.tenantId],
          )
        ).rows[0]!.id;
        const page = `/?${new URLSearchParams({ surface: COMPANY_PAGE, record: company }).toString()}`;

        // 1. Closed, as every installation begins: no form, no address, no post.
        assert.doesNotMatch(
          (await who.visit(CUSTOMIZE)).html,
          /declareEnginePart/u,
        );
        assert.match((await who.visit(FORM + '0')).html, NOT_OPEN);
        const byHand = {
          action: 'draft',
          kind: 'declareEnginePart',
          offer: '0',
          source: 'x',
        };
        const refused = await who.visit(CUSTOMIZE, byHand);
        assert.doesNotMatch(refused.html, /data-customize-result="drafted"/u);
        assert.ok(!(await who.visit(page)).html.includes(START));

        // 2. Opened: the way there stands on the page, with each part by name.
        await who.installer('open-kinds', 'declareEnginePart');
        const overview = (await who.visit(CUSTOMIZE)).html;
        const offer =
          /<option value="(\d+)">Books: Legal entity detail \(add it\)</u.exec(
            overview,
          )?.[1];
        assert.ok(offer, 'Books cannot be put on the page of the company');
        const form = (await who.visit(FORM + offer)).html;
        assert.ok(form.includes('Books: Legal entity detail (add it)'));
        const typed = Object.fromEntries(
          [
            ...form.matchAll(
              /<input type="hidden" name="([^"]+)" value="([^"]*)"/gu,
            ),
          ].map(([, key, value]) => [key!, value!]),
        );
        // OPEN-FOUR-1: the same form from somebody who works here and may not
        // change the application, and from a caller with no sign-in, as an app
        // with a key of its own is.
        const colleague = await anotherApprover(
          f.pool,
          {
            tenantId: f.realm.tenantId,
            environmentId: f.realm.environmentId,
          },
          'Colleague',
        );
        const saved = async () =>
          (
            await f.pool.query<{ n: number }>(
              'SELECT count(*)::int AS n FROM platform.customization_patches WHERE tenant_id=$1',
              [f.realm.tenantId],
            )
          ).rows[0]!.n;
        const before = await saved();
        for (const [handle, headers] of [
          [await sessionFor(f, colleague), {}],
          ['x'.repeat(43), { authorization: `Bearer ${'k'.repeat(43)}` }],
        ] as const) {
          const go = transport(f, handle);
          assert.ok(!(await go(FORM + offer)).html.includes('(add it)'));
          const tried = await go(
            CUSTOMIZE,
            new URLSearchParams({ _csrf: csrf(handle), ...typed }),
            headers,
          );
          assert.doesNotMatch(
            tried.html,
            /data-customize-result="drafted"/u,
            'a part was drafted without the right',
          );
        }
        assert.equal(await saved(), before);
        const drafted = await who.visit(CUSTOMIZE, typed);
        assert.match(
          drafted.html,
          /data-customize-result="drafted"/u,
          visibleText(drafted.html),
        );
        await who.live(drafted.html);

        // 3. The owner has the button, and it does its work by their own yes.
        await who.signInAgain();
        const with_ = await who.visit(page);
        assert.ok(with_.html.includes(START), visibleText(with_.html));
        const button = placedButton('setBooksStart', 'legal_entity', 'detail');
        const review = await who.visit(page, {
          stepButton: button,
          stepStage: 'review',
          'ask:company': company,
          'ask:date': '2026-01-01',
        });
        assert.match(visibleText(review.html), /Jan 1, 2026|2026-01-01/u);
        const yes =
          /<form method="post" data-step-review[^>]*>.*?<\/form>/su.exec(
            review.html,
          )?.[0] ?? '';
        const done = await who.visit(
          page,
          Object.fromEntries(
            [
              ...yes.matchAll(
                /<input [^>]*?name="([^"]+)"[^>]*? value="([^"]*)"/gu,
              ),
            ].map(([, key, value]) => [
              key!,
              value!
                .replaceAll('&quot;', '"')
                .replaceAll('&#39;', "'")
                .replaceAll('&amp;', '&'),
            ]),
          ),
        );
        assert.equal(done.status, 200, visibleText(done.html));
        const { rows } = await f.pool.query<{ day: string }>(
          'SELECT books_start::text AS day FROM platform.ledger_companies WHERE tenant_id=$1 AND company_id=$2',
          [f.realm.tenantId, company],
        );
        assert.deepEqual(rows, [{ day: '2026-01-01' }], visibleText(done.html));

        // 4. Closed again: what stands goes on. A form that was read while it was
        // open is refused for the kind alone, and a part nobody read is never open.
        const off = async () => {
          const at =
            /<option value="(\d+)">Books: Legal entity detail \(take it off\)</u.exec(
              (await who.visit(CUSTOMIZE)).html,
            )?.[1];
          assert.ok(at, 'Books cannot be taken off');
          return Object.fromEntries(
            [
              ...(await who.visit(FORM + at)).html.matchAll(
                /<input type="hidden" name="([^"]+)" value="([^"]*)"/gu,
              ),
            ].map(([, key, value]) => [key!, value!]),
          );
        };
        const takeOff = await off();
        await who.installer('close-kinds', 'declareEnginePart');
        assert.match((await who.visit(FORM + '0')).html, NOT_OPEN);
        assert.match((await who.visit(CUSTOMIZE, takeOff)).html, NOT_OPEN);
        assert.ok((await who.visit(page)).html.includes(START));

        // 5. Taken off: the button is gone and a press of it finds nothing; the
        // first day of the books stays.
        await who.installer('open-kinds', 'declareEnginePart');
        const less = await who.visit(CUSTOMIZE, await off());
        assert.match(
          less.html,
          /data-customize-result="drafted"/u,
          visibleText(less.html).slice(0, 1500),
        );
        await who.live(less.html);
        await who.signInAgain();
        assert.ok(!(await who.visit(page)).html.includes(START));
        const gone = await who.visit(page, { stepButton: button });
        assert.ok(gone.status >= 400, String(gone.status));
        assert.deepEqual(
          (
            await f.pool.query<{ day: string }>(
              'SELECT books_start::text AS day FROM platform.ledger_companies WHERE tenant_id=$1 AND company_id=$2',
              [f.realm.tenantId, company],
            )
          ).rows,
          [{ day: '2026-01-01' }],
        );
      },
      { drafts: true, customize: {} },
    );
  },
);
