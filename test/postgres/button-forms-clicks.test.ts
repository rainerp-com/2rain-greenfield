// postgres-suite: postgres-772 (estimate 110 s)
/**
 * BUTTON-FORMS-1 in Chromium. First a made-up button with every kind of ask, on
 * a phone of 390 px and on a desk: each label above its box, never two asks in
 * one line, filled in by clicks and by the keyboard, to the review and the yes.
 * Then the running application, on record types no line of the program names: a
 * link opens the form filled in and nothing more, also for somebody without the
 * right, for a record that is hidden from them, and for another company.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Browser, type Page } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  BUTTON_LINK_LIMIT,
  buttonLink,
  leftEmpty,
  LINK_NOT_ASKED,
  LINK_TOO_LONG,
} from '../../packages/canonical-model/src/button-link.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  allPopupOptions,
  type PopupRevision,
} from '../../packages/canonical-model/src/popup-actions.js';
import { linkLaterOffers } from '../../packages/customization/src/change-kinds/declare-link-later.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver, type DemoActor } from '../agent/agent-world.js';
import {
  BOWL,
  serveMadeUp,
  SOUTH,
  withMadeUp,
} from '../helpers/button-forms-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps, type Step } from '../helpers/three-in-one-setup.js';
import { tickedButton } from '../helpers/ticked-buttons.js';

const N = 'northstar.app:';
const FIRINGS = 'custom_kiln_firings';
const MOULDS = 'custom_moulds';
const LINK = `${N}relation.${MOULDS}_firing`;
const SEEN_ON = `${N}field.${MOULDS}_seen_on`;

const launched = () =>
  chromium.launch(
    existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {},
  );

/** Each ask of the form as it is drawn: its label, its box and its lines. */
const drawn = (page: Page) =>
  page.locator('.form-field:not(fieldset)').evaluateAll((fields) =>
    fields.map((field) => {
      const boxes = [
        ...field.querySelectorAll('input:not([type=hidden]), select, textarea'),
      ];
      return {
        whole: field.getBoundingClientRect().toJSON() as DOMRect,
        label: field
          .querySelector('label > span')!
          .getBoundingClientRect()
          .toJSON() as DOMRect,
        first: boxes[0]!.getBoundingClientRect().toJSON() as DOMRect,
        box: boxes.at(-1)!.getBoundingClientRect().toJSON() as DOMRect,
        under: [...field.querySelectorAll('p, .form-fill__mark')].map(
          (one) => one.getBoundingClientRect().toJSON() as DOMRect,
        ),
      };
    }),
  );
async function wellDrawn(page: Page, width: number) {
  const fields = await drawn(page);
  for (const [n, one] of fields.entries()) {
    assert.ok(
      one.label.bottom <= one.first.top,
      `${String(n)}: beside its box`,
    );
    assert.ok(one.box.right <= width, `${String(n)}: out of the page`);
    for (const under of one.under)
      assert.ok(under.top >= one.box.bottom, `${String(n)}: not under its box`);
    const next = fields[n + 1];
    if (next)
      assert.ok(
        one.whole.bottom <= next.whole.top,
        `${String(n)}: two in a line`,
      );
  }
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    'the page scrolls sideways',
  );
  return fields;
}

async function everyKind(browser: Browser, width: number) {
  await withMadeUp({}, async (made) => {
    const { baseUrl, close } = await serveMadeUp(made);
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    page.setDefaultTimeout(10_000);
    try {
      await page.goto(`${baseUrl}/?page`);
      assert.equal((await wellDrawn(page, width)).length, 11);
      const wide = async (label: string) =>
        (await page.getByLabel(label, { exact: true }).boundingBox())!.width;
      assert.ok((await wide('Price')) <= 200, 'a number is short');
      assert.ok(
        (await wide('What the driver has to know')) > (await wide('Price')),
      );
      // The lines: on a phone each box of a line has a line of its own.
      const line = await page
        .locator('.ask-lines tbody tr')
        .first()
        .locator('td')
        .evaluateAll((cells) =>
          cells.map((cell) => cell.getBoundingClientRect().top),
        );
      assert.equal(new Set(line).size, width < 800 ? 3 : 1);

      const pick = (label: string, value: string) =>
        page.getByLabel(label, { exact: true }).selectOption(value);
      await pick('Company', SOUTH);
      await page.getByLabel('Search Best pot').fill('bowl');
      await page.getByRole('button', { name: 'Search' }).first().click();
      await page.waitForLoadState('load');
      assert.equal(await page.getByLabel('Company').inputValue(), SOUTH);
      await pick('Best pot', BOWL);
      await pick('Place', 'yard');
      await pick('Insured', 'no');
      await page.getByLabel('Price', { exact: true }).fill('13');
      // By the keyboard from one box to the next.
      await page.getByLabel('Price', { exact: true }).focus();
      await page.keyboard.press('Tab');
      await page.keyboard.type('3.5');
      assert.equal(
        await page.getByLabel('Weight in kg', { exact: true }).inputValue(),
        '3.5',
      );
      await page.getByLabel('Leaves on').fill('2026-05-04');
      await page.getByLabel('Lit at').fill('2026-05-04T08:15');
      await page.getByLabel('Code of the crate').fill('CR-1');
      await page.getByLabel('What the driver has to know').fill('Ring twice.');
      await page.getByLabel('Item, line 1', { exact: true }).selectOption(BOWL);
      await page.getByLabel('How many, line 1').fill('2');
      const review = page.getByRole('button', { name: 'Review' });
      await review.click();
      // Refused: said above, and beside the one box it is about.
      const error = page.locator('[data-field-error]');
      await error.waitFor();
      assert.match(await error.innerText(), /Thirteen is no price here/u);
      const price = page.getByLabel('Price', { exact: true });
      assert.equal(await price.getAttribute('aria-invalid'), 'true');
      await wellDrawn(page, width);
      await page.locator('[data-step-problem] a').click();
      assert.equal(await price.inputValue(), '13');
      await price.fill('12.50');
      await review.focus();
      await page.keyboard.press('Enter');
      await page.locator('[data-step-review]').waitFor();
      assert.deepEqual(made.did, []);
      await page.getByRole('button', { name: 'Send this firing' }).click();
      await page.locator('[data-step-done]').waitFor();
      assert.deepEqual(made.did, ['run']);

      // A phone shows one empty line, and the next when that one is filled.
      await page.goto(`${baseUrl}/?page`);
      const lines = page.locator('.ask-lines tbody tr:visible');
      assert.equal(await lines.count(), width < 800 ? 1 : 5);
      for (const n of [1, 2]) {
        await page.getByLabel(`How many, line ${String(n)}`).fill('2');
        await page.getByRole('button', { name: 'More lines' }).click();
        await page.waitForLoadState('load');
        await page.getByLabel(`How many, line ${String(n + 1)}`).waitFor();
        assert.equal(await lines.count(), width < 800 ? n + 1 : n + 5);
      }

      // Over ticked rows, the same marks.
      await page.goto(`${baseUrl}/?ticked`);
      await wellDrawn(page, width);
      const cells = await page
        .locator('table[data-asks] tbody tr')
        .first()
        .locator('td[data-ask-width] input:not([type=hidden])')
        .evaluateAll((all) =>
          all.map((one) => one.getBoundingClientRect().top),
        );
      assert.equal(new Set(cells).size, width < 800 ? 2 : 1);

      // Opened by a link: the mark and what was left stand where they belong.
      await page.goto(
        `${baseUrl}/?linked=${encodeURIComponent(JSON.stringify({ price: '5', leaves: '2026-02-30', 'lines.0.count': '2' }))}`,
      );
      await wellDrawn(page, width);
      const marks = await page
        .locator('[data-from-link]')
        .evaluateAll((all) =>
          all.map(
            (one) =>
              one.getBoundingClientRect().top -
              one.parentElement!.querySelector('input')!.getBoundingClientRect()
                .bottom,
          ),
        );
      assert.equal(marks.length, 2);
      assert.ok(
        marks.every((under) => under >= 0),
        'a mark stands beside its box',
      );
      assert.match(
        await page.locator('[data-link-filled]').innerText(),
        /nothing is done yet[^]*Leaves on/u,
      );
    } finally {
      await page.close();
      await close();
    }
  });
}

const type = (label: string, more: readonly object[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const STEPS: readonly Step[] = [
  { name: 'firings', draft: () => type('Kiln firings') },
  {
    name: 'moulds',
    draft: () => type('Moulds', [{ label: 'Seen on', type: 'date' }]),
  },
  {
    name: 'firing',
    draft: () => ({
      kind: 'addLink',
      entity: `${N}entity.${MOULDS}`,
      label: 'Firing',
      target: `${N}entity.${FIRINGS}`,
    }),
  },
  {
    name: 'may change',
    draft: (authored) => ({
      kind: 'declareLinkLater',
      entity: linkLaterOffers(authored as never).find(
        ({ entityId }) => entityId === `${N}entity.${MOULDS}`,
      )!.entityId,
      links: [LINK],
      change: 'yes',
    }),
  },
  {
    name: 'its own button',
    draft: (authored) => {
      const option = allPopupOptions(
        authored as unknown as LayoutDefinition,
      ).find(({ engine }) => engine?.kind === 'changeLink')!;
      return popupCommand([option], {
        option: popupOptionId(option),
        label: 'Move to a firing',
        inputs: option.fields.map(({ id }) =>
          id.endsWith(':ask.link')
            ? { binding: id, source: 'constant', value: 'Firing' }
            : { binding: id, source: 'entry' },
        ),
      });
    },
  },
  {
    name: 'over ticked rows',
    draft: (authored) =>
      tickedButton(authored, {
        list: `${N}surface.${MOULDS}_list`,
        label: 'Note them',
        action: `${N}operation.${MOULDS}_update`,
        together: 'all',
        askOnce: [SEEN_ON],
      }),
  },
];

test('every kind of ask by clicks, on a phone and on a desk', async (t) => {
  const browser = await launched();
  try {
    for (const width of [390, 1280])
      await t.test(`${String(width)} px`, () => everyKind(browser, width));
  } finally {
    await browser.close();
  }
});

test(
  'a link opens the form of a button filled in, and nothing more',
  { timeout: 600_000 },
  async (t) =>
    withEphemeralPostgres(
      'button-forms-clicks',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(
            composeSteps(STEPS).changes.map(({ patch }) => patch),
          ),
          databaseUrl,
          port: 0,
          tenantSlug: 'button-forms-clicks',
        });
        const browser = await launched();
        try {
          const world = worldOver(app.runtime, String(c.database), databaseUrl);
          const run = <T>(
            actor: DemoActor,
            body: (view: RequestRuntimeView) => Promise<T>,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              (view) => body(view as never),
            );
          const made = async (
            of: string,
            name: string,
            relations: Record<string, string> = {},
          ) => (await world.create(of, { name }, relations)).recordId;
          const north = await made(FIRINGS, 'North kiln');
          const south = await made(FIRINGS, 'South kiln');
          const west = await made(FIRINGS, 'West kiln');
          const mould = await made(MOULDS, 'Bowl mould', { firing: north });
          const other = await made(MOULDS, 'Vase mould');
          /** A page of the release, with its buttons. */
          const buttonsOf = (surface: string) =>
            run('manager', (view) =>
              Promise.resolve(
                (
                  view.projections.surface.payload as unknown as {
                    surfaces: {
                      surfaceId: string;
                      popupActions?: { revision: PopupRevision }[];
                    }[];
                  }
                ).surfaces
                  .find(({ surfaceId }) => surfaceId === surface)!
                  .popupActions!.map(({ revision }) => revision),
              ),
            );
          const move = (await buttonsOf(`${N}surface.${MOULDS}_detail`)).find(
            ({ label }) => label.text === 'Move to a firing',
          )!;
          const note = (await buttonsOf(`${N}surface.${MOULDS}_list`)).find(
            ({ label }) => label.text === 'Note them',
          )!;
          const pageOf = (company: string = COMPANY) =>
            `/?${new URLSearchParams({ surface: `${N}surface.${MOULDS}_detail`, record: mould, [`${N}parameter.${MOULDS}_get_legal_entity_scope`]: company }).toString()}`;
          const linkTo = (values: Record<string, string>, page = pageOf()) => {
            const link = buttonLink(
              { page, button: move, hiddenFieldIds: [] },
              values,
            );
            assert.ok('href' in link, JSON.stringify(link));
            return link.href;
          };
          const as = async (actor: DemoActor, scripts = true) => {
            const context = await browser.newContext({
              baseURL: app.baseUrl,
              viewport: { width: 390, height: 800 },
              javaScriptEnabled: scripts,
            });
            await context.addCookies([
              { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            return page;
          };
          const page = await as('manager');
          const text = async (of = page) =>
            (await of.locator('main').innerText()).replace(/\s+/gu, ' ');
          /** Everything a press could have changed. */
          const stands = async () => ({
            mould: await world.read(MOULDS, mould),
            other: await world.read(MOULDS, other),
            receipts: (
              await pool.query<{ n: string }>(
                'SELECT count(*) AS n FROM platform.semantic_operation_receipts',
              )
            ).rows[0]!.n,
          });
          const before = await stands();

          await t.test(
            'the form stands filled in; the person reads it, reviews and says yes',
            async () => {
              const answer = await page.goto(linkTo({ to: south }));
              assert.equal(answer!.status(), 200);
              const to = page.locator('[name="ask:to"]');
              assert.equal(await to.inputValue(), south);
              assert.equal(await page.locator('[data-from-link]').count(), 1);
              assert.equal(await page.locator('[data-step-review]').count(), 0);
              await wellDrawn(page, 390);
              // Opened again and again it changes nothing.
              await page.reload();
              assert.deepEqual(await stands(), before);
              await page.getByRole('button', { name: 'Review' }).click();
              await page.locator('[data-step-review]').waitFor();
              // From here on the page is the button's own, without the link.
              assert.ok(!page.url().includes('fill='), page.url());
              assert.match(await text(), /North kiln[^]*South kiln/u);
              assert.deepEqual(await stands(), before);
              await page.locator('[data-step-review] button').click();
              await page.locator('[data-step-done]').first().waitFor();
              const now = await world.read(MOULDS, mould);
              assert.notEqual(now.revision, before.mould.revision);
            },
          );

          await t.test(
            'what is not there, of another type or not asked is left empty and said',
            async () => {
              const said = [];
              for (const id of [randomUUID(), other, 'South kiln']) {
                await page.goto(linkTo({ to: id }));
                assert.equal(
                  await page.locator('[name="ask:to"]').inputValue(),
                  '',
                );
                said.push(await page.locator('[data-link-filled]').innerText());
              }
              assert.equal(new Set(said).size, 1, said.join('\n'));
              // Written by hand, with a step and a yes in it.
              await page.goto(
                `${linkTo({ to: north })}&ask:nothing=1&stepStage=confirm&stepDigest=${'a'.repeat(64)}&stepKey=${randomUUID()}`,
              );
              assert.ok((await text()).includes(LINK_NOT_ASKED));
              assert.equal(
                await page.locator('[name="ask:to"]').inputValue(),
                north,
              );
              await page.goto(
                `${linkTo({})}&ask:to=${'x'.repeat(BUTTON_LINK_LIMIT)}`,
              );
              assert.ok((await text()).includes(LINK_TOO_LONG));
              // An address that starts a button as a scan does, for one that no
              // scan starts, opens the form as well and no review.
              await page.goto(linkTo({ to: north }).replace('fill=', 'start='));
              await page.locator('[data-step-ask]').waitFor();
              assert.equal(await page.locator('[data-step-review]').count(), 0);
              // A button that is not there leaves the page itself.
              await page.goto(`${pageOf()}&fill=${N}action.custom_nothing`);
              assert.ok(!page.url().includes('fill='), page.url());
            },
          );

          /** The list as the person had it: searched, and with the archived. */
          const list = `/?${new URLSearchParams({ surface: `${N}surface.${MOULDS}_list`, [`${N}parameter.${MOULDS}_list_legal_entity_scope`]: COMPANY, q: 'mould', archived: 'yes' }).toString()}`;
          const tickLink = (
            ticked: readonly string[],
            values: Record<string, string> = { [SEEN_ON]: '2026-05-04' },
          ) => {
            const link = buttonLink(
              { page: list, button: note, ticked, hiddenFieldIds: [] },
              values,
            );
            assert.ok('href' in link, JSON.stringify(link));
            return link.href;
          };
          const linkSaid = () =>
            page.locator('[data-link-filled]').first().innerText();
          const read = () =>
            page.getByRole('button', { name: 'Read what will happen' }).click();
          const confirm = () =>
            page.getByRole('button', { name: /^Confirm: Note them/u }).click();
          /** “Back to ...” leads to the plain list, with all else it had. */
          const backToList = async () => {
            await page.getByRole('link', { name: /^Back to /u }).click();
            await page.waitForLoadState('load');
            const { pathname, search } = new URL(page.url());
            assert.equal(pathname + search, list);
            assert.equal(await page.locator('[data-tick-ask]').count(), 0);
            assert.equal(await page.locator('[data-link-filled]').count(), 0);
            await page.locator(`[name="tick_${mould}"]`).first().waitFor();
          };

          /**
           * Everything a person can do with one opening of a link, on a record
           * and over ticked rows by the same clicks: the browser's own Back, the
           * same address in another tab and on another day, another value.
           */
          const oneTurn = async (ticked: boolean, scripts: boolean) => {
            const mine = [
              await made(MOULDS, 'Jug mould', { firing: north }),
              await made(MOULDS, 'Cup mould', { firing: north }),
            ].slice(0, ticked ? 2 : 1);
            const back = async () => {
              for (const recordId of mine) await setTo(recordId, 'first');
            };
            /** Changed by somebody else, in the same way as the button does. */
            const setTo = async (recordId: string, to: 'first' | 'third') => {
              if (ticked) {
                const { revision } = await world.read(MOULDS, recordId);
                const changed = await world.invoke(`${MOULDS}_update`, {
                  recordId,
                  expectedRevision: revision,
                  patch: {
                    [SEEN_ON]: to === 'first' ? '2026-01-01' : '2026-01-03',
                  },
                });
                assert.equal(changed.outcome, 'succeeded');
                return;
              }
              const press = {
                surfaceId: move.surface,
                actionId: move.actionId,
                company: COMPANY,
                recordId,
                rowId: null,
              };
              const answers = { to: to === 'first' ? north : west };
              const done = await run('manager', async (view) => {
                const { stepButtons } = app.runtime;
                const read = await stepButtons.read(view, press, {
                  answers,
                  search: {},
                });
                assert.ok(read?.kind === 'review', JSON.stringify(read));
                return stepButtons.confirm(view, press, answers, {
                  digest: read.digest,
                  proof: read.proof,
                  requestKey: randomUUID(),
                  carry: null,
                });
              });
              assert.equal(done?.kind, 'done', JSON.stringify(done));
            };
            const link = ticked
              ? tickLink(mine)
              : linkTo({ to: south }, pageOf().replace(mould, mine[0]!));
            const plain = ticked ? list : pageOf().replace(mould, mine[0]!);
            const box = ticked ? '[name="once_0"]' : '[name="ask:to"]';
            const [linked, otherValue] = ticked
              ? ['2026-05-04', '2026-06-06']
              : [south, north];
            const form = ticked ? '[data-tick-ask]' : '[data-step-ask]';
            const review = ticked
              ? '[data-confirmation-step]'
              : '[data-step-review]';
            const stand = async () => {
              const { mould: _m, other: _o, ...rest } = await stands();
              void [_m, _o];
              return {
                ...rest,
                mine: await Promise.all(
                  mine.map((one) => world.read(MOULDS, one)),
                ),
              };
            };
            const one = await as('manager', scripts);
            const openForm = async (at: Page, address: string) => {
              await at.goto(address);
              await at.locator(form).waitFor();
              assert.equal(await at.locator(box).inputValue(), linked);
              return at.url();
            };
            const send = (at: Page) =>
              at
                .getByRole('button', {
                  name: ticked ? 'Read what will happen' : 'Review',
                })
                .click();
            const toReview = async (at: Page) => {
              await send(at);
              await at.locator(review).waitFor();
            };
            const yes = async (at: Page) => {
              await (
                ticked
                  ? at.getByRole('button', { name: /^Confirm: Note them/u })
                  : at.locator('[data-step-review] button')
              ).click();
              await at.waitForLoadState('load');
            };
            const doneNow = (at: Page) =>
              ticked
                ? at.getByRole('heading', { name: /^Done: 2 rows/u }).waitFor()
                : at.locator('[data-step-done]').first().waitFor();
            /** It says that it was done, holds no form and leads on. */
            const doneAlready = async (at: Page) => {
              await at.locator('[data-link-anew]').waitFor();
              assert.match(
                await text(at),
                /Nothing was done (?:again|a second)/u,
              );
              assert.equal(await at.locator(form).count(), 0);
              assert.equal(await at.locator(review).count(), 0);
            };
            /** The browser's own Back, until what is looked for stands there. */
            const goBackTo = async (at: Page, what: string) => {
              for (let step = 0; step < 6; step += 1) {
                await at.goBack().catch(() => null);
                if (await at.locator(what).count()) return;
                assert.ok(
                  !(await at.locator(form).count()) || what === form,
                  'a form stands there again',
                );
              }
              assert.fail(`Back finds no ${what}`);
            };

            await one.goto(plain);
            const start = await stand();
            const turn = await openForm(one, link);
            assert.ok(turn.startsWith(app.baseUrl), turn);
            // Opened again as it stands it is the same turn, still to be done.
            await one.reload();
            assert.equal(one.url(), turn);
            // Nothing was done yet: Back finds the form, and it goes on (3c).
            await toReview(one);
            if (ticked)
              assert.match(
                await one.locator('[data-link-rows]').innerText(),
                /The link ticked these 2 rows\./u,
              );
            await goBackTo(one, form);
            assert.equal(one.url(), turn);
            assert.deepEqual(await stand(), start);
            await toReview(one);
            // Changed by somebody else in between: refused, and the same turn
            // goes on.
            await setTo(mine[0]!, 'third');
            if (ticked) await setTo(mine[1]!, 'third');
            const changed = await stand();
            await yes(one);
            assert.equal(await one.locator('[data-step-done]').count(), 0);
            assert.deepEqual(await stand(), changed);
            await goBackTo(one, form);
            assert.equal(one.url(), turn);
            await toReview(one);
            // Two more tabs of the same turn: one at the yes, one at the form.
            const second = await one.context().newPage();
            await openForm(second, turn);
            await toReview(second);
            const third = await one.context().newPage();
            await openForm(third, turn);

            await yes(one);
            await doneNow(one);
            const done = await stand();
            assert.notDeepEqual(done, changed);
            await goBackTo(one, '[data-link-anew]');
            assert.equal(one.url(), turn);
            await doneAlready(one);
            await yes(second);
            await doneAlready(second);
            // Another value under the same turn: not done, and said (3b).
            const other = third.locator(box);
            await (ticked
              ? other.fill(otherValue!)
              : other.selectOption(otherValue!));
            await send(third);
            await doneAlready(third);
            assert.match(
              await text(third),
              /Anything filled in since was not used/u,
            );
            assert.deepEqual(await stand(), done);
            // Put back by somebody else, so that the link has work to do again.
            await back();
            const put = await stand();
            // Another person with that very address has a turn of their own.
            const buyer = await as('buyer', scripts);
            await openForm(buyer, turn);
            await buyer.context().close();
            // Kept as a bookmark and opened on another day (3a).
            await one.goto(turn);
            await doneAlready(one);
            await one.getByRole('link', { name: 'Open the form anew' }).click();
            await one.locator(form).waitFor();
            assert.equal(await one.locator(box).inputValue(), linked);
            assert.notEqual(one.url(), turn);
            assert.deepEqual(await stand(), put);
            // The link itself is a new turn each time, and that is done as well.
            const again = await openForm(one, link);
            assert.notEqual(again, turn);
            const before = await stand();
            await toReview(one);
            await yes(one);
            await doneNow(one);
            assert.notDeepEqual(await stand(), before);
            assert.equal(await one.locator('[data-link-anew]').count(), 0);
            await one.context().close();
          };

          await t.test('over ticked rows', async () => {
            const was = await stands();
            await page.goto(tickLink([mould, other]));
            assert.match(
              await linkSaid(),
              /The link also ticked these 2 rows/u,
            );
            assert.equal(
              await page.getByLabel('Seen on').inputValue(),
              '2026-05-04',
            );
            assert.match(await text(), /2 rows[^]*Bowl mould[^]*Vase mould/u);
            assert.deepEqual(await stands(), was);
            await page
              .getByRole('button', { name: 'Read what will happen' })
              .click();
            await page.locator('[data-confirmation-step]').waitFor();
            assert.deepEqual(await stands(), was);
            await page
              .getByRole('button', { name: /^Confirm: Note them/u })
              .click();
            await page
              .getByRole('heading', { name: /^Done: 2 rows/u })
              .waitFor();
            await backToList();
          });

          for (const scripts of [true, false])
            for (const ticked of [false, true])
              await t.test(
                `${ticked ? 'over ticked rows' : 'on one record'}, ${scripts ? 'with' : 'without'} scripts: one opening of a link does its work once`,
                () => oneTurn(ticked, scripts),
              );

          await t.test(
            'over ticked rows: after a refusal the way back is the plain list as well',
            async () => {
              // Changed by somebody else between the reading and the yes.
              await page.goto(tickLink([mould, other]));
              await read();
              await page.locator('[data-confirmation-step]').waitFor();
              for (const recordId of [mould, other]) {
                const { revision } = await world.read(MOULDS, recordId);
                const changed = await world.invoke(`${MOULDS}_update`, {
                  recordId,
                  expectedRevision: revision,
                  patch: { [SEEN_ON]: '2026-05-05' },
                });
                assert.equal(changed.outcome, 'succeeded');
              }
              const was = await stands();
              await confirm();
              await page
                .getByRole('heading', { name: 'Nothing was done' })
                .first()
                .waitFor();
              assert.deepEqual(await stands(), was);
              await backToList();
              // A value that is missing, then what will happen.
              await page.goto(tickLink([mould], {}));
              assert.match(await linkSaid(), /The link ticked this row\./u);
              assert.doesNotMatch(await linkSaid(), /nothing in it/iu);
              const day = page.getByLabel('Seen on');
              await day.evaluate((box) => {
                box.removeAttribute('required');
              });
              await day.fill('');
              await read();
              await page.locator('[data-field-error]').waitFor();
              await backToList();
              // None of its rows is there.
              await page.goto(tickLink([randomUUID()]));
              assert.match(await text(), /None of the rows of this link/u);
              await backToList();
            },
          );

          await t.test(
            'who may not read the firings learns nothing; who may not change it gets the answer of a press',
            async () => {
              const buyer = await as('buyer');
              const at = await run('buyer', (view) => Promise.resolve(view));
              const give = await rolesOf(
                pool,
                { tenantId: at.tenantId, environmentId: at.environmentId },
                at.principalId,
              );
              await give({ company: null, without: [`${FIRINGS}_read`] });
              const told = [];
              for (const id of [north, randomUUID()]) {
                await buyer.goto(linkTo({ to: id }));
                told.push(await text(buyer));
              }
              assert.equal(told[0], told[1]);
              assert.ok(
                told[0]!.includes(leftEmpty('Which one it should be')),
                told[0],
              );
              assert.doesNotMatch(told[0]!, /(?:North|South) kiln/u);
              await give({ company: null, without: [`${MOULDS}_update`] });
              const pressed = await run('buyer', (view) =>
                app.runtime.stepButtons.read(
                  view,
                  {
                    surfaceId: move.surface,
                    actionId: move.actionId,
                    company: COMPANY,
                    recordId: mould,
                    rowId: null,
                  },
                  null,
                ),
              );
              assert.ok(pressed?.kind === 'refused');
              const answer = await buyer.goto(linkTo({ to: south }));
              assert.equal(answer!.status(), 403);
              assert.ok((await text(buyer)).includes(pressed.sentence));
              assert.equal(await buyer.locator('[data-step-ask]').count(), 0);
              await give({ company: null });
              await buyer.context().close();
            },
          );

          await t.test('from another company there is nothing', async () => {
            const second = randomUUID();
            const company = await world.invoke('legal_entity_create', {
              recordId: second,
              relations: {},
              values: {
                [`${N}field.legal_entity_name`]: 'Second pottery',
                [`${N}field.legal_entity_code`]: 'POTB',
                [`${N}field.legal_entity_is_default`]: false,
                [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
              },
            });
            assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
            const theirs = randomUUID();
            const done = await world.invoke(`${FIRINGS}_create`, {
              recordId: theirs,
              legalEntityId: second,
              values: { [`${N}field.${FIRINGS}_name`]: 'Their kiln' },
              relations: {},
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            // Their firing is no choice here, and is told like one that is not.
            await page.goto(linkTo({ to: theirs }));
            assert.ok(
              (await text()).includes(leftEmpty('Which one it should be')),
            );
            assert.doesNotMatch(await text(), /Their kiln/u);
            // Neither is a row of theirs, which is told like one that is not.
            const mine = await world.invoke(`${MOULDS}_create`, {
              recordId: randomUUID(),
              legalEntityId: second,
              values: { [`${N}field.${MOULDS}_name`]: 'Their mould' },
              relations: {},
            });
            assert.equal(mine.outcome, 'succeeded', JSON.stringify(mine));
            const told = [];
            for (const id of [mine.readBack!.recordId, randomUUID()]) {
              await page.goto(tickLink([mould, id], {}));
              told.push(await linkSaid());
              assert.doesNotMatch(await text(), /Their mould/u);
            }
            assert.equal(told[0], told[1]);
            assert.match(told[0]!, /The link ticked this row\./u);
            assert.ok(told[0]!.includes(leftEmpty('Ticked rows')), told[0]);
            // And our record is not there on their page.
            for (const elsewhere of [second, randomUUID()]) {
              await page.goto(linkTo({ to: theirs }, pageOf(elsewhere)));
              assert.equal(await page.locator('[data-step-ask]').count(), 0);
              assert.doesNotMatch(await text(), /Bowl mould|Their kiln/u);
            }
          });
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
