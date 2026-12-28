// postgres-suite: postgres-628 (estimate 110 s)
/**
 * ONE-SHOP-ROLE-1, the review's P1: a shop that was there long before is given its
 * manager on its own page, though bills name it, and he is replaced there. Every
 * step is the product's own page, over the wire; nothing is written past it.
 */
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { placedButton, pressOnPage } from '../helpers/engine-press.js';
import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { asSaved } from '../helpers/as-saved.js';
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
const changeable = (authored: Record<string, unknown>) =>
  asSaved(withManagers(authored), mayChange('custom_shop', ['manager']));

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
        /** Ana presses the button of the shop's own page, reads and says yes. */
        const putInCharge = async (person: string) => {
          const { asked, done } = await pressOnPage(
            (form) => send('manager', shopPage, new URLSearchParams(form)),
            placedButton('changeLink', 'custom_shop', 'detail'),
            { link: `${NS}relation.custom_shop_manager`, to: person },
          );
          assert.match(
            asked.html,
            /data-step-review/u,
            `the page does not let her: ${plain(asked.html)}`,
          );
          assert.match(done.html, /data-step-done/u, plain(done.html));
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
