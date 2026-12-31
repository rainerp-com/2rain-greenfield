// postgres-suite: postgres-924 (estimate 60 s)
/**
 * OUTSIDE-1-C6 on an installed application: staff look at a form for people
 * outside before anybody does, and what somebody outside would read of a record
 * they are making is the same whether a need of the company is met or not, by
 * the reader the action itself is judged by. The record types are made up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { outsideFormStands } from '../../apps/web/src/outside-form-parts.js';
import { outsideDocument } from '../../apps/web/src/outside-page.js';
import {
  bindOutsideForms,
  COMPANY_LOOKS,
  outsideAsks,
} from '../../packages/canonical-model/src/outside-form.js';
import {
  act,
  asks,
  askZibbet,
  companyRelease,
  companyWith,
  field,
  filled,
  formOf,
  link,
  pageOfForm,
} from '../helpers/outside-form-design.js';
import { COMPANY, roleReadsWorldOf } from '../helpers/role-reads-world.js';

const TITLE = 'Ask for a gadget';
const STEP = act('zibbet_action_take_it_on');
const CHANGES = [
  asks(filled('note')),
  asks({
    kind: 'linkedHereIn',
    link: link('plonk_zibbet'),
    states: ['Agreed'],
  }),
  askZibbet({ step: STEP }),
  pageOfForm(TITLE, ['form', 'dates', 'basket']),
];

test(
  'a form for people outside, looked at by staff and judged on real records',
  { timeout: 600_000 },
  async (t) => {
    const { design, said } = companyWith(...CHANGES);
    assert.equal(said, null);
    const release = companyRelease(CHANGES);
    const w = await roleReadsWorldOf('outside-form-preview', release);
    const form = formOf(design, TITLE);

    await t.test(
      'the preview shows it, sends nothing and saves nothing',
      async () => {
        const app = await startComposedApplication({
          databaseUrl: w.world.databaseUrl,
          port: 0,
          tenantSlug: w.world.tenantSlug,
          compiledApplication: release as never,
        });
        try {
          const look = async (outside: string) => {
            const answer = await fetch(
              `${app.baseUrl}/?${new URLSearchParams({ outside, company: COMPANY }).toString()}`,
              { headers: { cookie: 'northstar-demo-actor=manager' } },
            );
            return { status: answer.status, html: await answer.text() };
          };
          const alone = await look(form.formId);
          assert.equal(alone.status, 200, alone.html.slice(0, 300));
          for (const one of [
            'Ask for a gadget',
            'Say what you want, and when.',
            '<label for="outside-0-f0">Name</label>',
            'Choose from “Our gadgets”.',
            COMPANY_LOOKS,
            'only your company answers: the records that name it are in a stage',
          ])
            assert.ok(alone.html.includes(one), one);
          assert.ok(!/<form/u.test(alone.html));
          const page = (design.outsidePages as { pageId: string }[])[0]!.pageId;
          const whole = await look(page);
          for (const part of ['form', 'dates', 'basket'])
            assert.ok(whole.html.includes(`data-outside-part="${part}"`), part);
          assert.equal(
            (await look('northstar.app:outside_form.custom_nothing')).status,
            404,
          );
          assert.deepEqual((await w.list(w.ana, 'custom_zibbet')).records, []);
        } finally {
          await app.close();
        }
      },
    );

    await t.test(
      'a need of the company, met or not, leaves the same page',
      async () => {
        const id = await w.made('custom_zibbet', { name: 'Theirs' });
        const plonk = await w.made(
          'custom_plonk',
          { name: 'Look' },
          { zibbet: id },
        );
        const [bound] = bindOutsideForms(design);
        const states = new Set<string>();
        const read = async () => {
          const all = await w.run('manager', (view) =>
            w.world.runtime.operationGateway.whatIsNeeded(
              view as never,
              { entityId: form.entityId, recordId: id },
              [STEP],
              COMPANY,
            ),
          );
          const { needs } = all![0]!;
          for (const one of needs) states.add(`${one.kind} ${one.state}`);
          return outsideDocument(
            { title: TITLE },
            'Zibbets of the North',
            [
              {
                kind: 'form',
                form: bound!,
                ...outsideFormStands(outsideAsks(design, form), needs),
              },
            ],
            { note: 'Preview.', choices: [], back: '/' },
          );
        };
        const before = await read();
        assert.ok(before.includes(COMPANY_LOOKS));
        assert.match(before, /This is still needed\./u);
        await w.act(w.ana, 'custom_plonk', 'action_agree', plonk);
        assert.equal(await read(), before, 'outside-c6-met-or-not on a record');
        assert.ok(
          states.has('linkedHereIn missing') && states.has('linkedHereIn met'),
          [...states].join(', '),
        );
        // What they bring themselves is told as it stands.
        await w.act(w.ana, 'custom_zibbet', 'update', id, {
          patch: { [field('zibbet_note')]: 'On Monday' },
        });
        const after = await read();
        assert.ok(!after.includes('This is still needed.'));
        assert.ok(after.includes(COMPANY_LOOKS));
      },
    );
  },
);
