// postgres-suite: postgres-829 (estimate 200 s)
/**
 * BATCH-281: APPROVED-AMOUNT-1 where it meets batches 278 and 279. An estimate
 * approved at 980.00 keeps it when a link is changed later whose record would
 * fill another amount (LINK-SET-LATER-S3): the link changes, the amount stays,
 * and the page says so; a link that fills another field fills it. A stage that prepares the bill (STAGE-BILLS-1) makes none from an
 * amount that was changed before. Invented names and amounts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  billing,
  design,
  entity,
  EST,
  field,
  JOB,
  KEPT,
  LINE,
  RATE,
  relation,
} from '../helpers/approved-amount-design.js';
import { withApprovedAmounts } from '../helpers/approved-amount-world.js';
import { mayChange } from '../helpers/link-later-change.js';
import { linkLaterPages } from '../helpers/link-later-world.js';

const link = (of: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(of),
  label,
  target: entity(target),
  required: false,
});
const starts = (to: string, from: string, value: string) => ({
  kind: 'declareStartingValue',
  entity: entity(EST),
  fieldId: field(`${EST}_${to}`),
  from: `${relation(`${EST}_${from}`)} ${field(`${RATE}_${value}`)}`,
});

test(
  'BATCH-281: a link changed later does not move an approved amount',
  { timeout: 900_000 },
  () =>
    withApprovedAmounts(
      'batch-281-approved-links',
      async ({ app, make, at, approve, press, manager }) => {
        const offer = (name: string, per_hour: string) =>
          make(RATE, { name, per_hour });
        const [first, dearer, third] = [
          await offer('Offer A', '980'),
          await offer('Offer B', '1020'),
          await offer('Offer C', '1050'),
        ];
        const id = await make(
          EST,
          { name: 'E', amount: '980', words: 'Offer A' },
          { offer: first, contact: first },
        );
        await approve(`${EST}_action_approve`, EST, id);
        const pages = linkLaterPages({
          run: (_, body) => manager(body),
          gateway: app.runtime.linkChanges,
        });
        const change = async (which: 'offer' | 'contact', to = dearer) => {
          const at = pages.ask(EST, which, id, to);
          return pages.change(at).then(
            (answer) => answer.kind,
            (error: unknown) => String((error as { code?: unknown }).code),
          );
        };
        assert.match(
          JSON.stringify(await pages.look(pages.ask(EST, 'offer', id, dearer))),
          /Stays as it was/u,
        );
        assert.equal(await change('offer'), 'changed');
        assert.equal(
          Number(await at(EST, id, 'amount')),
          980,
          'a link changed later took an approved 980.00 to 1,020.00',
        );
        assert.equal(await change('contact'), 'changed');
        assert.equal(await at(EST, id, 'words'), 'Offer B');
        assert.equal(Number(await at(EST, id, 'amount')), 980);
        // Once the approval is taken back a change fills the amount again.
        assert.equal(await press(`${EST}_action_reopen`, EST, id), 'succeeded');
        assert.equal(await change('offer', third), 'changed');
        assert.equal(Number(await at(EST, id, 'amount')), 1050);
      },
      [
        ...design,
        [link(EST, 'Offer', RATE), link(EST, 'Contact', RATE)],
        [
          starts('amount', 'offer', 'per_hour'),
          starts('words', 'contact', 'name'),
        ],
        [mayChange(EST, ['offer', 'contact'])],
      ],
    ),
);

test(
  'BATCH-281: a stage prepares no bill from an amount that was changed since the approval',
  { timeout: 900_000 },
  () =>
    withApprovedAmounts(
      'batch-281-approved-stage',
      async ({ make, approve, before, confirm, world }) => {
        const client = randomUUID();
        const made = await world.invoke('custom_client_create', {
          recordId: client,
          values: { [field('custom_client_name')]: 'Ruben Oak' },
          relations: {},
        });
        assert.equal(made.outcome, 'succeeded');
        const job = async () => {
          const id = await make(
            JOB,
            { name: 'J', currency: 'CAD' },
            { client },
          );
          const line = await make(
            LINE,
            { line_number: '1', item: 'Weld', price: '980' },
            { parent: id },
          );
          await approve(`${JOB}_action_approve`, JOB, id);
          return { id, line };
        };
        const bills = async () =>
          (await world.list('northstar.app:query.custom_invoice_list')).length;
        const send = `${JOB}_action_send`;
        const good = await job();
        assert.equal(await confirm(send, good.id), 'succeeded');
        assert.equal(await bills(), 1);

        const { id, line } = await job();
        await before(LINE, line, 'price', '1020');
        const told = await confirm(send, id).catch((error: unknown) =>
          String(error),
        );
        assert.match(
          told,
          new RegExp(`${KEPT}|Approved at 980\\.00`, 'u'),
          'a stage billed 1,020.00 on an approval of 980.00',
        );
        assert.equal(await bills(), 1);
      },
      [
        ...billing,
        [
          {
            kind: 'addLinkedStep',
            entity: entity(JOB),
            action: 'Send',
            operation: `northstar.app:operation.${JOB}_invoice_generate`,
          },
        ],
      ],
    ),
);
