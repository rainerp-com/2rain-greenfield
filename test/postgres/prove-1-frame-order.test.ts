// postgres-suite: postgres-856 (estimate 250 s)
/**
 * PROVE-1, item 4: a frame order, made as a company would make it, on the
 * made-up types Frame and Call-off. A frame has lines; a call-off names its
 * frame and each of its lines names a line of the frame. What was called off
 * and what is left stand on the frame's line; a call-off beyond what is left
 * is refused in words, also when two are saved at once. A second company with
 * the same design reads nothing.
 *
 * Both gaps this proof found are closed. TOTALS-RULE-1: with the limit "Called
 * off may not go above Quantity" too much is refused, one after the other and at
 * once, and the rule on the frame's own line lets a new line be saved; without
 * either nothing stops it. TOTALS-LINE-1: both papers show the figures of their
 * lines, and a figure opens what it counted.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  N,
  databaseUrlOf,
  entity,
  field,
  listAddress,
  openCompany,
  ownerAt,
  publish,
  recordAddress,
  relation,
  said,
} from '../helpers/prove-1-company.js';

const FRAME = 'custom_frame';
const AGREED = 'custom_frame_lines';
const CALL = 'custom_call_off';
const WANTED = 'custom_call_off_lines';
const TOO_MUCH = 'More than the frame still has.';

const lines = (of: string) => ({
  kind: 'addLineTable',
  entity: entity(of),
  label: 'Lines',
  fields: [
    { label: 'What', type: 'text', required: true },
    { label: 'Quantity', type: 'decimal', scale: 2, required: true },
  ],
});
const record = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const link = (of: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(target),
  label,
});
const onAgreed = (value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(AGREED),
  value: { showOn: ['page', 'list'], ...value },
});
const node = { schemaVersion: 'v6' };
const read = (local: string) => ({
  ...node,
  kind: 'field',
  fieldId: field(`${AGREED}_${local}`),
  select: 'value',
});

const DESIGN = [
  record('Frame'),
  lines(FRAME),
  record('Call off'),
  link(CALL, FRAME, 'Frame'),
  lines(CALL),
  link(WANTED, AGREED, 'Agreed line'),
  {
    kind: 'changeSet',
    patches: [
      onAgreed({
        kind: 'total',
        label: 'Called off',
        relationId: relation(`${WANTED}_agreed_line`),
        operator: 'sum',
        aggregandFieldId: field(`${WANTED}_quantity`),
      }),
      onAgreed({
        kind: 'derivedTotal',
        label: 'Left',
        scale: 2,
        expression: {
          kind: 'arithmetic',
          operator: 'subtract',
          left: { kind: 'field', fieldId: field(`${AGREED}_quantity`) },
          right: { kind: 'value', label: 'Called off' },
        },
      }),
    ],
  },
] as unknown as CustomizationPatch[];

/** "Quantity is at least Called off": the rule of the frame's own line. */
const COVERS = [
  {
    kind: 'addValidation',
    rule: {
      ...node,
      kind: 'validationRule',
      ruleId: `${N}rule.custom_quantity_covers_called_off`,
      targetId: entity(AGREED),
      boundOperationIds: [
        `${N}operation.${AGREED}_create`,
        `${N}operation.${AGREED}_update`,
      ],
      trigger: { ...node, kind: 'afterDefaultsOrChangedFields' },
      absence: { ...node, kind: 'validationThreeValued' },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: TOO_MUCH,
      fieldAnchors: [field(`${AGREED}_quantity`)],
      predicate: {
        ...node,
        kind: 'comparison',
        operator: 'greaterThanOrEqual',
        left: read('quantity'),
        right: read('called_off'),
      },
    },
  },
] as unknown as CustomizationPatch[];
/** "Called off may not go above Quantity", asked of the lines that take. */
const LIMIT = {
  kind: 'declareTakenLimit',
  entity: entity(AGREED),
  total: field(`${AGREED}_called_off`),
  atMost: field(`${AGREED}_quantity`),
  message: TOO_MUCH,
} as unknown as CustomizationPatch;
/** The other way round: the called-off line against what its frame has left. */
const WITHIN_LEFT = {
  kind: 'addValidation',
  rule: {
    ...node,
    kind: 'validationRule',
    ruleId: `${N}rule.custom_quantity_within_left`,
    targetId: entity(WANTED),
    boundOperationIds: [`${N}operation.${WANTED}_create`],
    trigger: { ...node, kind: 'afterDefaultsOrChangedFields' },
    absence: { ...node, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: TOO_MUCH,
    fieldAnchors: [field(`${WANTED}_quantity`)],
    predicate: {
      ...node,
      kind: 'comparison',
      operator: 'lessThanOrEqual',
      left: {
        ...node,
        kind: 'field',
        fieldId: field(`${WANTED}_quantity`),
        select: 'value',
      },
      right: {
        ...node,
        kind: 'path',
        relationIds: [relation(`${WANTED}_agreed_line`)],
        fieldId: field(`${AGREED}_left`),
      },
    },
  },
} as unknown as CustomizationPatch;

test('PROVE-1: a frame order, on made-up types', { timeout: 900_000 }, (t) =>
  withEphemeralPostgres(
    'prove-1-frame-order',
    async ({ connection: c }) => {
      const url = databaseUrlOf(c);
      const compiled = installableRelease(DESIGN);
      const a = await openCompany(
        compiled,
        url,
        String(c.database),
        'prove-1-a',
      );
      const { browser, page } = await ownerAt(a.app.baseUrl);
      try {
        const frame = await a.made(FRAME, { name: 'Year of pegs' });
        const agreed = await a.made(
          AGREED,
          { line_number: '1', what: 'Oak peg', quantity: '100' },
          { parent: frame },
        );
        const call = (name: string) => a.made(CALL, { name }, { frame });
        let lineNumber = 0;
        /** One line of a call-off: 'done', or what it is refused with. */
        const want = async (of: string, quantity: string) => {
          const recordId = randomUUID();
          try {
            const done = await a.world.invoke(`${WANTED}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: {
                [field(`${WANTED}_line_number`)]: String((lineNumber += 1)),
                [field(`${WANTED}_what`)]: 'Oak peg',
                [field(`${WANTED}_quantity`)]: quantity,
              },
              relations: {
                [relation(`${WANTED}_parent`)]: of,
                [relation(`${WANTED}_agreed_line`)]: agreed,
              },
            });
            return done.outcome === 'succeeded' ? 'done' : JSON.stringify(done);
          } catch (error) {
            return `${(error as Error & { code?: string }).code ?? ''} ${(error as Error).message}`;
          }
        };
        const figures = async () => {
          await page.goto(recordAddress(a.app.baseUrl, AGREED, agreed));
          const text = await said(page);
          return {
            called: /Called off (-?[\d.]+)/u.exec(text)?.[1],
            left: /Left (-?[\d.]+)/u.exec(text)?.[1],
            text,
          };
        };

        const first = await call('May');
        const second = await call('June');
        await t.test(
          'called off and left stand on the line of the frame',
          async () => {
            assert.equal(await want(first, '60'), 'done');
            const now = await figures();
            assert.deepEqual(
              [now.called, now.left],
              ['60.00', '40.00'],
              now.text,
            );
          },
        );

        await t.test(
          'without a rule more than is left is taken, and two at once too',
          async () => {
            assert.equal(await want(second, '50'), 'done');
            assert.deepEqual(
              await Promise.all([want(first, '30'), want(second, '30')]),
              ['done', 'done'],
            );
            const now = await figures();
            assert.deepEqual(
              [now.called, now.left],
              ['170.00', '-70.00'],
              now.text,
            );
          },
        );

        await t.test(
          'by clicks: both papers have the figures as columns of their lines, and a figure opens what it counted',
          async () => {
            /** The part of a page Customize offers for its lines. */
            const arrange = async (type: string) => {
              await page.goto(`${a.app.baseUrl}/?customize`);
              const choose = page.locator('#customize-layout-page');
              await choose.evaluate((element) => {
                for (
                  let up: Element | null = element;
                  up;
                  up = up.parentElement
                )
                  if (up instanceof HTMLDetailsElement) up.open = true;
              });
              await choose.selectOption(`${N}surface.${type}_detail/detail`);
              await page.getByRole('button', { name: 'Choose page' }).click();
              await page.waitForLoadState('load');
              const offer = page.locator('[data-part-add] > details').filter({
                hasText: 'One line of this record.',
              });
              await offer.locator('> summary').click();
              return offer;
            };
            const rows = async () =>
              (
                await page
                  .locator('[data-record-part] tr[data-known-row]')
                  .allInnerTexts()
              ).map((row) => row.replace(/\s+/gu, ' ').trim());

            // The frame: called off and left, of each of its own lines.
            let offer = await arrange(FRAME);
            assert.match(
              (await offer.innerText()).replace(/\s+/gu, ' '),
              /Called off.*Left/u,
            );
            let review = await publish(
              page,
              offer.getByRole('button', { name: 'Add to this page' }),
            );
            assert.match(review, /Called off, Left/u);
            await page.goto(recordAddress(a.app.baseUrl, FRAME, frame));
            assert.deepEqual(await rows(), ['1 Oak peg 100 170.00 -70.00']);

            // The call-off: what the line of the frame it names has left.
            offer = await arrange(CALL);
            review = await publish(
              page,
              offer.getByRole('button', { name: 'Add to this page' }),
            );
            assert.match(review, /Agreed line: Left/u);
            await page.goto(recordAddress(a.app.baseUrl, CALL, first));
            assert.deepEqual(await rows(), [
              '1 Oak peg 60 170.00 -70.00',
              '3 Oak peg 30 170.00 -70.00',
            ]);

            // Pressed on the frame, "Called off" is the four lines it added.
            await page.goto(recordAddress(a.app.baseUrl, FRAME, frame));
            await page
              .locator('[data-record-part]')
              .getByRole('link', { name: '170.00', exact: true })
              .click();
            await page.waitForLoadState('load');
            const opened = page.locator('[data-total-records]');
            assert.deepEqual(
              (
                await opened.locator('tbody tr td:last-child').allInnerTexts()
              ).sort(),
              ['30.00', '30.00', '50.00', '60.00'],
            );
            assert.match(
              (await opened.locator('tfoot').innerText()).replace(/\s+/gu, ' '),
              /4 records 170\.00/u,
            );

            // Changed and taken off again, as any part of a page.
            await arrange(FRAME);
            const part = page.locator('[data-layout-part^="part/"]').filter({
              has: page.getByRole('button', { name: 'Take off this page' }),
            });
            await publish(
              page,
              part.getByRole('button', { name: 'Take off this page' }).first(),
            );
            await page.goto(recordAddress(a.app.baseUrl, FRAME, frame));
            assert.doesNotMatch(await said(page), /Called off|Left/u);

            await page.goto(listAddress(a.app.baseUrl, AGREED));
            // The list of the lines themselves has both, and opens them too.
            assert.match(
              await said(page),
              /Called off Left .*170\.00 -70\.00/u,
            );
            assert.equal(
              await page.locator('main [data-total-opens]').count(),
              2,
            );
          },
        );

        await t.test('a second company gets nothing', async () => {
          const b = await openCompany(
            compiled,
            url,
            String(c.database),
            'prove-1-b',
          );
          try {
            for (const type of [FRAME, CALL])
              assert.deepEqual(
                await b.world.list(`${N}query.${type}_list`),
                [],
              );
            await assert.rejects(b.world.read(AGREED, agreed));
            await assert.rejects(
              b.made(
                WANTED,
                { line_number: '9', what: 'Oak peg', quantity: '1' },
                { parent: first, agreed_line: agreed },
              ),
            );
          } finally {
            await b.app.close();
          }
        });

        await t.test(
          'with the rule a line of a frame is saved, and with the limit too much is refused',
          async () => {
            const ruled = await openCompany(
              installableRelease([...DESIGN, ...COVERS, LIMIT]),
              url,
              String(c.database),
              'prove-1-ruled',
            );
            try {
              const its = await ruled.made(FRAME, { name: 'Ruled' });
              const line = await ruled.made(
                AGREED,
                { line_number: '1', what: 'Oak peg', quantity: '100' },
                { parent: its },
              );
              const paper = await ruled.made(
                CALL,
                { name: 'May' },
                { frame: its },
              );
              let at = 0;
              const take = (quantity: string) =>
                ruled.made(
                  WANTED,
                  { line_number: String((at += 1)), what: 'Oak peg', quantity },
                  { parent: paper, agreed_line: line },
                );
              await take('60');
              await assert.rejects(take('50'), {
                message: `${TOO_MUCH} 40 is left: “Quantity” is 100 and “Called off” is 60 already.`,
              });
              const both = await Promise.allSettled([take('30'), take('30')]);
              assert.deepEqual(both.map(({ status }) => status).sort(), [
                'fulfilled',
                'rejected',
              ]);
            } finally {
              await ruled.app.close();
            }
            // The called-off line itself cannot ask what its frame line has left:
            // that is the limit's to say.
            assert.throws(
              () => installableRelease([...DESIGN, WITHIN_LEFT]),
              /CANON_VALIDATION_BINDING_UNSUPPORTED/u,
            );
          },
        );
      } finally {
        await browser.close();
        await a.app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
