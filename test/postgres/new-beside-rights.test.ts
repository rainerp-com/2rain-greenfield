// postgres-suite: postgres-826 (estimate 60 s)
/**
 * NEW-BESIDE-1: who is offered "+ New" beside a link, and what the server
 * answers whoever asks all the same. Made-up types: glazes, batches, slips
 * with lines, and kilns whose first use a person has to approve.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  besideButton,
  besideOffer,
  besideSurface,
  loadBeside,
  readBesideNew,
} from '../../apps/web/src/new-beside.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  BATCHES,
  beside,
  DRYINGS,
  entity,
  GLAZES,
  N,
  newBesideDesign,
  SLIPS,
} from '../helpers/new-beside-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const KILNS = 'custom_kilns';
const link = (from: string, name: string) => `${N}relation.${from}_${name}`;
const DESIGN = newBesideDesign([
  {
    kind: 'addRecordType',
    label: 'Kilns',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Power', type: 'text' },
      { label: 'First fired', type: 'date' },
      { label: 'Mark', type: 'text' },
    ],
  },
  // A rule that needs a field the company did not tick for the small form.
  (authored: object) =>
    literalValidationDraft(
      customizationTargets(
        normalizeApplicationPackage(
          structuredClone(authored) as never,
        ) as never,
      ).validationTargets!.find(({ entityId }) => entityId === entity(KILNS))!,
      {
        fieldId: `${N}field.${KILNS}_power`,
        check: 'required',
        limit: '',
        message: 'Say how it is heated.',
      },
    ),
  // Left blank, a remark starts as where the glaze is kept.
  {
    kind: 'declareStartingValue',
    entity: entity(BATCHES),
    fieldId: `${N}field.${BATCHES}_remark`,
    from: `${link(BATCHES, 'glaze')} ${N}field.${GLAZES}_kept_where`,
  },
  {
    kind: 'declareLifecycle',
    entity: entity(KILNS),
    initial: 'Noted',
    states: [{ label: 'Noted' }, { label: 'In use' }],
    transitions: [{ label: 'Take into use', from: 'Noted', to: 'In use' }],
  },
  { kind: 'requireApproval', entity: entity(KILNS), action: 'Take into use' },
  ...[KILNS, SLIPS].map((target) => ({
    kind: 'addLink',
    entity: entity(DRYINGS),
    target: entity(target),
    label: target === KILNS ? 'Kiln' : 'Slip',
  })),
  // Glazes at two of their three links; the others wherever they are linked.
  beside({
    where: 'chosen',
    at: [link(BATCHES, 'glaze'), link(`${SLIPS}_lines`, 'glaze')],
  }),
  beside({
    entity: entity(KILNS),
    asks: [`${N}field.${KILNS}_first_fired`],
  }),
  beside({ entity: entity(SLIPS), asks: [] }),
  // Nobody holds this role; the mark of a kiln is kept from it.
  (authored: { permissions: readonly { permissionId: string }[] }) => ({
    kind: 'saveStaffRole',
    role: {
      roleKey: 'helper',
      label: 'Helper',
      applicationPermissions: authored.permissions
        .map(({ permissionId }) => permissionId)
        .filter((id) => id.includes(':permission.custom_')),
    },
  }),
  {
    kind: 'declareRoleReads',
    roleKey: 'helper',
    entity: entity(KILNS),
    hiddenFields: [`${N}field.${KILNS}_mark`],
  },
]);

const plain = (html: string) =>
  html
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');
/** The first form of a page, as a browser would send it untouched. */
const sent = (html: string): Record<string, string> => {
  const form = /<form id="surface-record-form"[^]*?<\/form>/u.exec(html)?.[0];
  assert.ok(form, html.slice(0, 2000));
  return Object.fromEntries(
    [...form.matchAll(/<input\b[^>]*>/gu)].flatMap(([input]) => {
      const name = /\bname="([^"]*)"/u.exec(input)?.[1];
      return name
        ? [[name, plain(/\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '')]]
        : [];
    }),
  );
};

test('who may add one, in which company, and at which link', async (t) => {
  await withEphemeralPostgres(
    'new-beside-rights',
    async ({ connection: c, pool }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const app = await startComposedApplication({
        compiledApplication: installableRelease(DESIGN),
        databaseUrl,
        port: 0,
        tenantSlug: 'new-beside-rights',
      });
      try {
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const second: string = randomUUID();
        const company = await world.invoke('legal_entity_create', {
          recordId: second,
          relations: {},
          values: {
            [`${N}field.legal_entity_name`]: 'Second company',
            [`${N}field.legal_entity_code`]: 'SECOND',
            [`${N}field.legal_entity_is_default`]: false,
            [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
          },
        });
        assert.equal(company.outcome, 'succeeded');
        const other = worldOver(
          app.runtime,
          String(c.database),
          databaseUrl,
          undefined,
          second,
        );
        const headers = { cookie: 'northstar-demo-actor=manager' };
        const address = (of: string, at: string = COMPANY) =>
          `/?surface=${N}surface.${of}_form&${N}parameter.${of}_get_legal_entity_scope=${at}`;
        const small = (of: string, at: string, inCompany: string = COMPANY) =>
          `${address(of, inCompany)}&beside=${at}`;
        const get = async (path: string) => {
          const answer = await fetch(new URL(path, app.baseUrl), { headers });
          return {
            status: answer.status,
            html: await answer.text(),
            policy: answer.headers.get('content-security-policy') ?? '',
          };
        };
        const post = async (
          path: string,
          fields: Record<string, string>,
          origin = app.baseUrl,
        ) => {
          const answer = await fetch(new URL(path, app.baseUrl), {
            method: 'POST',
            redirect: 'manual',
            headers: {
              ...headers,
              origin: new URL(origin).origin,
              'content-type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams(fields).toString(),
          });
          return { status: answer.status, html: await answer.text() };
        };
        /** Presses "+ New" at a link: one opening, its form as it is sent. */
        const opening = async (path: string) => {
          const { html } = await get(path);
          const [, action] =
            /<form id="surface-record-form" method="post" action="([^"]*)"/u.exec(
              html,
            ) ?? [];
          assert.match(action ?? '', /fillTurn=/u);
          const at = plain(action!);
          return {
            html,
            at,
            save: (fields: Record<string, string>, form = sent(html)) =>
              post(at, { ...form, ...fields }),
          };
        };
        const NAME = (of: string) => `value:${N}field.${of}_name`;
        const names = async (of: string, at = world) =>
          (await at.list(`${N}query.${of}_list`))
            .map((one) => String(one.values[`${N}field.${of}_name`]))
            .sort();
        const offers = (html: string) =>
          [...html.matchAll(/data-beside-for="([^"]*)"/gu)].map(
            ([, name]) => name,
          );
        const glazeAt = `relation:${link(BATCHES, 'glaze')}`;

        await t.test('offered at the ticked links only', async () => {
          assert.deepEqual(offers((await get(address(BATCHES))).html), [
            glazeAt,
          ]);
          assert.deepEqual(offers((await get(address(DRYINGS))).html).sort(), [
            `relation:${link(DRYINGS, 'kiln')}`,
            `relation:${link(DRYINGS, 'slip')}`,
          ]);
          // Whoever asks for the small form at another link is told no.
          const no = await get(small(GLAZES, link(DRYINGS, 'glaze')));
          assert.equal(no.status, 422);
          assert.match(
            no.html,
            /“Glazes” can no longer be added from this form. Nothing was saved./u,
          );
          const open = await opening(small(GLAZES, link(BATCHES, 'glaze')));
          const saved = await post(
            open.at.replace(
              /&beside=[^&]*/u,
              `&beside=${link(DRYINGS, 'glaze')}`,
            ),
            { ...sent(open.html), [NAME(GLAZES)]: 'Past the design' },
          );
          assert.equal(saved.status, 422);
          assert.deepEqual(await names(GLAZES), []);
        });

        await t.test(
          'only a small form stands in a frame, and only in ours',
          async () => {
            const first = await get(address(BATCHES));
            assert.match(first.policy, /frame-ancestors 'none'/u);
            assert.match(first.policy, /frame-src 'self'/u);
            const open = await get(small(GLAZES, link(BATCHES, 'glaze')));
            assert.equal(open.status, 200);
            assert.match(open.policy, /frame-ancestors 'self'/u);
            assert.doesNotMatch(open.policy, /frame-ancestors 'none'/u);
            // The type's own page is as it was.
            assert.match(
              (await get(address(GLAZES))).policy,
              /frame-ancestors 'none'/u,
            );
          },
        );

        await t.test('the same form sent twice makes one', async () => {
          const { save } = await opening(small(GLAZES, link(BATCHES, 'glaze')));
          const form = { [NAME(GLAZES)]: 'Copper red' };
          const [one, two] = await Promise.all([save(form), save(form)]);
          for (const answer of [one, two])
            assert.match(answer.html, /data-beside-made/u);
          assert.deepEqual(await names(GLAZES), ['Copper red']);
        });

        await t.test(
          'Back and Save with something else in it: one record, and it can be used',
          async () => {
            for (const [of, at] of [
              [GLAZES, link(BATCHES, 'glaze')],
              // Saved step by step with its lines: no name is asked about.
              [SLIPS, link(DRYINGS, 'slip')],
            ] as const) {
              const before = await names(of);
              const { save, html } = await opening(small(of, at));
              // Refused first: the opening is the same one.
              const refused = await save({ [NAME(of)]: '' });
              assert.equal(refused.status, 422);
              assert.equal(sent(refused.html).recordId, sent(html).recordId);
              const made = await save({ [NAME(of)]: `First of ${of}` });
              assert.match(made.html, /data-beside-made/u);
              const again = await save({ [NAME(of)]: `Second of ${of}` });
              assert.equal(again.status, 409);
              assert.match(
                plain(again.html),
                new RegExp(`“First of ${of}” was saved already`, 'u'),
              );
              const [, use] =
                /name="besideUse" value="([^"]*)"/u.exec(again.html) ?? [];
              const used = await save({ besideUse: use! });
              assert.match(used.html, new RegExp(`data-record="${use!}"`, 'u'));
              assert.deepEqual(
                await names(of),
                [...before, `First of ${of}`].sort(),
              );
              // Another ID or key that is sent counts for nothing.
              const { save: forged } = await opening(small(of, at));
              const one = await forged({
                [NAME(of)]: `Third of ${of}`,
                recordId: use!,
                idempotencyKey: randomUUID(),
              });
              assert.match(one.html, /data-beside-made/u);
              assert.doesNotMatch(one.html, new RegExp(use!, 'u'));
            }
          },
        );

        await t.test(
          'a type with an approval says that the new one waits; one with lines is made without them',
          async () => {
            const at = small(KILNS, link(DRYINGS, 'kiln'));
            const kiln = await opening(at);
            assert.doesNotMatch(kiln.html, /Power/u);
            // Refused by a rule: the field it names is asked now, with the
            // rule's own words and what was typed.
            const refused = await kiln.save({ [NAME(KILNS)]: 'North kiln' });
            assert.equal(refused.status, 422);
            assert.match(refused.html, /Say how it is heated/u);
            assert.match(refused.html, /Power/u);
            assert.equal(sent(refused.html)[NAME(KILNS)], 'North kiln');
            const made = await kiln.save(
              { [`value:${N}field.${KILNS}_power`]: 'Gas' },
              sent(refused.html),
            );
            assert.match(
              plain(made.html),
              /“North kiln” was added. It is “Noted” and still waits for a yes before “Take into use”./u,
            );
            const slip = small(SLIPS, link(DRYINGS, 'slip'));
            const done = await (
              await opening(slip)
            ).save({ [NAME(SLIPS)]: 'White slip' });
            assert.match(plain(done.html), /“White slip” was added.</u);
            assert.ok((await names(SLIPS)).includes('White slip'));
          },
        );

        await t.test(
          'the first form is carried along by its own page alone',
          async () => {
            const first = await get(address(BATCHES));
            const [, opens] =
              /name="besideNew" value="([^"]*)"/u.exec(first.html) ?? [];
            const typed = {
              ...sent(first.html),
              [NAME(BATCHES)]: 'Monday batch',
              [`leaveEmpty:${N}field.${BATCHES}_remark`]: 'yes',
              besideNew: plain(opens!),
            };
            const elsewhere = await post(
              address(BATCHES),
              typed,
              'https://elsewhere.example',
            );
            assert.notEqual(elsewhere.status, 200);
            for (const besideNew of [
              'no',
              JSON.stringify({ href: '//elsewhere.example/?beside=x' }),
              JSON.stringify({
                ...(JSON.parse(plain(opens!)) as object),
                href: 'https://elsewhere.example/?beside=x',
              }),
            ])
              assert.equal(
                (await post(address(BATCHES), { ...typed, besideNew })).status,
                400,
              );
            const open = await post(address(BATCHES), typed);
            const kept = sent(open.html);
            assert.ok(kept.besideKept);
            const [, action] =
              /<form id="surface-record-form" method="post" action="([^"]*)"/u.exec(
                open.html,
              ) ?? [];
            const back = await post(plain(action!), {
              ...kept,
              besideCancel: 'yes',
            });
            assert.equal(back.status, 200);
            assert.equal(sent(back.html)[NAME(BATCHES)], 'Monday batch');
            // What was left empty on purpose is still so.
            assert.match(
              back.html,
              /name="leaveEmpty:[^"]*_remark" value="yes" checked/u,
            );
            // A form that does not know how to come back does nothing.
            const pressed = await post(address(BATCHES), {
              ...sent(back.html),
              besideBack: 'yes',
              stepButton: 'x',
              stepStage: 'confirm',
            });
            assert.equal(pressed.status, 400);
            assert.deepEqual(await names(BATCHES), [], 'coming back saved it');
          },
        );

        /** Presses "+ New" on a form without a script: the small form as it is
         * sent, and where to, with the first form carried along. */
        const carried = async (
          of: string,
          at: string,
          typed: Record<string, string>,
        ) => {
          const first = await get(address(of));
          const opens = [
            ...first.html.matchAll(/name="besideNew" value="([^"]*)"/gu),
          ]
            .map(([, one]) => plain(one!))
            .find((one) => one.includes(encodeURIComponent(at)));
          assert.ok(opens, 'no such “+ New”');
          const press = { ...sent(first.html), ...typed, besideNew: opens };
          const { html } = await post(address(of), press);
          const [, action] =
            /<form id="surface-record-form" method="post" action="([^"]*)"/u.exec(
              html,
            ) ?? [];
          return { press, to: plain(action ?? ''), form: sent(html) };
        };
        /** Presses the way back a page shows, as a browser would. */
        const wayBack = async (html: string) => {
          const form = [
            ...html.matchAll(
              /<form [^>]*?action="([^"]*)"[^>]*>([^]*?)<\/form>/gu,
            ),
          ].find(
            ([whole]) =>
              whole.includes('name="besideCancel"') ||
              // The small form's own Cancel stands above it.
              (whole.includes('id="surface-record-form"') &&
                /form="surface-record-form"[^>]*name="besideCancel"/u.test(
                  html,
                )),
          );
          assert.ok(form, 'no way back');
          const fields = Object.fromEntries(
            [
              ...form[2]!.matchAll(
                /<input type="hidden" name="([^"]*)" value="([^"]*)"/gu,
              ),
            ].map(([, name, value]) => [plain(name!), plain(value!)]),
          );
          return post(plain(form[1]!), { ...fields, besideCancel: 'yes' });
        };

        await t.test(
          'a date far away: Cancel leads back to the first form with what was typed',
          async () => {
            const { to, form } = await carried(DRYINGS, link(DRYINGS, 'kiln'), {
              [NAME(DRYINGS)]: 'Slow drying',
            });
            const asked = await post(to, {
              ...form,
              [NAME(KILNS)]: 'Far kiln',
              [`value:${N}field.${KILNS}_power`]: 'Wood',
              [`empty:${N}field.${KILNS}_power`]: 'nothing',
              [`value:${N}field.${KILNS}_first_fired`]: '2098-05-01',
            });
            assert.match(asked.html, /data-confirmation-step="farDates"/u);
            const back = await wayBack(asked.html);
            assert.equal(back.status, 200);
            assert.equal(sent(back.html)[NAME(DRYINGS)], 'Slow drying');
            assert.ok(!(await names(KILNS)).includes('Far kiln'));
            assert.deepEqual(await names(DRYINGS), []);
          },
        );

        await t.test(
          'no longer offered at that link: the way back holds what was typed',
          async () => {
            const { press, to, form } = await carried(
              BATCHES,
              link(BATCHES, 'glaze'),
              { [NAME(BATCHES)]: 'Kept batch' },
            );
            const elsewhere = (text: string) =>
              text.replace(
                encodeURIComponent(link(BATCHES, 'glaze')),
                encodeURIComponent(link(DRYINGS, 'glaze')),
              );
            const stopped = [
              // When the small form is saved, and when it is opened.
              await post(elsewhere(to), {
                ...form,
                [NAME(GLAZES)]: 'Too late',
              }),
              await post(address(BATCHES), {
                ...press,
                besideNew: elsewhere(press.besideNew),
              }),
            ];
            for (const { status, html } of stopped) {
              assert.equal(status, 422);
              assert.match(html, /can no longer be added from this form/u);
              const back = await wayBack(html);
              assert.equal(back.status, 200);
              assert.equal(sent(back.html)[NAME(BATCHES)], 'Kept batch');
            }
            assert.ok(!(await names(GLAZES)).includes('Too late'));
            assert.deepEqual(await names(BATCHES), []);
          },
        );

        await t.test(
          'search words never go into a name that is private, nor into an address',
          async () => {
            // Customize does not hide a name from a role today, only another
            // field: a type that would be called by that one shows the rule.
            for (const [name, words] of [
              [`${N}field.${KILNS}_name`, 'Cobalt'],
              [`${N}field.${KILNS}_mark`, undefined],
            ] as const)
              await app.runtime.entry.run({ headers }, async (view) => {
                const { surfaces } = readCompiledSurfaceManifest(view);
                const may = () => Promise.resolve('eligible' as const);
                await loadBeside(
                  view,
                  surfaces,
                  {
                    operationGateway: { previewTaskEligibility: may },
                    queryGateway: { previewEligibility: may },
                  },
                  COMPANY,
                  () => name,
                );
                const offer = besideOffer(
                  view,
                  entity(KILNS),
                  link(DRYINGS, 'kiln'),
                );
                assert.ok(offer);
                const button = besideButton(offer, 'box', {
                  chosen: {},
                  cancelled: {},
                  search: 'find',
                });
                assert.equal(
                  button.includes('data-beside-search='),
                  words !== undefined,
                );
                const [, opens] = /name="besideNew" value="([^"]*)"/u.exec(
                  button,
                )!;
                const { href } = readBesideNew(
                  { besideNew: plain(opens!), find: 'Cobalt' },
                  address(DRYINGS),
                )!;
                assert.equal(href.includes('Cobalt'), words !== undefined);
                // Nor when somebody writes such an address by hand.
                const url = new URL(href, app.baseUrl);
                url.searchParams.set('besideName', 'Cobalt');
                const small = besideSurface(
                  view,
                  surfaces.find(
                    ({ surfaceId }) =>
                      surfaceId === `${N}surface.${KILNS}_form`,
                  )!,
                  url,
                  {
                    also: new Set([name]),
                    kept: null,
                    whole: false,
                    surfaces,
                    nameFieldId: name,
                  },
                );
                assert.equal(small!.beside!.starts[name], words);
              });
          },
        );

        await t.test('the second company sees and gets nothing', async () => {
          const at = small(GLAZES, link(BATCHES, 'glaze'), second);
          await (await opening(at)).save({ [NAME(GLAZES)]: 'Their glaze' });
          assert.deepEqual(await names(GLAZES, other), ['Their glaze']);
          assert.ok(!(await names(GLAZES)).includes('Their glaze'));
          assert.doesNotMatch(
            (await get(address(BATCHES))).html,
            /Their glaze/u,
          );
          // Nor is one of theirs taken here, or told to be there.
          const [theirs] = await other.list(`${N}query.${GLAZES}_list`);
          const here = small(GLAZES, link(BATCHES, 'glaze'));
          const use = await (
            await opening(here)
          ).save({ besideUse: theirs!.recordId });
          assert.equal(use.status, 422);
          assert.doesNotMatch(use.html, /Their glaze/u);
          const same = await (
            await opening(here)
          ).save({ [NAME(GLAZES)]: 'Their glaze' });
          assert.match(same.html, /data-beside-made/u);
        });

        await t.test(
          'who may not add one reads the page as it was',
          async () => {
            const { principalId } = await app.runtime.entry.run(
              { headers },
              (view) => Promise.resolve(view),
            );
            const people = await rolesOf(
              pool,
              app.runtime.identity,
              principalId,
            );
            const before = await names(GLAZES);
            const { save } = await opening(
              small(GLAZES, link(BATCHES, 'glaze')),
            );
            const form = { [NAME(GLAZES)]: 'Past the right' };
            const first = await carried(BATCHES, link(BATCHES, 'glaze'), {
              [NAME(BATCHES)]: 'Still typed',
            });
            await people({ company: null, without: [`${GLAZES}_create`] });
            const page = await get(address(BATCHES));
            assert.equal(page.status, 200);
            assert.deepEqual(offers(page.html), []);
            assert.deepEqual(offers((await get(address(SLIPS))).html), []);
            assert.equal((await save(form)).status, 403);
            // Taken away meanwhile: at Save and at the press itself the page
            // leads back to the first form, and the new one is not made.
            for (const refused of [
              await post(first.to, { ...first.form, ...form }),
              await post(address(BATCHES), first.press),
            ]) {
              const back = await wayBack(refused.html);
              assert.equal(back.status, 200);
              assert.equal(sent(back.html)[NAME(BATCHES)], 'Still typed');
              assert.deepEqual(offers(back.html), []);
            }
            assert.deepEqual(await names(GLAZES), before);

            // Who may add one and see none could not choose it: not offered,
            // and nothing tells them what is there.
            await people({ company: null, without: [`${GLAZES}_read`] });
            assert.deepEqual(offers((await get(address(BATCHES))).html), []);
            const blind = await get(small(GLAZES, link(BATCHES, 'glaze')));
            assert.doesNotMatch(
              blind.html,
              /<form id="surface-record-form"|Copper red/u,
            );

            // The right in one company is none in the other.
            await people(
              { company: null, without: [`${GLAZES}_create`] },
              { company: second },
            );
            assert.deepEqual(offers((await get(address(BATCHES))).html), []);
            assert.deepEqual(
              offers((await get(address(BATCHES, second))).html),
              [glazeAt],
            );
            assert.equal((await save(form)).status, 403);
            assert.deepEqual(await names(GLAZES), before);
          },
        );
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
