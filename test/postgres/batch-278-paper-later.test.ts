// postgres-suite: postgres-729 (estimate 420 s)
/**
 * BATCH-278: PAPER-NAMES-1 with LINK-SET-LATER-S3. A paper that prints the name
 * of a record's customer leaves "Change customer" open. Through a customer's
 * link that name still needs its own right, and a paper of the customer before
 * is neither offered nor opened. Words and amounts are test data only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { customerDisclosePermission } from '../../packages/canonical-model/src/document-template-schema.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { mayChange } from '../helpers/link-later-change.js';
import {
  entity,
  field,
  LINES,
  openLinkLaterShop,
  ORDERS,
  relation,
  SHOP_STEPS,
} from '../helpers/link-later-shop.js';
import {
  effects,
  linkLaterPages,
  reasonOf,
  type Preview,
} from '../helpers/link-later-world.js';
import { paperTargets, via } from '../helpers/paper-names-design.js';

const NAME = 'northstar.app:field.party_name';

test(
  'a paper with the customer’s name: his right, and only his paper',
  { timeout: 900_000 },
  () =>
    withCustomerLink('batch-278-paper-later', async (f) => {
      const own = (kind: string, name: string) =>
        `northstar.app:${kind}.${f.local}_${name}`;
      const card = `northstar.app:entity.${f.local}`;
      const customer = own('relation', 'customer');
      await f.live({
        kind: 'addLink',
        entity: card,
        target: 'northstar.app:entity.party',
        label: 'Customer',
        required: false,
      });
      const paper = {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: 'northstar.app:template.custom_named_sheet',
        revisionId: 'northstar.app:revision.custom_named_sheet_1',
        previousRevisionId: null,
        entityId: card,
        label: 'Sheet with a name',
        documentKind: 'workOrder',
        headerQueryId: `northstar.app:query.${f.local}_get`,
        identityFieldId: own('field', 'name'),
        currencyFieldId: null,
        format: {
          locale: 'en-CA',
          timeZone: 'America/Edmonton',
          currency: 'CAD',
          dateStyle: 'medium',
          numberGrouping: true,
          pageSize: 'LETTER',
        },
        layout: [
          { kind: 'field', label: 'Progress', fieldId: own('field', 'name') },
          {
            kind: 'field',
            label: 'Customer · Name',
            fieldId: NAME,
            via: [
              {
                relationId: customer,
                queryId: 'northstar.app:query.party_list',
              },
            ],
          },
        ],
        pageNumbers: true,
      };
      await f.live(paper);
      const link = draftCustomerLink(
        (await f.customize.service.targets()).customerLinkTargets ?? [],
        {
          kind: 'declareCustomerLink',
          revisionId: paper.revisionId,
          label: 'Named sheet',
          contactRelationId: own('relation', 'recipient'),
          maximumLifetimeHours: 2,
        },
      );
      await f.live(link);
      // The paper is there first: the choice is still offered, and taken.
      await f.live(mayChange(f.local, ['customer']));

      const sheet = (
        await f.world.create(
          f.local,
          { name: 'Pump 4' },
          { recipient: f.morgan, customer: f.morgan },
        )
      ).recordId;
      const publish = async () =>
        (await f.publish(sheet, f.local, paper.templateId)).versionId;
      const send = (version: string) =>
        f.staffAction(
          'issue',
          sheet,
          version,
          null,
          company,
          link.definitionId,
        );
      const text = async (versionId: string) =>
        documentPdfText(
          (
            await f.pool.query<{ bytes: Buffer }>(
              `SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                 USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`,
              [versionId],
            )
          ).rows[0]!.bytes,
        );
      const right = (revoked: string) =>
        f.pool.query(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked} WHERE permission_id=$1`,
          [customerDisclosePermission(NAME)],
        );

      await f.enroll(sheet, 'enroll-start', company, link.definitionId);
      const forMorgan = await publish();
      assert.match(await text(forMorgan), /Customer · Name: Morgan Ellison/u);
      assert.ok((await right('clock_timestamp()')).rowCount);
      await assert.rejects(
        send(forMorgan),
        undefined,
        'a name nobody may show a customer went out',
      );
      await right('NULL');
      const invitation = await send(forMorgan);
      const token = new URLSearchParams(
        new URL(invitation.contactInvitation!).hash.slice(1),
      ).get('invite')!;
      const handle = await f.redeem(
        {
          url: invitation.contactInvitation!,
          claims: f.identity.invitations.read(token, f.realm.origin),
        },
        await f.account(f.morgan),
      );
      assert.ok(handle);
      assert.equal((await f.read(handle)).rows.length, 1);

      const pages = linkLaterPages({
        run: (_actor, body) => f.app.runtime.entry.run({}, body),
        gateway: f.app.runtime.linkChanges,
      });
      const at = pages.ask(f.local, 'customer', sheet, f.taylor, company);
      const seen = await pages.look(at);
      assert.equal(seen.kind, 'preview', JSON.stringify(seen));
      const { stops, papers } = seen as Preview;
      assert.deepEqual({ stops, papers }, { stops: 1, papers: 1 });
      assert.equal(reasonOf(await pages.yes(at, seen as Preview)), 'changed');
      assert.equal(
        (await f.read(handle)).rows.length,
        0,
        'the paper of the customer before is opened',
      );
      await assert.rejects(send(forMorgan));

      const forTaylor = await publish();
      assert.match(await text(forTaylor), /Customer · Name: Taylor Brooks/u);
      await right('clock_timestamp()');
      await assert.rejects(
        send(forTaylor),
        undefined,
        'the name of the new customer went out without the right',
      );
      await right('NULL');
      assert.ok((await send(forTaylor)).contactInvitation);
    }),
);

test(
  'an order whose paper names its customer goes to another one',
  { timeout: 900_000 },
  async () => {
    const s = await openLinkLaterShop('batch-278-named-order', [
      ...SHOP_STEPS,
      {
        name: 'An order paper with the customer’s name',
        draft: (authored) =>
          draftDocumentTemplate(paperTargets(authored), {
            kind: 'addDocumentTemplateRevision',
            entity: entity(ORDERS),
            templateEdit: {
              label: 'Order paper',
              documentKind: 'workOrder',
              identityField: field(`${ORDERS}_name`),
              fields: [
                field(`${ORDERS}_name`),
                via(relation(`${ORDERS}_customer`), NAME),
              ],
              format: { currency: 'CAD' },
            },
          }),
      },
    ]);
    const { prices: p, pages } = s;
    const maple = await s.party('Maple Farm');
    const oak = await s.party('Oak Hill');
    const bolt = await p.item('Bolt', { price_cad: '11' });
    await p.priceList('A', {
      of: bolt,
      prices: [['1', '9']],
      customers: [maple, oak],
    });
    await p.priceList('B', {
      of: bolt,
      priority: '20',
      prices: [['1', '8.5']],
      customers: [maple],
    });
    const id = await p.order(maple, '2026-07-02');
    const line = await p.line(id, bolt, '12');
    assert.deepEqual((await p.shown(line)).slice(0, 2), ['8.50', '102.00']);
    const at = pages.ask(ORDERS, 'customer', id, oak);
    const seen = await pages.look(at);
    assert.deepEqual(effects(seen).Customer, [
      'Maple Farm (K-1)',
      'Oak Hill (K-2)',
    ]);
    assert.equal(reasonOf(await pages.yes(at, seen as Preview)), 'changed');
    assert.deepEqual((await p.shown(line)).slice(0, 2), ['9.00', '108.00']);
    assert.equal(await s.names(ORDERS, id, 'customer'), oak);
    assert.ok(await s.read(LINES, line));
  },
);
