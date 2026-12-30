// postgres-suite: postgres-854 (estimate 600 s)
/**
 * PROVE-1, item 3, and PAPERS-GAPS-1: four papers of one shipment from a
 * company's own templates: pick list, packing slip, bill of lading and a
 * label. The record types are made up; the company makes them by Customize
 * changes, designs each paper by clicking and makes it from the shipment's
 * page. A second company of the same application gets no paper of the first
 * one's shipment.
 *
 * The carrier has no phone number, the bill of lading goes to an address field,
 * the pick list is sorted by shelf and the label carries the shipment's code on
 * a label size. An empty field prints as nothing, its line goes where the
 * company said so, and a field the company needs stops the paper by name.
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
const BINS = 'custom_crate_bins';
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
      kind: 'addRecordType',
      label: 'Crate bins',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Aisle', type: 'text' }],
    },
    {
      kind: 'addLink',
      entity: entity(CRATES),
      target: entity(BINS),
      label: 'Bin',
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
  /** By the place of the field: what it does when it is empty. */
  readonly whenEmpty?: Readonly<Record<number, 'leaveOut' | 'stop'>>;
  readonly needed?: readonly number[];
  readonly sortBy?: string;
}
const PAPERS: readonly Paper[] = [
  {
    name: 'Pick list',
    heading: 'Pick list',
    fields: [`Number ${get}`],
    columns: ['Shelf', 'Goods', 'Quantity'],
    needed: [0],
    sortBy: 'Shelf',
  },
  {
    name: 'Packing slip',
    heading: 'Packing slip',
    fields: [`Number ${get}`, `Dock ${get}`, `Terms ${get}`],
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
      `Dock ${get}`,
      `Terms ${get}`,
    ],
    whenEmpty: { 2: 'leaveOut', 3: 'stop' },
    columns: ['Goods', 'Quantity', 'Weight'],
    under: [`Gross weight, worked out ${get}`],
  },
  // Sorted by a field of the record each line links to, which is not printed.
  {
    name: 'Aisle walk',
    heading: 'Aisle walk',
    fields: [`Number ${get}`],
    columns: ['Goods'],
    sortBy: 'Bin · Aisle',
  },
];
const LABEL = 'Crate label';
const MADE = PAPERS.map(({ name }) => name);
const templateId = (name: string) =>
  `${N}template.custom_${name.toLowerCase().replaceAll(' ', '_')}`;

test(
  'four papers of a made-up shipment from a company’s own templates',
  { timeout: 1_800_000 },
  async (t) => {
    await withProve1World('prove-1-four-papers', async (w) => {
      await w.save(DESIGN, {
        kind: 'declareRecordCodes',
        entity: entity(SHIPMENT),
        codes: 'addAndMake',
      });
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
        for (const [index, answer] of Object.entries(paper.whenEmpty ?? {}))
          await form
            .locator(`select[name="empty_${index}"]`)
            .selectOption(answer);
        if (paper.columns) {
          await form.locator('summary', { hasText: 'Line table' }).click();
          await form.locator('input[name="tableLabel"]').fill('Crates');
          for (const [index, label] of paper.columns.entries())
            await choose(`column_${String(index)}`, `Crates · ${label}`);
          for (const index of paper.needed ?? [])
            await form.locator(`input[name="needed_${String(index)}"]`).check();
          if (paper.sortBy)
            await choose('lineOrder', `Crates · ${paper.sortBy}`);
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

      // The label, on a label size, with the shipment's code.
      await page.goto(
        `${w.app.baseUrl}/?${new URLSearchParams({ customize: '1', documentTemplate: entity(SHIPMENT) }).toString()}`,
      );
      await main.getByRole('link', { name: 'New label with its code' }).click();
      const labelForm = page.locator(
        '[data-customize-form="addDocumentTemplateRevision"]',
      );
      await labelForm.getByLabel('Name of the label').fill(LABEL);
      await labelForm
        .locator('select[name="pageSize"]')
        .selectOption({ label: '100 x 50 mm' });
      await labelForm.getByLabel('Heading', { exact: true }).fill('Ship to');
      for (const [index, label] of [
        `Dock ${get}`,
        `Carrier · Name ${get}`,
        `Number ${get}`,
      ].entries())
        await labelForm
          .locator(`select[name="field_${String(index)}"]`)
          .selectOption({ label });
      await labelForm
        .getByRole('button', { name: 'Draft label' })
        .click({ timeout: 300_000 });
      await main
        .getByRole('button', { name: 'Approve' })
        .click({ timeout: 300_000 });
      await main
        .getByRole('button', { name: 'Activate now' })
        .click({ timeout: 300_000 });
      await main.getByText('The change is live').waitFor({ timeout: 300_000 });

      const hauler = await w.create(HAULER, {
        name: 'North Freight',
      });
      const shipment = await w.create(
        SHIPMENT,
        {
          number: 'SH-7001',
          terms: TERMS,
          ship_from: '1 Mill Lane, Norwich',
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
      ].entries()) {
        const bin = await w.create(BINS, { aisle: ['2', '10', '1'][index]! });
        await w.create(
          CRATES,
          {
            line_number: String(index + 1),
            goods: goods!,
            shelf: shelf!,
            quantity: quantity!,
            unit_weight: weight!,
          },
          { parent: shipment, bin },
        );
      }
      assert.equal(await w.shown(SHIPMENT, shipment, 'gross_weight'), '157.00');

      await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          w.app.runtime.recordCodes.add(
            view,
            COMPANY,
            { entityId: entity(SHIPMENT), recordId: shipment },
            'SHIP-7001',
          ),
      );
      // Each paper from the shipment's page, by its own button.
      await page.goto(w.urlOf(SHIPMENT, shipment));
      const panel = page.locator('details[data-documents]');
      await panel.locator('summary').click();
      const made: Record<string, string> = {};
      for (const [index, name] of MADE.entries()) {
        await panel
          .locator(`[data-document-generate="${templateId(name)}"]`)
          .getByRole('button', { name: 'Generate PDF' })
          .click();
        for (let tries = 0; ; tries += 1) {
          const papers = await w.papers(shipment);
          if (papers.length > index) {
            made[name] = papers[index]!;
            break;
          }
          assert.ok(tries < 60, await panel.innerText());
          await page.waitForTimeout(1_000);
        }
      }
      const printed = await panel
        .locator('a', { hasText: `Print label: ${LABEL}` })
        .getAttribute('href');
      const label = await fetch(new URL(printed!, w.app.baseUrl), {
        headers: { cookie: 'northstar-demo-actor=manager' },
      });
      assert.equal(label.status, 200);
      const sheet = Buffer.from(await label.arrayBuffer());
      made[LABEL] = documentPdfText(sheet);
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

      await t.test('pick list: sorted by shelf', () => {
        holds('Pick list', [
          'SH-7001',
          'C-09',
          'A-02',
          'B-14',
          'Brass hinges',
          '12.00',
        ]);
        lacks('Pick list', ['Westport', 'North Freight']);
        const text = made['Pick list']!;
        const at = ['A-02', 'B-14', 'C-09'].map((shelf) => text.indexOf(shelf));
        assert.deepEqual(
          at,
          [...at].sort((a, b) => a - b),
          text,
        );
        // Each line kept its own goods.
        assert.ok(
          text.indexOf('Oak boards') < text.indexOf('Glue drums') &&
            text.indexOf('Glue drums') < text.indexOf('Brass hinges'),
          text,
        );
      });
      await t.test('sorted by the aisle of each line’s bin', () => {
        const text = made['Aisle walk']!;
        const at = ['Glue drums', 'Brass hinges', 'Oak boards'].map((goods) =>
          text.indexOf(goods),
        );
        assert.ok(at[0]! >= 0, text);
        assert.deepEqual(
          at,
          [...at].sort((a, b) => a - b),
          text,
        );
      });
      await t.test('packing slip: the address on its lines', () => {
        holds('Packing slip', ['SH-7001', 'Quay Street', 'Oak boards']);
        lacks('Packing slip', ['A-02', '157.00', 'Mill Lane', 'Street,']);
      });
      await t.test('bill of lading: an empty phone number', () => {
        holds('Bill of lading', [
          'North Freight',
          'Mill Lane',
          'Quay Street',
          'Glue drums',
          '73.00',
          '78.00',
          '157.00',
          'Claims for damage',
        ]);
        lacks('Bill of lading', ['Phone']);
      });
      await t.test('a label on a label size, with its code', () => {
        holds(LABEL, [
          'Quay Street',
          'North',
          'Freight',
          'SH-7001',
          'SHIP-7001',
        ]);
        lacks(LABEL, ['Brass hinges']);
        // 100 x 50 mm in points.
        assert.match(
          sheet.toString('latin1'),
          /\/MediaBox \[0 0 283\.46[0-9]* 141\.73[0-9]*\]/u,
        );
      });

      await t.test(
        'twelve lines print by their number, which also settles ties',
        async () => {
          const long = await w.create(
            SHIPMENT,
            { number: 'SH-7003', ship_from: '1 Mill Lane' },
            { carrier: hauler },
          );
          // Written in another order than their numbers.
          const written = [7, 2, 11, 4, 12, 1, 9, 6, 3, 10, 8, 5];
          const goods = (number: number) =>
            `Peg ${String(number).padStart(2, '0')}`;
          for (const number of written)
            await w.create(
              CRATES,
              {
                line_number: String(number),
                goods: goods(number),
                shelf: 'S-01',
                quantity: '1',
                unit_weight: '1',
              },
              { parent: long },
            );
          const numbers = [...written].sort((a, b) => a - b);
          // No order chosen, and a chosen one where every line ties.
          for (const [index, name] of ['Packing slip', 'Pick list'].entries()) {
            const asked = await w.generate(SHIPMENT, long, templateId(name));
            assert.equal(asked.status, 201, asked.body);
            const text = (await w.papers(long))[index]!;
            assert.deepEqual(
              text.match(/Peg \d\d/gu),
              numbers.map(goods),
              `${name}:\n${text}`,
            );
          }
        },
      );
      await t.test('the second company gets no paper of it', async () => {
        for (const type of [SHIPMENT, HAULER])
          assert.deepEqual(await second.rows(type), [], type);
        await assert.rejects(second.world.read(SHIPMENT, shipment));
        for (const name of MADE) {
          const asked = await w.generate(
            SHIPMENT,
            shipment,
            templateId(name),
            second.id,
          );
          assert.notEqual(asked.status, 201, asked.body);
        }
        assert.equal((await w.papers(shipment)).length, MADE.length);
        // Asked for the second company, the same label tells nothing.
        const theirs = new URL(printed!, w.app.baseUrl);
        theirs.searchParams.set('company', second.id);
        const answer = await fetch(theirs, {
          headers: { cookie: 'northstar-demo-actor=manager' },
        });
        assert.notEqual(answer.status, 200);
        assert.doesNotMatch(
          await answer.text(),
          /Quay|North Freight|SHIP-7001/u,
        );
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
        // Its carrier has a phone, so the line is there.
        assert.ok(paper!.includes('555-0199'), paper);
        for (const word of ['SH-7001', 'North Freight', 'Oak boards', 'Mill'])
          assert.ok(!paper!.includes(word), `${word} in:\n${paper!}`);
      });

      await t.test(
        'an empty field prints as nothing, a needed one stops the paper',
        async () => {
          const bare = await w.create(
            SHIPMENT,
            { number: 'SH-7002' },
            { carrier: hauler },
          );
          await w.create(
            CRATES,
            {
              line_number: '1',
              goods: 'Twine',
              quantity: '1',
              unit_weight: '2',
            },
            { parent: bare },
          );
          const made = async (name: string) => {
            const asked = await w.generate(SHIPMENT, bare, templateId(name));
            return asked;
          };
          // No address and no terms: the slip is made, with its names alone.
          const slip = await made('Packing slip');
          assert.equal(slip.status, 201, slip.body);
          const [text] = await w.papers(bare);
          for (const word of ['SH-7002', 'Dock:', 'Terms:', 'Twine'])
            assert.ok(text!.includes(word), `${word} in:\n${text!}`);
          assert.ok(!text!.includes('null'), text);
          // The bill of lading needs where it ships from.
          const bill = await made('Bill of lading');
          assert.equal(bill.status, 422, bill.body);
          assert.match(
            bill.body,
            /Ship from.{1,12} is needed on this paper and is empty/u,
          );
          // The pick list needs a shelf on every line, and names the line.
          const pick = await made('Pick list');
          assert.equal(pick.status, 422, pick.body);
          assert.match(
            pick.body,
            /Shelf.{1,12} on line 1 of .{1,12}Crates.{1,12} is needed/u,
          );
          assert.equal((await w.papers(bare)).length, 1);
        },
      );
      assert.notEqual(second.id, COMPANY);
      assert.deepEqual(w.faults, []);
    });
  },
);
