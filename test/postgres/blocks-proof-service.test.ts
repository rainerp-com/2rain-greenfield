// postgres-suite: postgres-912 (estimate 200 s)
/**
 * BLOCKS-PROOF-1 (g), (h): the company of `blocks-proof-service.ts` that looks
 * after weighbridges, on PostgreSQL, set up through Customize alone. Figures
 * are worked out by hand first; what is refused is asserted in its own words.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  ANSWER,
  ASKED,
  CONTRACT,
  DEVICE,
  INVOICE,
  LIST,
  MAKE_VISITS,
  PLANNED,
  RENEWAL,
  REPORT,
  SERVICE,
  VISIT,
} from '../helpers/blocks-proof-service.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { N, field, when, type Json } from '../helpers/proof-world.js';
import { withCompany } from '../helpers/proof3-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

test('a service of blocks alone', { timeout: 900_000 }, (t) =>
  withCompany(
    'blocks-proof-service',
    SERVICE,
    async ({ w, company: c, made: written }) => {
      const { runtime } = c.app;
      const press = async (operation: string, type: string, id: string) =>
        c.tried(operation, await c.onRecord(type, id));

      await t.test(
        '(g) a contract with a price and a renewal date makes its visits',
        async () => {
          await w.books();
          const customer = await c.party('Alder Quarry');
          const wanted = written(
            CONTRACT,
            {
              name: 'Bridge at the quarry',
              currency: 'CAD',
              from: '2025-01-01',
              starts_at: when('2025-01-01T00:00'),
            },
            { customer },
          );
          // CANNOT BE SET UP: a contract written down before it begins, where
          // its first day is what the renewal counts from.
          assert.match(
            await c.tried(`${CONTRACT}_create`, {
              ...wanted,
              values: {
                ...wanted.values,
                [field(`${CONTRACT}_from`)]: '2999-01-01',
              },
            }),
            /From is in the future\. It is the day this was last done: today or an earlier day\./u,
          );
          await c.press(`${CONTRACT}_create`, wanted);
          const contract = wanted.recordId;
          const plan = (what: string, after: string) =>
            c.create(PLANNED, { what, after_months: after }, { contract });
          await plan('Spring check', '3');
          await plan('Autumn check', '9');
          const visits = async () => {
            const rows = await c.all(VISIT);
            // Each names the contract it was planned for.
            for (const { recordId } of rows) {
              assert.match(
                await w.page(VISIT, recordId),
                /Contract Bridge at the quarry/u,
              );
            }
            return rows
              .map(({ values }) => [
                values[field(`${VISIT}_name`)],
                values[field(`${VISIT}_day`)],
              ])
              .sort((a, b) => String(a[1]).localeCompare(String(b[1])));
          };
          // A contract that has not begun makes none.
          const early = await press(MAKE_VISITS, CONTRACT, contract);
          assert.notEqual(early, 'succeeded', early);
          assert.deepEqual(await visits(), []);
          await c.move(CONTRACT, contract, 'start');
          const two = [
            ['Spring check', '2025-04-01'],
            ['Autumn check', '2025-10-01'],
          ];
          assert.equal(
            await press(MAKE_VISITS, CONTRACT, contract),
            'succeeded',
          );
          assert.deepEqual(await visits(), two);
          // Again: none twice; one planned later comes with the next press.
          await press(MAKE_VISITS, CONTRACT, contract);
          assert.deepEqual(await visits(), two);
          await plan('Before winter', '11');
          assert.equal(
            await press(MAKE_VISITS, CONTRACT, contract),
            'succeeded',
          );
          assert.deepEqual(await visits(), [
            ...two,
            ['Before winter', '2025-12-01'],
          ]);

          // The price: 120.00 a month, and 126.00 from the renewal on.
          await w.publish(
            CONTRACT,
            contract,
            'Contract price',
            { price: '120' },
            { own: true },
          );
          const renewal = async () => {
            const answer = await runtime.entry.run(MANAGER, (view) =>
              runtime.dueAgain.read(view, { company: COMPANY }),
            );
            assert.ok(answer.kind === 'due', JSON.stringify(answer));
            const [row] = answer.rows;
            return [row!.label, row!.dueOn, row!.status === 'overdue'];
          };
          // What is due is asked of the real day, which is after 2026 began.
          assert.deepEqual(await renewal(), ['Renewal', '2026-01-01', true]);
          const next = await c.create(
            RENEWAL,
            { name: 'Second year', from: '2026-01-01' },
            { contract },
          );
          await w.publish(
            CONTRACT,
            contract,
            'Contract price',
            { price: '126' },
            { own: true, from: '2026-01-01T07:00:00.000Z' },
          );
          await c.move(RENEWAL, next, 'agree');
          assert.equal((await renewal())[1], '2027-01-01');
          // A price counts from the day it was published on, so the bills are
          // made on a day to come. One press bills one month: 12 at 120.00,
          // then 126.00.
          await w.clock('2031-01-01T09:00');
          const months: string[] = [];
          for (let month = 0; month < 13; month += 1) {
            assert.equal(await w.generate(CONTRACT, contract), 'succeeded');
            const charges = await w.charges(contract, INVOICE);
            assert.equal(charges.length, month + 1, 'one month a press');
            const { invoice, cents } = charges.at(-1)!;
            months.push((Number(cents) / 100).toFixed(2));
            assert.equal(
              await w.issue(INVOICE, invoice, '2031-01-01'),
              'succeeded',
            );
          }
          assert.deepEqual(months, [
            ...Array.from({ length: 12 }, () => '120.00'),
            '126.00',
          ]);
        },
      );

      await t.test(
        '(h) a field report with several devices is closed only when all is answered, and is printed',
        async () => {
          const list = async (name: string, asked: readonly string[]) => {
            const id = await c.create(LIST, { name });
            for (const [k, question] of asked.entries())
              await c.create(
                ASKED,
                { line_number: String(k + 1), question },
                { parent: id },
              );
            return id;
          };
          const scales = await list('Scales', ['Does it show zero?', 'Dry?']);
          const gate = await list('Gate', ['Does it close?']);
          const report = await c.create(REPORT, {
            name: 'Quarry in April',
            day: '2025-04-01',
          });
          const close = () => press(`${REPORT}_action_close`, REPORT, report);
          assert.match(
            await close(),
            /No Checked devices record links to Quarry in April yet, and one that is Checked has to\./u,
          );
          const device = async (name: string, asks: string) => {
            const id = await c.create(
              DEVICE,
              { name, of_these: '1' },
              { field_report: report, asks },
            );
            const shown = await runtime.entry.run(MANAGER, (view) =>
              runtime.operationGateway.previewLineFill(
                view,
                `${N}operation.${DEVICE}_fill_asks`,
                id,
              ),
            );
            await c.press(
              `${DEVICE}_fill_asks`,
              (shown as unknown as { input: Json }).input,
            );
            return id;
          };
          const [north, barrier] = [
            await device('North scale', scales),
            await device('Barrier', gate),
          ];
          const questions = async (id: string) =>
            (await c.linesOf(ANSWER, id))
              .map(({ recordId, values }) => ({
                recordId,
                line: Number(values[field(`${ANSWER}_line_number`)]),
                question: String(values[field(`${ANSWER}_question`)]),
              }))
              .sort((a, b) => a.line - b.line);
          const answer = async (
            id: string,
            said: 'good' | 'bad',
            remark?: string,
          ) =>
            c.edit(ANSWER, id, {
              answer: `${N}option.${ANSWER}_answer_${said}`,
              ...(remark && { remark }),
            });
          const [zero, dry] = await questions(north);
          const [closes] = await questions(barrier);
          assert.deepEqual(
            [zero, dry, closes].map((one) => one!.question),
            ['Does it show zero?', 'Dry?', 'Does it close?'],
          );
          const checked = (id: string) =>
            press(`${DEVICE}_action_checked`, DEVICE, id);
          // One of two questions answered: the device is not done, and the
          // report stays open.
          await answer(zero!.recordId, 'good');
          const half = await checked(north);
          assert.match(half, /Answer/u, half);
          await answer(dry!.recordId, 'bad', 'Water in the pit');
          assert.equal(await checked(north), 'succeeded');
          const waiting = await close();
          assert.match(waiting, /Barrier/u, waiting);
          assert.equal(await c.state(REPORT, report), 'open');
          await answer(closes!.recordId, 'good');
          assert.equal(await checked(barrier), 'succeeded');
          assert.equal(await close(), 'succeeded');

          const files = (more: Record<string, string>) => {
            const url = new URL('/documents', c.app.baseUrl);
            url.search = new URLSearchParams({
              surface: `${N}surface.${REPORT}_detail`,
              record: report,
              company: COMPANY,
              ...more,
            }).toString();
            return url;
          };
          const made = await fetch(
            files({
              template: `${N}template.custom_field_report`,
              mode: 'generate',
              retryKey: randomUUID(),
            }),
            { method: 'POST', headers: { origin: c.app.baseUrl } },
          );
          assert.equal(made.status, 201, await made.clone().text());
          const paper = (await made.json()) as {
            versionId: string;
            linkId: string;
          };
          const printed = await fetch(
            files({
              mode: 'download',
              version: paper.versionId,
              link: paper.linkId,
            }),
          );
          const text = documentPdfText(
            Buffer.from(await printed.arrayBuffer()),
          );
          // Each device stands above its own questions and what was answered;
          // which device comes first is not chosen here.
          const [front, ...devices] = text.split(
            /^(?=North scale$|Barrier$)/mu,
          );
          assert.match(front!, /Quarry in April/u);
          const under = (name: string) =>
            devices.find((one) => one.startsWith(name))?.replace(/\s+/gu, ' ');
          assert.equal(devices.length, 2, text);
          assert.match(
            under('North scale')!,
            /Does it show zero\? Good - .*Dry\? Bad Water in the pit/u,
          );
          assert.match(under('Barrier')!, /Does it close\? Good/u);
        },
      );
    },
    true,
  ),
);
