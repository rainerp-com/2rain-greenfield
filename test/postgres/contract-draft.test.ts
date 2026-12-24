// postgres-suite: postgres-239 (estimate 240 s)
/**
 * CONTRACT-DRAFT-1: a record type with a booked period and an amount, its
 * contract and the move that waits for the signature go live in one change,
 * drafted by `contractMembers`. The document prints the agreed times and the
 * amount, the customer reads exactly it, and the move follows the signature.
 * The passkey result is supplied, as in signed-move.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import {
  applyCustomizationPatches,
  contractConsentId,
  contractMembers,
  draftBookedRecord,
  matchesContract,
  type ContractChoice,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  readReceiptBundle,
  writeReceiptBundle,
} from '../../packages/postgres-provider/src/stored-zip.js';
import { withCustomerLink } from '../helpers/customer-link-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { signerOf } from '../helpers/signed-record.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const LOCAL = 'custom_field_jobs';
const JOB = id('entity.' + LOCAL);
const field = (local: string) => id(`field.${LOCAL}_${local}`);
const WAITS =
  "Agree waits for the customer's signature on this version. If it was signed before the last change or move, void that signature, make a new PDF and ask again.";
const choice: ContractChoice = {
  title: 'Service agreement',
  text: 'We do the work named here at the times named here.',
  fields: [
    'Starts at',
    'Ends at',
    'Agreed price',
    'Currency',
    'Security deposit',
  ],
  number: null,
  signsAs: 'Customer',
  consentTitle: 'Service agreement consent',
  consentText: 'I agree to the terms of this service agreement.',
  slotName: 'Customer signature',
  action: 'Agree',
};
/** A second document of the same type, whose customer is shown the name. */
const named: ContractChoice = {
  title: 'Completion note',
  text: '',
  fields: ['Name'],
  number: 'Name',
  signsAs: 'Customer',
  consentTitle: 'Completion note consent',
  consentText: 'I agree that the work named here is complete.',
  slotName: 'Completion signature',
  action: 'Finish',
};

test(
  'one change makes a record, its contract and the wait for the signature (CONTRACT-DRAFT-1)',
  { timeout: 1_200_000 },
  async (t) => {
    await withCustomerLink('contract-draft', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      // Its IDs follow from its own names, not from what else is live.
      const live = JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as Record<string, unknown>;
      const booked = draftBookedRecord(live, {
        label: 'Field jobs',
        customer: { target: id('entity.party'), label: 'Customer' },
        booked: { newLabel: 'Vehicles' },
      }) as Extract<CustomizationPatch, { kind: 'changeSet' }>;
      const type = [
        ...booked.patches.map((m) =>
          m.kind === 'addLink' && m.entity === JOB
            ? { ...m, recipientScope: 'tenantShared' }
            : m.kind === 'addRecordType' && m.label === 'Field jobs'
              ? {
                  ...m,
                  fields: [
                    ...m.fields,
                    {
                      label: 'Agreed price',
                      type: 'money',
                      currency: { kind: 'stored', fieldLabel: 'Currency' },
                    },
                    {
                      label: 'Security deposit',
                      type: 'money',
                      currency: { kind: 'fixed', code: 'USD' },
                    },
                  ],
                }
              : m,
        ),
        {
          kind: 'declareLifecycle',
          entity: JOB,
          initial: 'Draft',
          states: [
            { label: 'Draft' },
            { label: 'Agreed' },
            { label: 'Finished' },
          ],
          transitions: [
            { label: 'Agree', from: 'Draft', to: 'Agreed' },
            { label: 'Finish', from: 'Agreed', to: 'Finished' },
          ],
        },
      ];
      const applied = applyCustomizationPatches(
        live,
        [{ kind: 'changeSet', patches: type } as unknown as CustomizationPatch],
        undefined,
        true,
      );
      assert.ok(applied.status === 'applied', JSON.stringify(applied));
      const plan = await f.customize.service.nextConsentRevision(
        contractConsentId(applied.authored, JOB, choice),
        0,
      );
      assert.ok(plan, 'the server names the consent revision');
      const contract = contractMembers(
        applied.authored,
        JOB,
        choice,
        plan.next,
      );
      const second = applyCustomizationPatches(
        live,
        [
          {
            kind: 'changeSet',
            patches: [...type, ...contract],
          } as unknown as CustomizationPatch,
        ],
        undefined,
        true,
      );
      assert.ok(second.status === 'applied', JSON.stringify(second));
      const completion = contractMembers(second.authored, JOB, named, 1);
      await f.live({
        kind: 'changeSet',
        patches: [...type, ...contract, ...completion],
      });
      assert.ok(matchesContract(applied.authored, JOB, contract));

      const grant = (permission: string, resource: string) =>
        f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [tenantId, environmentId, f.principalId, permission, resource],
        );
      const disclose = (local: string) =>
        grant(
          field(local).replace(':field.', ':permission.customer_disclose_'),
          field(local),
        );
      for (const local of [
        // Not the name: nobody chose to print it, so nothing asks for it.
        'starts_at',
        'ends_at',
        'agreed_price',
        'currency',
        'security_deposit',
      ])
        await disclose(local);
      for (const name of ['view', 'download'])
        await grant(
          'northstar.documents:permission.' + name,
          'northstar.documents:resource.attachments',
        );

      const [template, , link] = contract as unknown as [
        { templateId: string },
        unknown,
        { definitionId: string },
      ];
      const { request, sign } = signerOf(f);
      const at = (civil: string) => ({
        schemaVersion: DATE_TIME_VALUE_VERSION,
        civil,
      });
      const record = (
        await f.world.create(
          LOCAL,
          {
            name: 'Roof repair',
            currency: 'CAD',
            agreed_price: '1450.25',
            security_deposit: '300',
            starts_at: at('2027-03-08T09:30'),
            ends_at: at('2027-03-09T17:00'),
          },
          { customer: f.morgan },
        )
      ).recordId;
      const move = async (action: 'agree' | 'finish') => {
        try {
          return (
            await f.world.invoke(`${LOCAL}_action_${action}`, {
              recordId: record,
              expectedRevision: (await f.world.read(LOCAL, record)).revision,
            } as never)
          ).outcome;
        } catch (error) {
          return (error as Error).message;
        }
      };
      const agree = () => move('agree');
      /** The stored receipt, byte for byte what "Download signed receipt"
       * packs as receipt.json (contact-http.ts, `receipt-bundle`). */
      const downloaded = async (invited: { handle: string; grant: string }) => {
        const { rows } = await f.reader.query<{
          kind: string;
          receipt: Buffer;
        }>(
          'SELECT * FROM platform.contact_signature_receipts($1,$2,$3,$4,$5,true)',
          [
            tenantId,
            environmentId,
            digest(invited.handle),
            f.realm.generation,
            invited.grant,
          ],
        );
        const packed = readReceiptBundle(
          writeReceiptBundle({
            pdf: Buffer.from('%PDF-'),
            receipt: rows.find((row) => row.kind === 'signed')!.receipt,
            seals: [],
            keys: [],
            verifyText: '',
          }),
        );
        return packed.receipt.toString('utf8');
      };
      const recordNamed = (receipt: string) =>
        (JSON.parse(receipt) as { record: { displayId: string } }).record
          .displayId;
      const version = (await f.publish(record, LOCAL, template.templateId))
        .versionId;

      const invite = await request(link.definitionId, record, version);

      await t.test(
        'a printed time without its own permission shows the customer nothing',
        async () => {
          const withdrawn = await f.pool.query(
            'DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) RETURNING 1',
            [
              tenantId,
              environmentId,
              field('starts_at').replace(
                ':field.',
                ':permission.customer_disclose_',
              ),
            ],
          );
          assert.ok(withdrawn.rowCount, 'the time had its own permission');
          assert.equal((await f.read(invite.handle)).rows.length, 0);
          await disclose('starts_at');
        },
      );

      await t.test(
        'the customer reads the agreed times, the amount and its currency, and signs',
        async () => {
          assert.equal(await agree(), WAITS, 'unsigned');
          const { rows } = await f.read(invite.handle);
          assert.equal(rows.length, 1, 'the customer reads the document');
          const printed = documentPdfText(rows[0]!.bytes);
          for (const words of [
            'Service agreement',
            choice.text,
            'Starts at: March 8, 2027, 09:30 UTC-06:00 America/Edmonton',
            'Ends at: March 9, 2027, 17:00 UTC-06:00 America/Edmonton',
            'Agreed price: 1,450.25',
            'Currency: CAD',
            'Security deposit (USD): 300',
          ])
            assert.ok(printed.includes(words), `${words} in:\n${printed}`);
          assert.ok(
            !printed.includes('Roof repair'),
            'the customer reads a name nobody chose to print',
          );
          assert.equal(await agree(), WAITS, 'read, not signed');
          await sign(invite);
          assert.equal(await agree(), 'succeeded');
        },
      );

      await t.test(
        'the downloaded receipt names the record only when its name was chosen',
        async () => {
          const receipt = await downloaded(invite);
          assert.ok(
            !receipt.includes('Roof repair'),
            'the receipt gives the customer a name nobody chose',
          );
          assert.equal(recordNamed(receipt), record);

          const [note, , noteLink] = completion as unknown as [
            { templateId: string },
            unknown,
            { definitionId: string },
          ];
          await disclose('name');
          assert.ok(
            !(await downloaded(invite)).includes('Roof repair'),
            'a stored receipt changed',
          );
          const printed = (await f.publish(record, LOCAL, note.templateId))
            .versionId;
          const asked = await request(noteLink.definitionId, record, printed);
          await sign(asked);
          assert.equal(
            recordNamed(await downloaded(asked)),
            'Roof repair',
            'a chosen name is missing from the receipt',
          );
          assert.equal(await move('finish'), 'succeeded');
        },
      );
    });
  },
);
