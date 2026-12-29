// postgres-suite: postgres-884 (estimate 250 s)
/**
 * PROVE-1, item 4: a frame order, made as a company would make it, on the
 * made-up types Frame and Call-off. A frame has lines; a call-off names its
 * frame and each of its lines names a line of the frame. What was called off
 * and what is left stand on the frame's line; a call-off beyond what is left
 * is refused in words, also when two are saved at once. A second company with
 * the same design reads nothing.
 *
 * TOTALS-RULE-1 closed the gap this proof found: with the limit "Called off may
 * not go above Quantity" too much is refused, one after the other and at once,
 * and the rule on the frame's own line lets a new line be saved. Without either
 * nothing stops it. NOT PROVED: neither paper's page has the column.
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
            assert.deepEqual([now.called, now.left], ['60.00', '40'], now.text);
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
              ['170.00', '-70'],
              now.text,
            );
          },
        );

        await t.test(
          'NOT on the two papers’ pages: no column there, and none to add',
          async () => {
            // The figures stand on the page of the one line …
            for (const [type, id, rows] of [
              [FRAME, frame, 'Oak peg 100'],
              [CALL, first, 'Oak peg 60'],
            ] as const) {
              await page.goto(recordAddress(a.app.baseUrl, type, id));
              const paper = await said(page);
              assert.match(paper, new RegExp(rows, 'u'));
              assert.doesNotMatch(paper, /Called off|Left/u, paper);
              // … and Customize offers neither as a column of its lines.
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
              const offered = await page.locator('main').evaluate((main) => {
                for (const d of main.querySelectorAll('details')) d.open = true;
                return (main as HTMLElement).innerText.replace(/\s+/gu, ' ');
              });
              assert.match(offered, /One line of this record/u);
              assert.doesNotMatch(offered, /Called off|\bLeft\b/u);
            }
            await page.goto(listAddress(a.app.baseUrl, AGREED));
            // The list of the lines themselves does have both.
            assert.match(await said(page), /Called off Left .*170\.00 -70/u);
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
