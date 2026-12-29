// postgres-suite: postgres-838 (estimate 420 s)
/**
 * ROLE-SEND-1 on PostgreSQL (review of the code): what a person by the tick
 * may send a customer is what opens for that person. A price copied from the
 * customer's own, one made of what an item costs, and a total of what a role
 * does not see are kept back on the page and by the paper; so no link carries
 * them, to read or to sign, and no request sent past the page does either.
 *
 * Tutoring, engraving and catering are test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { withCustomerLink } from '../helpers/customer-link-fixture.js';
import { pdfLayout } from '../helpers/document-email-changes.js';
import { shippedApplication } from '../helpers/design-in-use.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { ARRIVAL, supplyChanges } from '../helpers/part-for-record-designs.js';
import { deskAndOwner } from '../helpers/role-sends-desk.js';

const N = 'northstar.app:';
const field = (local: string) => `${N}field.${local}`;
const relation = (local: string) => `${N}relation.${local}`;
const entity = (local: string) => `${N}entity.${local}`;
const cad = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
const link = (of: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(target),
  label,
  required: false,
  ...(target === 'party' && { recipientScope: 'tenantShared' }),
});
const TICKS = ['customers', 'makePapers', 'sendPapers'] as const;
/** Each type prints its total alone, and is sent to read and to sign. */
const KINDS = {
  lesson: 'custom_lesson',
  plate: 'custom_plate',
  dinner: 'custom_dinner',
} as const;
type Kind = keyof typeof KINDS;
const typed = (of: Kind, price: string) => [
  {
    kind: 'addRecordType',
    label: { lesson: 'Lesson', plate: 'Plate', dinner: 'Dinner' }[of],
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      cad(price),
      { label: 'Count', type: 'decimal', scale: 2 },
      cad('Total'),
    ],
  },
  link(KINDS[of], 'Customer', 'party'),
];
const papersOf = (of: Kind, price: string) => {
  const local = KINDS[of];
  const paper = pdfLayout(
    local,
    `${local}_offer`,
    'Offer',
    'quote',
    [
      { fieldId: field(`${local}_name`), label: 'Reference' },
      { fieldId: field(`${local}_total`), label: 'Total' },
    ],
    `${local}_name`,
  );
  return {
    paper,
    patches: [
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(local),
        value: {
          kind: 'derived',
          fieldId: field(`${local}_total`),
          expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: field(`${local}_${price}`) },
            right: { kind: 'field', fieldId: field(`${local}_count`) },
          },
        },
      },
      paper,
      {
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'signature',
        entityId: entity(local),
        fieldId: field(`${local}_customer_signature`),
        label: 'Customer signature',
        source: { kind: 'template', templateId: paper.templateId },
        consent: {
          consentId: `${N}consent.${local}`,
          revision: 1,
          locale: 'en-CA',
          title: 'Offer consent',
          text: 'By typing my name and pressing Sign I agree to this offer.',
        },
        order: 'sequential',
        signers: [
          {
            position: 1,
            roleId: `${N}signer.customer`,
            label: 'Customer',
            party: {
              kind: 'contact',
              relationId: relation(`${local}_customer`),
            },
            capacityLabel: 'Authorized representative',
          },
        ],
        completion: { kind: 'none' },
      },
    ],
  };
};
const LESSON = papersOf('lesson', 'hourly_price');
const PLATE = papersOf('plate', 'selling_price');
const DINNER = papersOf('dinner', 'rate');
const MADE = { lesson: LESSON, plate: PLATE, dinner: DINNER };
/** Who works with items and stock, and what the query of item costs reads once
 * the company has arrivals of its own that bring goods in at a cost. */
const STOCK_READS = ['item', 'inventory_movement'];
const COST_READS = [...STOCK_READS, ARRIVAL, `${ARRIVAL}_lines`];
const PRICE_LISTS = ['price_list', 'price_list_entry', 'price_list_assignment'];

test(
  'a role sends no price it may not see, by any link',
  { timeout: 1_500_000 },
  async (t) =>
    withCustomerLink('role-sends-prices', async (f) => {
      const { world } = f;
      const live = (...patches: readonly object[]) =>
        f.live({ kind: 'changeSet', patches });
      await live(
        {
          kind: 'addField',
          entity: entity('party'),
          field: cad('Hourly price'),
        },
        ...typed('lesson', 'Hourly price'),
        ...typed('plate', 'Selling price'),
        ...typed('dinner', 'Rate'),
        link(KINDS.plate, 'Item', 'item'),
        {
          kind: 'addRecordType',
          label: 'Markups',
          companyOwnership: 'entityOwned',
          fields: [
            { label: 'Name', type: 'text', required: true },
            cad('Cost up to'),
            { label: 'Percent', type: 'decimal', scale: 2 },
          ],
        },
      );
      await live(
        ...Object.values(MADE).flatMap(({ patches }) => patches),
        {
          kind: 'declareStartingValue',
          entity: entity(KINDS.lesson),
          fieldId: field('custom_lesson_hourly_price'),
          from: `${relation('custom_lesson_customer')} ${field('custom_party_hourly_price')}`,
        },
        {
          kind: 'declareStartingValue',
          entity: entity(KINDS.plate),
          fieldId: field('custom_plate_selling_price'),
          from: `${relation('custom_plate_item')} ${field('item_standard_cost_cad')}`,
          markUp: [
            'entity.custom_markups',
            'field.custom_markups_cost_up_to',
            'field.custom_markups_percent',
          ]
            .map((one) => N + one)
            .join(' '),
        },
      );
      const targets =
        (await f.customize.service.targets()).customerLinkTargets ?? [];
      const drafted = (of: Kind, label: string, more: object = {}) =>
        draftCustomerLink(targets, {
          kind: 'declareCustomerLink',
          revisionId: MADE[of].paper.revisionId,
          label,
          contactRelationId: relation(`${KINDS[of]}_customer`),
          maximumLifetimeHours: 2,
          ...more,
        } as never);
      const both = (of: Kind) => ({
        read: drafted(of, 'Read the offer'),
        sign: drafted(of, 'Sign the offer', {
          signatureFieldId: field(`${KINDS[of]}_customer_signature`),
        }),
      });
      const links = {
        lesson: both('lesson'),
        plate: both('plate'),
        dinner: both('dinner'),
      };
      const hides = (of: Kind, price: string) => ({
        kind: 'declareRoleReads',
        roleKey: 'mechanic-driver',
        entity: entity(KINDS[of]),
        hiddenFields: [field(`${KINDS[of]}_${price}`)],
      });
      await live(
        ...(['lesson', 'plate'] as const).flatMap((of) => [
          links[of].read,
          links[of].sign,
        ]),
        // An installed role does not see the rate, from which the total comes.
        hides('dinner', 'rate'),
      );
      const desk = await deskAndOwner(
        f,
        Object.fromEntries(
          (Object.keys(KINDS) as Kind[]).flatMap((of) =>
            Object.values(links[of]).map(({ definitionId }) => [
              definitionId,
              of,
            ]),
          ),
        ),
      );
      const { papers, press, refused, access, grants } = desk;
      const { hold } = papers;
      const { revision } = await world.read('party', f.morgan);
      const priced = await world.invoke('party_update', {
        recordId: f.morgan,
        expectedRevision: revision,
        patch: { [field('custom_party_hourly_price')]: '85' },
      });
      assert.equal(priced.outcome, 'succeeded', JSON.stringify(priced));
      await world.create('custom_markups', { name: 'All', percent: '60' });
      const item = randomUUID();
      const stocked = await world.invoke('item_create', {
        recordId: item,
        values: Object.fromEntries(
          Object.entries({
            sku: 'BRASS-7',
            name: 'Brass blank',
            standard_cost_cad: '20',
            price_cad: '25',
            base_unit: 'EA',
            description: 'Test blank',
          }).map(([key, value]) => [field(`item_${key}`), value]),
        ),
        relations: {},
      });
      assert.equal(stocked.outcome, 'succeeded', JSON.stringify(stocked));

      /** Not offered on the page, and not sent past it, to read or to sign. */
      const keptBack = async (of: Kind, record: string, version: string) => {
        const { commands, events } = await access(of, record);
        assert.deepEqual(
          commands.map(({ versions }) => versions),
          [[], []],
          'the page offers it',
        );
        assert.ok(events.every(({ paper }) => paper === null));
        const before = (await grants(record)).length;
        for (const [action, one] of [
          ['issue', links[of].read],
          ['request-signature', links[of].sign],
        ] as const)
          await refused(
            { action, record, version, definition: one.definitionId },
            `${of}: ${action} sent it`,
          );
        assert.equal((await grants(record)).length, before);
      };
      /** Both ways, once the person may see what is on it. */
      const goes = async (
        of: Kind,
        record: string,
        version: string,
        amount: RegExp,
      ) => {
        const read = desk.claimsOf(
          (
            await press({
              action: 'issue',
              record,
              version,
              definition: links[of].read.definitionId,
            })
          ).done,
        );
        const handle = await f.redeem(read, await f.account(f.morgan));
        assert.match(
          documentPdfText((await f.read(handle!)).rows[0]!.bytes),
          amount,
        );
        desk.claimsOf(
          (
            await press({
              action: 'request-signature',
              record,
              version,
              definition: links[of].sign.definitionId,
            })
          ).done,
        );
        return read.claims.grant;
      };
      const made = async (
        of: Kind,
        name: string,
        values: object,
        more = {},
      ) => {
        const { recordId } = await world.create(
          KINDS[of],
          { name, ...values } as never,
          { customer: f.morgan, ...more },
        );
        // The owner made the paper, and it lies with the record.
        const { linkId, versionId } = await papers.make(
          papers.at(of, recordId),
          MADE[of].paper,
          'manager',
        );
        return { recordId, linkId, versionId };
      };
      const first = await made('lesson', 'T-1', { count: '3' });
      await desk.enroll(first.recordId, links.lesson.sign.definitionId);

      await t.test('the price agreed with a customer: 85.00 × 3', async () => {
        const { recordId, versionId } = first;
        await hold([KINDS.lesson], TICKS);
        await keptBack('lesson', recordId, versionId);
        // Who may open files of every company still opens it, and sends it no
        // more than before.
        await hold([KINDS.lesson, 'legal_entity'], [...TICKS, 'openFiles'], {
          at: null,
        });
        const text = await papers.open(papers.at('lesson', recordId), first);
        assert.match(text, /255\.00/u);
        await keptBack('lesson', recordId, versionId);
        // Who reads the price lists sees it, and may send it.
        const role = await hold([KINDS.lesson, ...PRICE_LISTS], TICKS);
        const sent = await goes('lesson', recordId, versionId, /255\.00/u);
        // Taken away while the page is open: the yes on it sends nothing.
        const asked = {
          action: 'reissue',
          record: recordId,
          version: versionId,
          predecessor: sent,
          definition: links.lesson.read.definitionId,
        } as const;
        const read = await desk.review(asked);
        assert.ok(read.reviewed);
        await f.pool.query(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
            WHERE role_id=$1 AND permission_id=$2`,
          [role, `${N}permission.price_list_entry_read`],
        );
        const before = await grants(recordId);
        await assert.rejects(desk.confirm(asked, read));
        await refused(asked, 'sent again without the right');
        assert.deepEqual(await grants(recordId), before);
        // Ending what was sent shows nobody a price.
        assert.deepEqual(
          (await press({ ...asked, action: 'revoke', version: null })).done,
          { revoked: true },
        );
      });
      await t.test(
        'a price made of what an item costs: 20.00 + 60 %',
        async () => {
          const { recordId, versionId } = await made(
            'plate',
            'E-1',
            { count: '2' },
            { item },
          );
          // Nothing brings goods in at a cost yet: the owner, who typed the cost
          // of the item, made the paper; a role with every right there is on
          // items and stock is not told what the price is made of.
          for (const reads of [[], STOCK_READS]) {
            await hold([KINDS.plate, ...reads], TICKS);
            await keptBack('plate', recordId, versionId);
          }
          for (const change of supplyChanges(shippedApplication()))
            await f.live(change);
          await papers.design();
          await hold([KINDS.plate, ...STOCK_READS], TICKS);
          await keptBack('plate', recordId, versionId);
          await hold([KINDS.plate, ...COST_READS], TICKS);
          await goes('plate', recordId, versionId, /64\.00/u);
        },
      );
      await t.test('a total of what a role does not see', async () => {
        // No design has both, whichever the owner asks for first; so there is
        // no such paper to send. The figure is not in the answer either.
        for (const change of [
          links.dinner.read,
          links.dinner.sign,
          hides('plate', 'selling_price'),
        ]) {
          const answer = await f.customize.service.draft(
            change as never,
            'visualBuilder',
          );
          assert.equal(answer.status, 'refused', JSON.stringify(answer));
          assert.match(JSON.stringify(answer), /“Total”/u);
        }
      });
    }),
);
