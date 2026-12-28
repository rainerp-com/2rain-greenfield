// postgres-suite: postgres-453 (estimate 188 s)
/**
 * RETURN-CREDIT-1 with MERGE-RECORDS-1: 7 at 5.00 are billed and paid, 2 come
 * back and the order is closed. Its customer is owed 10.00, and once it is
 * merged away no credit can be drafted for it. The merge says so before the
 * yes: which order, how much and what to do. It does not refuse, because goods
 * can be settled in a way nothing stored tells (a credit that names no invoice
 * line, or kept by agreement), and then nobody could ever merge.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { buttonStep } from '../helpers/as-saved.js';
import { engineForm, placedButton } from '../helpers/engine-press.js';
import { unseatOwner } from '../helpers/staff-books-start.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { returnCreditBench } from '../helpers/return-credit-world.js';
import { slipCreditInitial } from '../helpers/slip-credits.js';
import { BILL, CREDIT, ORDER } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

const ns = 'northstar.app:';

test('a merge names the credit its customer is still owed', async () => {
  // A confirmation is held by the server that issued it.
  let sticky = false;
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const w = await returnCreditBench(f, session);
      const { b } = w;
      const entity = `${ns}entity.party`;
      const page = `/?surface=${ns}surface.party_detail&record=${w.customer}`;
      /** The button of the customer's page, filled in and read. */
      const look = async () => {
        // The signed-in server takes a form only with its own mark.
        const [, mark] = /name="_csrf" value="([^"]+)"/u.exec(
          (await session.visit(page)).html,
        )!;
        return session.visit(
          page,
          new URLSearchParams({
            _csrf: mark!,
            stepButton: placedButton('mergeDuplicate', 'party', 'detail'),
            stepStage: 'review',
            'ask:other': w.other,
            'ask:stays': 'other',
          }),
        );
      };
      const listed = (html: string, heading: string) =>
        [
          ...(
            new RegExp(
              `<h2>${heading}</h2><ul data-step-follows>(.*?)</ul>`,
              'su',
            ).exec(html)?.[1] ?? ''
          ).matchAll(/<li>(.*?)<\/li>/gsu),
        ].map(([, text]) => text!);
      /** The types of what stands in the way, by the pages they lead to. */
      const blockers = (html: string) =>
        listed(html, 'What stands in the way').map(
          (line) =>
            `${ns}entity.${/surface\.(\w+)_detail/u.exec(decodeURIComponent(line))?.[1] ?? line}`,
        );
      /** What the page says about goods that came back, where nothing blocks. */
      const said = async () => {
        const { html } = await look();
        assert.deepEqual(blockers(html), [], html);
        assert.ok(html.includes('data-step-review'), html);
        return listed(html, 'What happens').filter((line) =>
          line.includes('came back'),
        );
      };
      /** The page is read, then Merge is pressed. */
      const confirmed = async () => {
        sticky = true;
        const { html } = await look();
        const answer = await session.visit(
          page,
          new URLSearchParams(engineForm(html, 'review')),
        );
        sticky = false;
        return answer;
      };
      const kit = await w.item('KIT-6', '100');
      /** 7 at 5.00 taken, billed and paid; `back` of them came back; closed. */
      const sold = async (name: string, back?: string) => {
        const order = await w.order(name, [
          kit,
          '7',
          { charge: '35', unit_price: '5' },
        ]);
        const slip = await w.ship(order.id);
        const bill = await w.billed(order.id);
        await w.paid(bill.id, '35');
        const put = (quantity: string) =>
          w.back(order.id, slip, [[order.lines[0]!, quantity]]);
        if (back) await put(back);
        await w.done(
          w.press(`${ns}operation.${ORDER}_action_close`, {
            recordId: order.id,
            expectedRevision: await w.revision(
              `${ns}entity.${ORDER}`,
              order.id,
            ),
          }),
        );
        return { ...order, bill, put };
      };
      const kept = await sold('Order K');
      assert.deepEqual(await said(), [], 'nothing came back');
      await sold('Order M', '2');
      const names = (amount: string) => [
        `Billed goods came back and are not credited yet on Order M${amount}. Credit them first: once A (C-01) is merged, no credit can be drafted for it until it is restored. Go on only if they were settled another way.`,
      ];
      assert.deepEqual(
        await said(),
        names(' (CAD 10.00)'),
        'a customer who is owed a credit is merged away without a word',
      );
      // Goods that come back between the page and the yes are read first.
      sticky = true;
      const read = engineForm((await look()).html, 'review');
      sticky = false;
      await kept.put('1');
      sticky = true;
      // The form as it was read; and one that says it was read again, with the
      // confirmation of the first look: the merge compares that one itself.
      for (const form of [
        () => read,
        async () => ({
          ...engineForm((await look()).html, 'review'),
          stepProof: read.stepProof!,
        }),
      ]) {
        const late = await session.visit(
          page,
          new URLSearchParams(await form()),
        );
        assert.ok(
          late.html.includes('data-step-refused="changed"'),
          `a credit that came up meanwhile was not shown: ${String(late.status)}`,
        );
      }
      sticky = false;
      assert.match(
        (await said())[0]!,
        /on Order [KM] \(CAD (?:5|10)\.00\), Order [KM] \(CAD (?:5|10)\.00\)\./u,
      );
      // What it advises works: drafted and issued on the closed order.
      await w.done(w.draftCredit(kept.id));
      const [draft] = (await w.credits()).filter((c) => c.state === 'draft');
      assert.deepEqual(
        draft!.lines.map((l) => [l.quantity, l.amount]),
        [['1', '5']],
      );
      // An open draft stands in the way by itself, by name.
      assert.ok(
        blockers((await look()).html).includes(`${ns}entity.${CREDIT}`),
      );
      await b.issue(CREDIT, draft!.id);
      // Issued it is money the customer still has with us: that blocks too.
      assert.deepEqual(blockers((await look()).html), [
        `${ns}entity.${CREDIT}`,
      ]);
      assert.equal((await b.header(BILL, kept.bill.id)).balance, '0');
      await w.voided(CREDIT, draft!.id);
      // It is no refusal: merged, no credit can be drafted for it, as said, and
      // it can again once it is restored.
      const merged = await confirmed();
      assert.ok(
        merged.html.includes('data-step-done'),
        `the merge was refused: ${String(merged.status)}`,
      );
      await assert.rejects(
        w.draftCredit(kept.id),
        /cannot accept active dependents/u,
        'the merge says something about later credits that is not true',
      );
      await w.done(
        w.press(`${ns}operation.party_restore`, {
          recordId: w.customer,
          expectedRevision: await w.revision(entity, w.customer),
        }),
      );
      assert.equal((await w.preview(kept.id))?.kind, 'preview');
      // Who may not read the bills reads that something is open on which order:
      // no figure, and not that billed goods came back.
      await unseatOwner(f.pool, f.realm, `${ns}permission.${BILL}_lines_read`);
      const { html } = await look();
      assert.deepEqual(blockers(html), [], html);
      const effects = listed(html, 'What happens').join('\n');
      assert.doesNotMatch(
        effects,
        /CAD|\d\.\d/u,
        'an amount was told to a person who may not read the bill',
      );
      assert.doesNotMatch(
        effects,
        /billed|came back|credit/iu,
        'goods that came back were told to a person who may not read the bill',
      );
      assert.match(
        effects,
        /^Something is still open on Order [KM], Order [KM] that you may not see\. Ask someone who may see all of it before you go on: once A \(C-01\) is merged, it may not be possible to settle it until A \(C-01\) is restored\.$/mu,
      );
    },
    {
      drafts: true,
      initial: slipCreditInitial(true, [buttonStep('party', 'mergeDuplicate')]),
      sticky: () => sticky,
    },
  );
});
