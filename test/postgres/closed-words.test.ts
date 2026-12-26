// postgres-suite: postgres-729 (estimate 200 s)
/**
 * CLOSED-WORDS-1: what a person reads when something is refused, pressed on the
 * pages of a company that hires out pumps: an invoice in a closed month, a
 * month closed too early, a list that is not theirs, a customer that is still
 * used, and a hand-over taken back that a job had done.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { put } from '../helpers/hire-corrections.js';
import { FAULT_STEPS, iso, lateHires } from '../helpers/hire-faults-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { HIRE } from '../helpers/proof-hire-stock.js';
import { N, withProofWorld, words, ZONE } from '../helpers/proof-world.js';

const INVOICE = 'custom_hire_invoice';
const headers = { cookie: 'northstar-demo-actor=manager' };
const CAUTIOUS =
  /could not be completed safely|cannot yet present|Earlier steps may have committed/u;
const spoken = (day: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));

/** The rendered form that presses `operation`, with what it carries. */
function formOf(html: string, operation: string): Record<string, string> {
  const text = (value: string) =>
    value.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  const form = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gu)]
    .map(([whole]) => whole)
    .find((whole) => whole.includes(`value="${N}operation.${operation}"`));
  assert.ok(form, `no button for ${operation}: ${words(html).slice(0, 1500)}`);
  return Object.fromEntries(
    [...form.matchAll(/<(?:input|button)\b[^>]*>/gu)].flatMap(([tag]) => {
      const name = /\bname="([^"]+)"/u.exec(tag)?.[1];
      return name
        ? [[text(name), text(/\bvalue="([^"]*)"/u.exec(tag)?.[1] ?? '')]]
        : [];
    }),
  ) as Record<string, string>;
}

test(
  'what is refused says why, and what to do',
  { timeout: 900_000 },
  async (t) => {
    await withProofWorld('closed-words', FAULT_STEPS, async (w) => {
      await w.books();
      const alder = await w.party('Alder');
      const s = await lateHires(w);
      const { d } = s;
      const holder = await (
        await s.pumps()
      ).booked(await w.party('Birk'), (await s.pumps()).p1, d(1), d(2));
      await w.publish(HIRE, holder.id, 'Hire rate', {
        day: '90',
        week: '330',
        fourWeek: '840',
      });
      const y = await s.pumps();
      const get = async (url: URL) => {
        const answer = await fetch(url, { headers });
        return { status: answer.status, html: await answer.text() };
      };
      const post = async (url: URL, values: Record<string, string>) => {
        const answer = await fetch(url, {
          method: 'POST',
          redirect: 'manual',
          headers: { ...headers, origin: url.origin },
          body: new URLSearchParams(values),
        });
        return { status: answer.status, html: await answer.text() };
      };
      const listOf = (type: string) => {
        const url = new URL('/', w.app.baseUrl);
        url.searchParams.set('surface', `${N}surface.${type}_list`);
        url.searchParams.set(
          `${N}parameter.${type}_list_legal_entity_scope`,
          COMPANY,
        );
        return url;
      };

      await t.test(
        'a hand-over taken back names the job that did it and stays done',
        async () => {
          const one = await y.booked(alder, y.p1);
          await s.delivered(one.id, d(1));
          const undo = await put(
            s.page(one.id) as never,
            'never',
            undefined,
            `${HIRE}_pump`,
          );
          assert.match(undo.shown, /never happened\./u);
          assert.match(
            undo.shown,
            new RegExp(
              `Deliver ${d(1)} is linked to this [^.]+ and stays “[^”]+”\\. Move it yourself where that no longer fits\\.`,
              'u',
            ),
          );
          await undo.press();
          assert.equal((await s.bookingOf(one.id)).state, 'confirmed');
        },
      );

      const hire = await y.booked(alder, y.p2);
      await hire.out(iso(d(1)));
      await s.back(hire, d(4));
      await s.billed(hire, ['270.00']);
      const [charge] = await w.charges(hire.id);
      const invoice = charge!.invoice;
      const day = d(5).slice(0, 10);
      await w.edit(INVOICE, invoice, { document_date: day });
      const closed = (through: string | null) =>
        setClosedThroughAsOwner(
          w.pool,
          'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
          [COMPANY, through],
        );

      await t.test('an invoice in a closed month names the day', async () => {
        await closed(day);
        const url = w.urlOf(INVOICE, invoice);
        const refused = await post(
          url,
          formOf((await get(url)).html, `${INVOICE}_action_issue`),
        );
        await closed(null);
        assert.equal(refused.status, 422);
        const said = words(refused.html);
        assert.ok(
          said.includes(
            `The books are closed through ${spoken(day)}. Use a later date, or ask who may reopen them.`,
          ),
          said,
        );
        assert.doesNotMatch(said, CAUTIOUS);
        assert.equal(await w.state(INVOICE, invoice), 'draft');
      });

      await t.test(
        'a month is closed from the day after its last',
        async () => {
          const today = new Intl.DateTimeFormat('en-CA', {
            timeZone: ZONE,
          }).format(new Date());
          const url = w.urlOf('legal_entity', COMPANY);
          const close = {
            compositionAction: `${N}action.bookkeeping_books_close`,
          };
          const taskToken = /name="taskToken" value="([^"]+)"/u.exec(
            (await post(url, close)).html,
          )?.[1];
          assert.ok(taskToken);
          const review = await post(url, {
            ...close,
            taskToken,
            taskStage: 'prepare',
            [`${N}input.bookkeeping_books_close_date`]: today,
          });
          const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
            review.html,
          )?.[1];
          assert.ok(preparedId, words(review.html).slice(-1500));
          const said = words(
            (
              await post(url, {
                ...close,
                taskToken,
                preparedId,
                taskStage: 'confirm',
              })
            ).html,
          );
          assert.match(
            said,
            /A month can be closed from the day after its last day\./u,
          );
          assert.doesNotMatch(said, CAUTIOUS);
        },
      );

      /** Archive, pressed and confirmed on the customer's page. */
      const archived = async () => {
        const url = w.urlOf('party', alder);
        const asked = await post(
          url,
          formOf((await get(url)).html, 'party_archive'),
        );
        const refused = await post(url, formOf(asked.html, 'party_archive'));
        const said = words(refused.html);
        assert.equal(refused.status, 422, said.slice(-2500));
        return said;
      };

      await t.test(
        'a customer that is still used names the kinds and the records',
        async () => {
          const said = await archived();
          assert.match(
            said,
            /This record is still used by: .+\. Archive those first\./u,
          );
          assert.match(said, /Hires? Hire from \d/u);
          // A draft has no number before it is issued.
          assert.match(said, /Hire invoices? without a number yet/u);
          assert.doesNotMatch(said, CAUTIOUS);
        },
      );

      await t.test(
        'a list that is not theirs: not in the menu, and the page says so',
        async () => {
          const url = listOf(INVOICE);
          const inMenu = async () =>
            (await get(listOf(HIRE))).html.includes(
              encodeURIComponent(`${N}surface.${INVOICE}_list`),
            );
          assert.equal((await get(url)).status, 200);
          assert.ok(await inMenu());
          const read = `${N}permission.${INVOICE}_read`;
          await w.pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
              WHERE permission_id=$1 AND revoked_at IS NULL`,
            [read],
          );
          assert.equal(await inMenu(), false, 'the menu names a closed list');
          const refused = await get(url);
          assert.equal(refused.status, 422);
          const said = words(refused.html);
          assert.match(
            said,
            /You may not open [^.]*invoices?\. Ask who gives out roles here\./iu,
          );
          assert.doesNotMatch(said, /Company access required|inactive/u);
          // The same words for a record that is there and one that is not.
          const page = async (id: string) => {
            const answer = await get(w.urlOf(INVOICE, id));
            return [
              answer.status,
              /You may not open [^.]+\. Ask who gives out roles here\./u.exec(
                words(answer.html),
              )?.[0],
            ];
          };
          const there = await page(invoice);
          assert.equal(there[0], 422);
          assert.ok(there[1]);
          assert.deepEqual(await page(crypto.randomUUID()), there);
          // In the way of an archive it is not named, and nobody is written
          // down as having tried to read it.
          const denied = async () =>
            (
              await w.pool.query<{ n: number }>(
                "SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome='DENIED'",
              )
            ).rows[0]!.n;
          const before = await denied();
          assert.ok(before > 0, 'the list opened by address was written down');
          const kept = await archived();
          assert.match(kept, /Something that you may not see is in the way/u);
          assert.doesNotMatch(kept, /Hire invoice/u);
          assert.equal(await denied(), before, 'a read nobody tried');
        },
      );
    });
  },
);
