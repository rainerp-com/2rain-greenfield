// postgres-suite: postgres-882 (estimate 600 s)
/**
 * PROVE-1, item 3: four papers of one shipment from a company's own templates:
 * pick list, packing slip, bill of lading and a label. The record types are
 * made up; the company makes them by Customize changes, designs each paper by
 * clicking and makes it from the shipment's page. A second company of the same
 * application gets no paper of the first one's shipment.
 *
 * The label is one of its own small size with the code of the shipment, once
 * the company turns codes to scan on. What a template cannot do is asserted
 * here too, as it is today: an address field stops its paper, and so does a
 * printed field left empty.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  COMPANY,
  entity,
  field,
  N,
  relation,
  withProve1World,
  type Json,
} from '../helpers/prove-1-world.js';

const HAULER = 'custom_crate_haulers';
const SHIPMENT = 'custom_crate_shipments';
const CRATES = `${SHIPMENT}_lines`;
const TERMS =
  'Freight prepaid. Claims for damage are made in writing within five days.';
const decimal = (label: string) => ({ label, type: 'decimal', scale: 2 });
const times = {
  kind: 'arithmetic',
  operator: 'multiply',
  left: { kind: 'field', fieldId: field(`${CRATES}_quantity`) },
  right: { kind: 'field', fieldId: field(`${CRATES}_unit_weight`) },
};
const DESIGN: Json = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Crate haulers',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Phone', type: 'text' },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Crate shipments',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Number', type: 'text', required: true },
        { label: 'Terms', type: 'text' },
        { label: 'Ship from', type: 'text' },
        { label: 'Ship to', type: 'text' },
      ],
    },
    {
      kind: 'declareRecordCodes',
      entity: entity(SHIPMENT),
      codes: 'addAndMake',
    },
    {
      kind: 'addLink',
      entity: entity(SHIPMENT),
      target: entity(HAULER),
      label: 'Carrier',
    },
    {
      kind: 'addAddressField',
      schemaVersion: 'v6',
      entity: entity(SHIPMENT),
      fieldId: field(`${SHIPMENT}_dock`),
      label: 'Dock',
      required: false,
    },
    {
      kind: 'addLineTable',
      entity: entity(SHIPMENT),
      label: 'Crates',
      fields: [
        { label: 'Goods', type: 'text', required: true },
        { label: 'Shelf', type: 'text' },
        decimal('Quantity'),
        decimal('Unit weight'),
        { ...decimal('Weight'), required: true },
      ],
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(CRATES),
      value: {
        kind: 'derived',
        fieldId: field(`${CRATES}_weight`),
        expression: {
          kind: 'round',
          operand: times,
          scale: 2,
          rounding: 'halfAwayFromZero',
        },
      },
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(SHIPMENT),
      value: {
        kind: 'total',
        label: 'Gross weight',
        relationId: relation(`${CRATES}_parent`),
        operator: 'sum',
        aggregandFieldId: field(`${CRATES}_weight`),
      },
    },
  ],
};

const get = '(custom crate shipments get)';
interface Paper {
  readonly name: string;
  readonly heading: string;
  readonly fields: readonly string[];
  readonly columns?: readonly string[];
  readonly under?: readonly string[];
}
const PAPERS: readonly Paper[] = [
  {
    name: 'Pick list',
    heading: 'Pick list',
    fields: [`Number ${get}`],
    columns: ['Shelf', 'Goods', 'Quantity'],
  },
  {
    name: 'Packing slip',
    heading: 'Packing slip',
    fields: [`Number ${get}`, `Ship to ${get}`],
    columns: ['Goods', 'Quantity'],
  },
  {
    name: 'Bill of lading',
    heading: 'Bill of lading',
    fields: [
      `Number ${get}`,
      `Carrier · Name ${get}`,
      `Carrier · Phone ${get}`,
      `Ship from ${get}`,
      `Ship to ${get}`,
      `Terms ${get}`,
    ],
    columns: ['Goods', 'Quantity', 'Weight'],
    under: [`Gross weight, worked out ${get}`],
  },
  // What cannot be printed today: a field of the kind "address".
  {
    name: 'Dock slip',
    heading: 'Dock slip',
    fields: [`Number ${get}`, `Dock ${get}`],
  },
];
/** The three on a sheet; the fourth paper is a label, made further down. */
const SHEETS = PAPERS.slice(0, 3);
const templateId = (name: string) =>
  `${N}template.custom_${name.toLowerCase().replaceAll(' ', '_')}`;

test(
  'four papers of a made-up shipment from a company’s own templates',
  { timeout: 1_800_000 },
  async (t) => {
    await withProve1World('prove-1-four-papers', async (w) => {
      await w.save(DESIGN);
      const second = await w.secondCompany();
      const page = await w.page();
      const main = page.locator('main');

      for (const paper of PAPERS) {
        await page.goto(
          `${w.app.baseUrl}/?${new URLSearchParams({ customize: '1', documentTemplate: entity(SHIPMENT) }).toString()}`,
        );
        const form = page.locator(
          '[data-customize-form="addDocumentTemplateRevision"]',
        );
        const choose = (name: string, label: string) =>
          form.locator(`select[name="${name}"]`).selectOption({ label });
        await form.getByLabel('Template name').fill(paper.name);
        await form.getByLabel('Heading', { exact: true }).fill(paper.heading);
        await choose('documentKind', 'Work order');
        await choose('identity', `Number ${get}`);
        for (const [index, label] of paper.fields.entries())
          await choose(`field_${String(index)}`, label);
        if (paper.columns) {
          await form.locator('summary', { hasText: 'Line table' }).click();
          await form.locator('input[name="tableLabel"]').fill('Crates');
          for (const [index, label] of paper.columns.entries())
            await choose(`column_${String(index)}`, `Crates · ${label}`);
        }
        if (paper.under) {
          await form
            .locator('summary', { hasText: 'Under the tables' })
            .click();
          for (const [index, label] of paper.under.entries())
            await choose(`under_${String(index)}`, label);
        }
        await form
          .getByRole('button', { name: 'Draft template revision' })
          .click({ timeout: 300_000 });
        await main
          .getByRole('button', { name: 'Approve' })
          .click({ timeout: 300_000 });
        await main
          .getByRole('button', { name: 'Activate now' })
          .click({ timeout: 300_000 });
        await main
          .getByText('The change is live')
          .waitFor({ timeout: 300_000 });
      }

      const hauler = await w.create(HAULER, {
        name: 'North Freight',
        phone: '555-0100',
      });
      const shipment = await w.create(
        SHIPMENT,
        {
          number: 'SH-7001',
          terms: TERMS,
          ship_from: '1 Mill Lane, Norwich',
          ship_to: '44 Harbour Road, Westport',
          dock: {
            schemaVersion: 'northstar.address-value/v1',
            text: '9 Quay Street, Westport',
          } as never,
        },
        { carrier: hauler },
      );
      for (const [index, [goods, shelf, quantity, weight]] of [
        ['Brass hinges', 'C-09', '12', '0.5'],
        ['Oak boards', 'A-02', '4', '18.25'],
        ['Glue drums', 'B-14', '3', '26'],
      ].entries())
        await w.create(
          CRATES,
          {
            line_number: String(index + 1),
            goods: goods!,
            shelf: shelf!,
            quantity: quantity!,
            unit_weight: weight!,
          },
          { parent: shipment },
        );
      assert.equal(await w.shown(SHIPMENT, shipment, 'gross_weight'), '157.00');

      // Each paper from the shipment's page, by its own button.
      await page.goto(w.urlOf(SHIPMENT, shipment));
      const panel = page.locator('details[data-documents]');
      await panel.locator('summary').click();
      const made: Record<string, string> = {};
      for (const [index, paper] of SHEETS.entries()) {
        await panel
          .locator(`[data-document-generate="${templateId(paper.name)}"]`)
          .getByRole('button', { name: 'Generate PDF' })
          .click();
        for (let tries = 0; ; tries += 1) {
          const papers = await w.papers(shipment);
          if (papers.length > index) {
            made[paper.name] = papers[index]!;
            break;
          }
          assert.ok(tries < 60, await panel.innerText());
          await page.waitForTimeout(1_000);
        }
      }
      const holds = (name: string, words: readonly string[]) => {
        const text = made[name]!;
        for (const word of words)
          assert.ok(text.includes(word), `${name}: ${word} in:\n${text}`);
      };
      const lacks = (name: string, words: readonly string[]) => {
        const text = made[name]!;
        for (const word of words)
          assert.ok(!text.includes(word), `${name}: no ${word} in:\n${text}`);
      };

      await t.test('pick list: shelf, goods, quantity', () => {
        holds('Pick list', [
          'SH-7001',
          'C-09',
          'A-02',
          'B-14',
          'Brass hinges',
          '12.00',
        ]);
        lacks('Pick list', ['Westport', 'North Freight']);
        // Which line comes first is NOT asserted: the paper asks its lines
        // with no order of their own, so they do not follow the line number.
        holds('Pick list', ['Oak boards', 'Glue drums', 'Brass hinges']);
      });
      await t.test('packing slip: address, goods, quantity', () => {
        holds('Packing slip', ['SH-7001', 'Harbour Road', 'Oak boards']);
        lacks('Packing slip', ['A-02', '157.00', 'Mill Lane']);
      });
      await t.test(
        'bill of lading: carrier, both addresses, weight, terms',
        () => {
          holds('Bill of lading', [
            'North Freight',
            '555-0100',
            'Mill Lane',
            'Harbour Road',
            'Glue drums',
            '73.00',
            '78.00',
            '157.00',
            'Claims for damage',
          ]);
        },
      );
      await t.test(
        'a label of its own small size, with the code of the shipment',
        async () => {
          await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              w.app.runtime.recordCodes.add(
                view,
                COMPANY,
                { entityId: entity(SHIPMENT), recordId: shipment },
                'SHIP-7001-A',
              ),
          );
          await page.goto(
            `${w.app.baseUrl}/?${new URLSearchParams({ customize: '1', documentTemplate: entity(SHIPMENT) }).toString()}`,
          );
          await page
            .getByRole('link', { name: 'New label with its code' })
            .click();
          await page.getByLabel('Name of the label').fill('Crate tag');
          await page
            .locator('select[name="pageSize"]')
            .selectOption({ label: '100 x 150 mm' });
          await page.getByLabel('Its code as bars').check();
          await page.getByLabel('Heading').fill('Ship to');
          await page
            .getByLabel('Field 1')
            .selectOption({ label: `Ship to ${get}` });
          await page
            .getByLabel('Field 2')
            .selectOption({ label: `Carrier · Name ${get}` });
          await page.getByRole('button', { name: 'Draft label' }).click();
          for (const step of ['Approve', 'Activate now'])
            await main
              .getByRole('button', { name: step, exact: true })
              .first()
              .click({ timeout: 300_000 });
          await main
            .getByText('The change is live')
            .waitFor({ timeout: 300_000 });

          await page.goto(w.urlOf(SHIPMENT, shipment));
          const href = await page
            .locator('a', { hasText: 'Print label: Crate tag' })
            .getAttribute('href');
          const print = async (company: string) => {
            const url = new URL(href!, w.app.baseUrl);
            url.searchParams.set('company', company);
            const answer = await fetch(url, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const bytes = Buffer.from(await answer.arrayBuffer());
            return {
              status: answer.status,
              text:
                answer.status === 200
                  ? documentPdfText(bytes)
                  : bytes.toString('utf8'),
            };
          };
          const own = await print(COMPANY);
          assert.equal(own.status, 200, own.text);
          for (const word of ['Westport', 'North Freight', 'SHIP-7001-A'])
            assert.ok(own.text.includes(word), `${word} in:\n${own.text}`);
          assert.ok(!own.text.includes('Brass hinges'), own.text);
          // Asked for the second company, the same label tells nothing.
          const theirs = await print(second.id);
          assert.notEqual(theirs.status, 200, theirs.text);
          assert.doesNotMatch(theirs.text, /Harbour|North Freight|SHIP-7001/u);
        },
      );

      await t.test('an address field stops its paper', async () => {
        const asked = await w.generate(
          SHIPMENT,
          shipment,
          templateId('Dock slip'),
        );
        assert.equal(asked.status, 404, asked.body);
        assert.match(asked.body, /template value or source record/u);
      });

      await t.test('the second company gets no paper of it', async () => {
        for (const type of [SHIPMENT, HAULER])
          assert.deepEqual(await second.rows(type), [], type);
        await assert.rejects(second.world.read(SHIPMENT, shipment));
        for (const paper of SHEETS) {
          const asked = await w.generate(
            SHIPMENT,
            shipment,
            templateId(paper.name),
            second.id,
          );
          assert.notEqual(asked.status, 201, asked.body);
        }
        assert.equal((await w.papers(shipment)).length, SHEETS.length);
        // Its own shipment on the same template carries nothing of the first.
        const carrier = await second.create(HAULER, {
          name: 'South Carriage',
          phone: '555-0199',
        });
        const own = await second.create(
          SHIPMENT,
          {
            number: 'SH-9',
            terms: 'Collect.',
            ship_from: '2 Dyke Row',
            ship_to: '3 Fen Road',
          },
          { carrier },
        );
        await second.create(
          CRATES,
          {
            line_number: '1',
            goods: 'Rope',
            shelf: 'D-01',
            quantity: '1',
            unit_weight: '5',
          },
          { parent: own },
        );
        const asked = await w.generate(
          SHIPMENT,
          own,
          templateId('Bill of lading'),
          second.id,
        );
        assert.equal(asked.status, 201, asked.body);
        const [paper] = await w.papers(own);
        assert.ok(paper!.includes('South Carriage'), paper);
        for (const word of ['SH-7001', 'North Freight', 'Oak boards', 'Mill'])
          assert.ok(!paper!.includes(word), `${word} in:\n${paper!}`);
      });

      await t.test('a printed field left empty stops the paper', async () => {
        const bare = await w.create(
          SHIPMENT,
          {
            number: 'SH-7002',
            ship_from: '1 Mill Lane',
            ship_to: '44 Harbour Road',
          },
          { carrier: hauler },
        );
        const asked = await w.generate(
          SHIPMENT,
          bare,
          templateId('Bill of lading'),
        );
        assert.equal(asked.status, 404, asked.body);
        // The same record prints on a paper that shows no empty field.
        const slip = await w.generate(
          SHIPMENT,
          bare,
          templateId('Packing slip'),
        );
        assert.equal(slip.status, 201, slip.body);
      });
      assert.notEqual(second.id, COMPANY);
      assert.deepEqual(w.faults, []);
    });
  },
);
