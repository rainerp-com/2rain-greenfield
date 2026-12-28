// postgres-suite: postgres-653 (estimate 110 s)
/**
 * ONE-SHOP-ROLE-1, the review's P1: a shop that was there long before is given its
 * manager on its own page, though bills name it, and he is replaced there. Every
 * step is the product's own page, over the wire; nothing is written past it.
 */
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { mayChange } from '../helpers/link-later-change.js';
import { NOTE_ACCOUNT } from '../helpers/open-item-fixture.js';
import {
  ownResults,
  PARTY,
  withManagers,
  words,
} from '../helpers/own-result-world.js';
import {
  BILL_SHOP,
  JOURNAL_LINE_SHOP,
  NS,
  withResultMarks,
} from '../helpers/result-marks-world.js';
import { PERIOD, reportOf } from '../helpers/result-report-world.js';

/** The owner's third change: the manager may be changed later. */
function changeable(authored: Record<string, unknown>) {
  const applied = applyCustomizationPatches(withManagers(authored), [
    CustomizationPatchSchema.parse(mayChange('custom_shop', ['manager'])),
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored;
}

/** What a page says, without its script and its marks. */
const plain = (html: string) =>
  html
    .replaceAll(
      /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]*>/gu,
      ' ',
    )
    .replaceAll(/\s+/gu, ' ');

test(
  'a billed shop is given a manager on its page, and another one after him',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'own-result-manager',
      'lines',
      async (w) => {
        const r = await reportOf(w);
        const o = await ownResults(w);
        const owner = await w.company();
        await r.accountOf(owner, '1000', 'cash');
        await r.accountOf(owner, '6000', 'expense');
        // Bills are made out to contacts, and whoever runs a shop is one.
        const cara = await o.party('Cara Lind');
        // Made as ever, with nobody chosen, and billed since.
        const North = await w.shop(owner, 'North');
        const bill = await w.document(
          'fee_note',
          owner,
          '2025-01-10',
          [{ amount: '5000' }],
          undefined,
          undefined,
          { [BILL_SHOP]: North, [NOTE_ACCOUNT]: cara },
        );
        await bill.issue('5000');
        await (
          await w.journal(owner, [
            ['6000', 'debit', '3200', { [JOURNAL_LINE_SHOP]: North }],
            ['1000', 'credit', '3200'],
          ])
        ).post();
        await o.give(owner);

        const server = createSurfaceRuntimeServer(w.app.entry, w.app as never, [
          { key: 'buyer', label: 'Ben' },
          { key: 'manager', label: 'Ana' },
        ]);
        await new Promise<void>((ready) =>
          server.listen(0, '127.0.0.1', ready),
        );
        const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
        const send = async (
          actor: 'buyer' | 'manager',
          path: string,
          form?: URLSearchParams,
        ) => {
          const answer = await fetch(base + path, {
            headers: {
              cookie: `northstar-demo-actor=${actor}`,
              ...(form && { origin: base }),
            },
            ...(form && { method: 'POST', body: form }),
          });
          return { status: answer.status, html: await answer.text() };
        };
        const shopPage = `/?${new URLSearchParams({ surface: `${NS}surface.custom_shop_detail`, record: North, [`${NS}parameter.custom_shop_get_legal_entity_scope`]: owner }).toString()}`;
        /** Ana opens the page “Change Manager”, reads it and says yes. */
        const putInCharge = async (person: string) => {
          // From the shop's own page: “Set manager”, later “Change manager”.
          const shop = (await send('manager', shopPage)).html;
          const [, href] =
            /href="([^"]*)"[^>]*>(?:Set|Change) manager</u.exec(shop) ?? [];
          assert.ok(href, `no way leads there: ${plain(shop)}`);
          const path = `${href.replaceAll('&amp;', '&')}&to=${person}`;
          const seen = await send('manager', path);
          const [form] =
            /<form[^>]*method="post"[^>]*>(?:(?!<\/form>)[\s\S])*linkChangeToken[\s\S]*?<\/form>/u.exec(
              seen.html,
            ) ?? [];
          assert.ok(
            form,
            `the page does not let her: ${/data-link-change-refused="[^"]*"[\s\S]{0,900}/u.exec(seen.html)?.[0] ?? plain(seen.html)}`,
          );
          const fields = new URLSearchParams();
          for (const [input] of form.matchAll(/<(?:input|button)[^>]*>/gu)) {
            const at = (name: string) =>
              new RegExp(`\\b${name}="([^"]*)"`, 'u').exec(input)?.[1];
            if (at('name')) fields.set(at('name')!, at('value') ?? '');
          }
          const done = await send('manager', path, fields);
          assert.match(done.html, /data-link-changed/u, plain(done.html));
        };
        const mine = async () =>
          words(
            (
              await send(
                'buyer',
                `/?myResult&company=${owner}&kind=shop&from=${PERIOD.from}&through=${PERIOD.asOf}`,
              )
            ).html,
          );
        try {
          await t.test(
            'with nobody in charge Ben reads that no shop names him',
            async () => {
              assert.match(await mine(), /No shop in use names you/u);
            },
          );
          await t.test(
            'Ana puts him in charge of North, bills or not: he reads 1,800.00',
            async () => {
              await putInCharge(o.person);
              assert.match(
                await mine(),
                /My result: North [\s\S]*Total income \| 5,000\.00[\s\S]*Total costs \| 3,200\.00[\s\S]*Result \| 1,800\.00/u,
              );
            },
          );
          await t.test(
            'Cara after him: his next press shows no figure',
            async () => {
              await putInCharge(cara);
              const said = await mine();
              assert.match(said, /No shop in use names you/u);
              assert.doesNotMatch(said, /\d\.\d\d|North/u);
            },
          );
        } finally {
          server.closeAllConnections();
          await new Promise((closed) => server.close(closed));
        }
      },
      false,
      undefined,
      changeable,
      PARTY,
    );
  },
);
