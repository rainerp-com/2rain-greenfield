// postgres-suite: postgres-608 (estimate 400 s)
/**
 * SMALL-GAPS-275 by clicking, in a real browser: an owner names the stages that
 * are ready to bill, gives a rental its contract number when it is agreed, lets
 * it be only for the customer of its contract, and only while that one is active. Each preview says
 * what was chosen; live, the list, the number and the refusal are there.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { clicksOn } from '../helpers/happened-world.js';
import {
  CONTRACT,
  HIRE as RENTALS,
  RENTAL,
} from '../helpers/links-agree-fixture.js';
import { N } from '../helpers/proof-names.js';
import { said, withRepairWorld } from '../helpers/proof2-repair-world.js';
import { ORDER, TRADES } from '../helpers/ready-lines-fixture.js';
import { READY_LIST } from '../helpers/ready-list.js';

test('an owner sets the four up by clicking', { timeout: 900_000 }, () =>
  withRepairWorld('small-gaps-clicks', [...TRADES, RENTALS], async (w) => {
    const birch = await w.party('Birch Dairy');
    const oak = await w.party('Oak Farm');
    const { o, page, close } = await clicksOn(w.app.baseUrl);
    page.setDefaultTimeout(240_000);
    /** One form of Customize, filled in, previewed and put live. */
    const ship = async (
      legend: string,
      holds: string,
      fill: (form: ReturnType<typeof page.locator>) => Promise<unknown>,
      button: RegExp,
      says: RegExp,
      on?: { readonly kind: string; readonly type: string },
    ) => {
      await o.visit(`${w.app.baseUrl}/?customize`);
      if (on) {
        const offer = page
          .locator('form')
          .filter({ has: page.locator(`input[value="${on.kind}"]`) });
        await offer.evaluate((element) => {
          for (let at: Element | null = element; at; at = at.parentElement)
            if (at instanceof HTMLDetailsElement) at.open = true;
        });
        await offer.locator('select').selectOption({ label: on.type });
        await Promise.all([
          page.waitForEvent('load'),
          offer.getByRole('button', { name: 'Continue' }).click(),
        ]);
      }
      const form = page
        .locator('form')
        .filter({ has: page.locator('legend').filter({ hasText: legend }) })
        .filter({ has: page.locator(holds) });
      assert.equal(await form.count(), 1, legend);
      await form.evaluate((element) => {
        for (let at: Element | null = element; at; at = at.parentElement)
          if (at instanceof HTMLDetailsElement) at.open = true;
      });
      await fill(form);
      await Promise.all([
        page.waitForEvent('load'),
        form.getByRole('button', { name: button }).click(),
      ]);
      assert.match(await o.text(), says);
      await o.press('Approve', 240_000);
      const approved = await o.text();
      assert.match(approved, /Activate now/u, approved.slice(0, 900));
      await o.press('Activate now', 300_000);
    };
    const tick = (form: ReturnType<typeof page.locator>, label: RegExp) =>
      form
        .locator('label')
        .filter({ hasText: label })
        .locator('input[type="checkbox"]')
        .check();
    try {
      await ship(
        'Ready to bill: Orders',
        'input[name="readyButton"]',
        (form) => tick(form, /^\s*Done\s*$/u),
        /^Preview change$/u,
        /every Orders record that is “Done” and of which “Bill the work” has not billed everything/u,
      );
      await ship(
        'Rentals: the Customer (Party) of its Contract (Contracts) is its own Customer',
        'input[name="compare"]',
        async (form) => {
          await form
            .locator('select[name="operationId"]')
            .selectOption({ label: 'Agree (to Agreed)' });
          await tick(form, /Also refuse to save a Rentals/u);
        },
        /^Add rule on an action$/u,
        /Customer.*Contract/u,
      );
      await ship(
        'Give it when one of these actions is made',
        'input[name="prefix"]',
        async (form) => {
          await form.locator('input[name="prefix"]').fill('C');
          await form.locator('input[name="start"]').fill('0101');
          // A text it has already: this world's own clock table takes no
          // change of the stored tables.
          await form
            .locator('select[name="numberField"]')
            .selectOption({ label: 'Notes' });
          await tick(form, /^\s*Agree\s*$/u);
        },
        /./u,
        /Notes.*Agree/u,
        { kind: 'declareNumbering', type: 'Rentals' },
      );

      await ship(
        'Rentals: its Customer (Party) is still active',
        'input[name="activeLink"]',
        async (form) => {
          await form
            .locator('select[name="operationId"]')
            .selectOption({ label: 'Agree (to Agreed)' });
          for (const [field, answer] of [
            ['kind', 'Customer'],
            ['status', 'Active'],
          ] as const)
            await form
              .locator(`select[name="line:${N}field.party_role_${field}"]`)
              .selectOption({ label: answer });
        },
        /^Add rule on an action$/u,
        /Customer.*Active/u,
      );

      // The list itself, by one press.
      await o.visit(`${w.app.baseUrl}/?customize`);
      const picker = page.locator('[data-customize-form="saveListView"]');
      await picker.evaluate((element) => {
        for (let at: Element | null = element; at; at = at.parentElement)
          if (at instanceof HTMLDetailsElement) at.open = true;
      });
      await picker
        .locator('select')
        .selectOption({ label: 'New list: Ready to bill' });
      await Promise.all([
        page.waitForEvent('load'),
        picker.getByRole('button', { name: 'Set up view' }).click(),
      ]);
      await o.press('Draft “Ready to bill”', 240_000);
      assert.match(await o.text(), /A new list, "Ready to bill", in the menu/u);
      await o.press('Approve', 240_000);
      await o.press('Activate now', 300_000);

      const order = await w.create(
        ORDER,
        { name: 'Job Click', currency: 'CAD' },
        { customer: birch },
      );
      await w.create(
        `${ORDER}_lines`,
        { line_number: '1', what: 'Work', agreed: '1250' },
        { parent: order },
      );
      await w.move(ORDER, order, 'start');
      await w.move(ORDER, order, 'finish');
      await o.visit(
        `${w.app.baseUrl}/?${new URLSearchParams({
          surface: READY_LIST,
          [`${N}parameter.${ORDER}_list_legal_entity_scope`]: w.company,
        }).toString()}`,
      );
      assert.match(
        await o.text(),
        /Job Click Birch Dairy \(C-1\) 1,250\.00 CAD/u,
      );
      await page
        .getByRole('link', { name: 'Open Ready to bill Job Click' })
        .click();
      await page.waitForLoadState('load');
      assert.equal(await o.heading(), 'Job Click');

      const contract = await w.create(
        CONTRACT,
        { name: 'Yearly' },
        { customer: birch },
      );
      assert.match(
        await said(
          w.create(RENTAL, { name: 'Pump' }, { customer: oak, contract }),
        ),
        /Nothing was saved\./u,
      );
      const rental = await w.create(
        RENTAL,
        { name: 'Pump' },
        { customer: birch, contract },
      );
      assert.match(
        await said(w.move(RENTAL, rental, 'agree')),
        /Customer Birch Dairy has no Party role/u,
      );
      await w.create(
        'party_role',
        { kind: `${N}option.customer`, status: `${N}option.active` },
        { party: birch },
      );
      await w.move(RENTAL, rental, 'agree');
      assert.equal(await w.value(RENTAL, rental, 'notes'), 'C-0101');
    } finally {
      await close();
    }
  }),
);
