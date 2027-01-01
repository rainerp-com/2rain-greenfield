// postgres-suite: postgres-894 (estimate 90 s)
/**
 * STAR-1 on PostgreSQL: a form is marked by what its save really asks. Ten forms
 * of a made-up company: where the page says that a box has to be filled in, the
 * save is refused without it and goes with it; where it says nothing, nothing is
 * refused for it. Test cases only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import { FORM_STEPS, FORMS, WORDS } from '../helpers/form-musts-design.js';
import { clicksAt } from '../helpers/own-button-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { N } from '../helpers/proof-names.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';

const HEADERS = { cookie: 'northstar-demo-actor=manager' };
const PICTURES = process.env.FORM_PICTURES;

/** A form as somebody reads it: a line for each box, with its marks. */
export function picture(html: string): string {
  const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
  const words = (part: string) =>
    part
      .replace(/<(script|style|template)[\s\S]*?<\/\1>/gu, '')
      .replace(/<[^>]+>/gu, ' ')
      .replace(/&quot;/gu, '"')
      .replace(/\s+/gu, ' ')
      .trim();
  const needs =
    /<div class="notice"[^>]*data-form-needs>([\s\S]*?)<\/div>/u.exec(main);
  const legend = /<p class="form-legend"[^>]*>/u.exec(main)?.[0];
  const boxes = main.split(/(?=<div[^>]*class="form-field[ "])/u).slice(1);
  return [
    ...(needs ? [`! ${words(needs[1]!)}`] : []),
    ...boxes.map((part) => {
      const open = /^<div[^>]*>/u.exec(part)![0];
      const label = /<label><span>([^<]*)/u.exec(part)?.[1] ?? '';
      const mark = /form-field__required"[^>]*>/u.exec(part)?.[0];
      const why = [
        ...part.matchAll(
          /<p[^>]*data-(?:field-hint|box-why|field-error)(?![^>]*hidden)[^>]*>([\s\S]*?)<\/p>/gu,
        ),
      ].map(([, said]) => words(said!));
      return `${/ data-box-unused/u.test(open) ? '(not shown) ' : ''}${words(label)}${mark && !mark.includes(' hidden>') ? ' *' : ''}${/<select|<input(?! type="hidden")|<textarea/u.test(part) ? (/ (?:aria-)?required/u.test(part.replace(/data-[a-z-]+="[^"]*"/gu, '').replace(mark ?? ' ', '')) ? ' [said aloud: required]' : '') : ''}${why.length ? ` — ${why.join(' ')}` : ''}`;
    }),
    ...(legend && !legend.includes('hidden') ? ['* Required'] : []),
  ].join('\n');
}

test(
  'a form is marked by what its save asks',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'form-musts',
      async ({ connection: c, pool }) => {
        const made = composeSteps(FORM_STEPS);
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'form-musts',
          compiledApplication: initialOf(made).compiled,
          port: 0,
        });
        const world = worldOver(app.runtime, String(c.database));
        const at = (kind: string, local: string) =>
          `${N}${kind}.custom_${local}`;
        const href = (local: string, record?: string) => {
          const url = new URL('/', app.baseUrl);
          url.searchParams.set('surface', at('surface', `${local}_form`));
          url.searchParams.set(
            `${N}parameter.custom_${local}_get_legal_entity_scope`,
            COMPANY,
          );
          if (record) url.searchParams.set('record', record);
          return url.href;
        };
        const page = async (local: string, record?: string) => {
          const response = await fetch(href(local, record), {
            headers: HEADERS,
          });
          const html = await response.text();
          assert.equal(response.status, 200, `${local}: ${html.slice(-1500)}`);
          return html;
        };
        const save = async (
          local: string,
          values: Record<string, string | boolean> = {},
          links: Record<string, string> = {},
        ) => {
          const recordId = randomUUID();
          const said = await outcome(
            world.invoke(`custom_${local}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: Object.fromEntries(
                Object.entries({ name: 'A name', ...values }).map(([k, v]) => [
                  at('field', `${local}_${k}`),
                  v,
                ]),
              ),
              relations: Object.fromEntries(
                Object.entries(links).map(([k, v]) => [
                  at('relation', `${local}_${k}`),
                  v,
                ]),
              ),
            }),
          );
          return { recordId, said };
        };
        const goes = async (...of: Parameters<typeof save>) => {
          const { recordId, said } = await save(...of);
          assert.equal(said, 'succeeded', JSON.stringify(of));
          return recordId;
        };
        const refused = async (why: RegExp, ...of: Parameters<typeof save>) =>
          assert.match(String((await save(...of)).said), why);
        const edit = async (
          local: string,
          recordId: string,
          patch: Record<string, string | null>,
        ) =>
          outcome(
            world.invoke(`custom_${local}_update`, {
              recordId,
              expectedRevision: (await world.read(`custom_${local}`, recordId))
                .revision,
              patch: Object.fromEntries(
                Object.entries(patch).map(([k, v]) => [
                  at('field', `${local}_${k}`),
                  v,
                ]),
              ),
            } as never),
          );
        const FOR = (answer: string) => `${N}option.custom_visit_for_${answer}`;
        try {
          const pictures = new Map<string, string>();
          for (const local of FORMS) {
            const html = await page(local);
            pictures.set(local, picture(html));
            if (PICTURES) {
              mkdirSync(PICTURES, { recursive: true });
              writeFileSync(`${PICTURES}/${local}.html`, html);
              writeFileSync(`${PICTURES}/${local}.txt`, pictures.get(local)!);
            }
          }
          t.diagnostic(
            [...pictures].map(([of, p]) => `--- ${of}\n${p}`).join('\n'),
          );

          await t.test('what each save asks, pressed', async () => {
            const permit = await goes('permit');
            const keeper = await goes('keeper');
            await refused(/names the keeper/u, 'visit', { for: FOR('keeper') });
            await goes('visit', { for: FOR('keeper') }, { keeper });
            await refused(
              /names no keeper/u,
              'visit',
              { for: FOR('nobody') },
              { keeper },
            );
            await goes('visit', { for: FOR('nobody') });
            await goes('visit', { for: FOR('press') });
            await goes('visit');
            await refused(/says why/u, 'oil_order', { barrels: '101' });
            await goes('oil_order', { barrels: '100' });
            await goes('oil_order', { barrels: '101', reason: 'Winter' });
            await refused(/a phone number or/u, 'contact');
            await goes('contact', { mail: 'a@example.test' });
            await refused(/REQUIRED_FIELD_MISSING/u, 'lamp');
            await goes('lamp', {
              glass: `${N}option.custom_lamp_glass_clear`,
            });
            await refused(/REQUIRED/u, 'voyage');
            await goes('voyage', {}, { permit });
            await refused(/Wick length/u, 'wick');
            await goes('wick', { hours: '3' });
            // The program that fills in what is empty asks only there.
            await goes('rope', { length: '3' });
            await refused(/Rope length/u, 'rope');
          });

          await t.test(
            'a saved record that nobody touched is saved',
            async () => {
              const wick = await goes('wick', { hours: '3' });
              const rope = await goes('rope', { length: '3' });
              assert.equal(
                await edit('rope', rope, { name: 'Other' }),
                'succeeded',
              );
              assert.match(
                String(await edit('wick', wick, { hours: null })),
                /Wick length/u,
              );
              const order = await goes('oil_order', { barrels: '100' });
              await pool.query(
                `UPDATE north_star_module.${physicalNameFor('table', at('entity', 'oil_order'))}
                SET ${physicalNameFor('column', at('field', 'oil_order_barrels'))} = 500 WHERE record_id = $1`,
                [order],
              );
              // Nobody touched what the check reads: it is saved as it stands, and
              // the form, which sends its boxes along, marks nothing either.
              const stands = picture(await page('oil_order', order));
              assert.match(stands, /^Reason(?! \*)/mu);
              const html = await page('oil_order', order);
              const sent = new URLSearchParams(
                [
                  ...html.matchAll(
                    /<(?:input|select)[^>]*\bname="([^"]+)"[^>]*>/gu,
                  ),
                ]
                  .filter(([tag]) => !/type="file"/u.test(tag))
                  .map(([tag, name]): [string, string] => [
                    name!,
                    /\bvalue="([^"]*)"/u.exec(tag)?.[1] ?? '',
                  ])
                  .filter(([name]) =>
                    /^(?:value|empty|operation|idem|record|expected)/u.test(
                      name,
                    ),
                  ),
              );
              sent.set(`value:${at('field', 'oil_order_name')}`, 'Third');
              const saved = await fetch(href('oil_order', order), {
                method: 'POST',
                headers: {
                  ...HEADERS,
                  'content-type': 'application/x-www-form-urlencoded',
                },
                body: sent,
                redirect: 'manual',
              });
              assert.equal(saved.status, 200);
              const after = (await world.read(
                'custom_oil_order',
                order,
              )) as unknown as { values: Record<string, unknown> };
              assert.equal(
                after.values[at('field', 'oil_order_name')],
                'Third',
                picture(await saved.text()),
              );
            },
          );

          await t.test('marked the moment the answer is given', async () => {
            const clicks = await clicksAt(app.baseUrl);
            const { page: tab } = clicks;
            try {
              let sent = 0;
              tab.on('request', (one) => {
                if (one.isNavigationRequest() && one.method() === 'POST')
                  sent += 1;
              });
              const box = (kind: string, local: string) =>
                tab.locator(
                  `[name="${kind === 'relation' ? 'relation' : 'value'}:${at(kind, local)}"]`,
                );
              const holder = (kind: string, local: string) =>
                tab.locator('.form-field', { has: box(kind, local) });
              const marked = async (kind: string, local: string) => {
                const star = await holder(kind, local)
                  .locator('.form-field__required')
                  .isVisible();
                const said = await box(kind, local).evaluate(
                  (one) =>
                    one.hasAttribute('required') ||
                    one.getAttribute('aria-required') === 'true',
                );
                assert.equal(star, said, `${local}: seen and heard alike`);
                return star;
              };
              await tab.goto(href('visit'));
              await box('field', 'visit_name').fill('A name');
              assert.equal(await marked('relation', 'visit_keeper'), false);
              await box('field', 'visit_for').selectOption(FOR('keeper'));
              assert.equal(await marked('relation', 'visit_keeper'), true);
              await tab.getByRole('button', { name: 'Save' }).first().click();
              await tab.locator('[data-form-error-summary]').waitFor();
              assert.equal(sent, 0, 'nothing was sent');
              assert.match(
                await holder('relation', 'visit_keeper')
                  .locator('[data-field-error]')
                  .innerText(),
                new RegExp(WORDS.keeper, 'u'),
              );
              if (PICTURES)
                await tab.screenshot({ path: `${PICTURES}/refused.png` });
              await box('field', 'visit_for').selectOption(FOR('nobody'));
              assert.equal(
                await holder('relation', 'visit_keeper').isVisible(),
                false,
                'nothing is taken there',
              );
              assert.equal(
                await tab.locator('[data-form-error-summary]').count(),
                0,
                'the summary no longer points at the hidden box',
              );
              assert.equal(
                await box('relation', 'visit_keeper').getAttribute(
                  'aria-invalid',
                ),
                null,
              );
              await box('field', 'visit_for').selectOption(FOR('press'));
              assert.equal(await marked('relation', 'visit_keeper'), false);
              const first = await box('relation', 'visit_keeper')
                .locator('option')
                .nth(1)
                .getAttribute('value');
              await box('relation', 'visit_keeper').selectOption(first!);
              await box('field', 'visit_for').selectOption(FOR('nobody'));
              assert.equal(
                await holder('relation', 'visit_keeper').isVisible(),
                true,
                'what is filled in stays there to read',
              );
              await box('field', 'visit_for').selectOption(FOR('keeper'));
              await Promise.all([
                tab.waitForEvent('load'),
                tab.getByRole('button', { name: 'Save' }).first().click(),
              ]);
              assert.equal(
                await tab.locator('[data-form-error-summary]').count(),
                0,
              );
              assert.equal(sent, 1);

              await tab.setViewportSize({ width: 390, height: 844 });
              tab.on('dialog', (one) => void one.accept());
              await tab.goto(href('oil_order'));
              for (const [barrels, must] of [
                ['100', false],
                ['101', true],
                ['99', false],
                ['', false],
                ['100.5', true],
              ] as const) {
                await box('field', 'oil_order_barrels').fill(barrels);
                assert.equal(
                  await marked('field', 'oil_order_reason'),
                  must,
                  `“${barrels}” barrels`,
                );
              }
              assert.ok(
                await tab.evaluate(
                  () =>
                    document.documentElement.scrollWidth <=
                    document.documentElement.clientWidth,
                ),
                'nothing stands out of a phone',
              );
              if (PICTURES)
                await tab.screenshot({ path: `${PICTURES}/phone.png` });
              await tab.goto(href('contact'));
              assert.equal(await marked('field', 'contact_phone'), true);
              await box('field', 'contact_phone').fill('1');
              assert.equal(await marked('field', 'contact_mail'), false);
              // A one-line box cannot represent a saved line break. The
              // stored answer is still there when a different box changes.
              const reason = 'First trip\nSecond trip';
              const order = await goes('oil_order', { barrels: '101', reason });
              await tab.goto(href('oil_order', order));
              const savedReason = holder('field', 'oil_order_reason').locator(
                '[data-unavailable-value-for]',
              );
              assert.ok(await savedReason.isVisible());
              await box('field', 'oil_order_barrels').fill('102');
              assert.ok(await savedReason.isVisible());
              assert.equal(
                await box('field', 'oil_order_reason').evaluate((control) =>
                  control.matches(':invalid'),
                ),
                false,
                'a saved value kept on an edit is not a blank',
              );
              const empty = holder('field', 'oil_order_reason').locator(
                '.form-empty-intent',
              );
              await box('field', 'oil_order_barrels').fill('101');
              await empty.locator('summary').click();
              await empty.locator('select').selectOption('clear');
              assert.equal(
                await box('field', 'oil_order_reason').evaluate((control) =>
                  control.matches(':invalid'),
                ),
                true,
                'clearing that value leaves a blank',
              );
              await empty.locator('select').selectOption('nothing');
              assert.equal(
                await box('field', 'oil_order_reason').evaluate((control) =>
                  control.matches(':invalid'),
                ),
                false,
              );
            } finally {
              await clicks.page.context().browser()!.close();
            }
          });

          await t.test(
            'what stands on another page is said first',
            async () => {
              assert.doesNotMatch(
                pictures.get('tide')!,
                /cannot be saved yet/u,
              );
              await pool.query(
                'ALTER TABLE platform.business_calendar_versions DISABLE TRIGGER USER',
              );
              await pool.query(
                'DELETE FROM platform.business_calendar_versions',
              );
              const lacks = picture(await page('tide'));
              assert.match(
                lacks,
                /cannot be saved yet. “High at” is written by the business calendar of the company\./u,
              );
              await refused(/calendar/iu, 'tide', {
                high_at: {
                  schemaVersion: 'northstar.date-time-value/v1',
                  civil: '2027-01-04T10:00',
                } as never,
              });
              // A form that needs none says nothing of it.
              assert.equal(picture(await page('bell')), pictures.get('bell'));
            },
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
