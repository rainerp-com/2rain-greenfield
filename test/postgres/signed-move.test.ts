// postgres-suite: postgres-203 (estimate 240 s)
/**
 * SIGNED-MOVE-1: a person's move waits for the contact's signature on the
 * record as it is now. Both record types below are built through Customize;
 * no code names a business.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { draftSlotRetire } from '../../packages/customization/src/signature-slot-draft.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { signerOf } from '../helpers/signed-record.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const GUARD = 'MODULE_TRANSITION_GUARD_REFUSED';
const WAITS = `${GUARD}: Accept waits for the customer's signature on this version. If it was signed before the last change or move, void that signature, make a new PDF and ask again.`;
const EDIT_LOCKED = 'MODULE_OPERATION_PRECONDITION_REFUSED';

function design(local: string, label: string, lined: boolean) {
  const entity = id('entity.' + local);
  const lines = local + '_lines';
  const templateId = id(`template.${local}_sheet`);
  const slot = id(`field.${local}_customer_signature`);
  const name = id(`field.${local}_name`);
  return {
    slot,
    templateId,
    revisionId: id(`revision.${local}_sheet_1`),
    customer: id(`relation.${local}_customer`),
    printed: [name, ...(lined ? [id(`field.${lines}_description`)] : [])],
    patches: [
      {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity,
        target: id('entity.party'),
        label: 'Customer',
        recipientScope: 'tenantShared',
        required: false,
      },
      {
        kind: 'declareLifecycle',
        entity,
        initial: 'Quote',
        states: [
          { label: 'Quote' },
          { label: 'Offered' },
          { label: 'Accepted' },
          { label: 'Closed' },
        ],
        transitions: [
          { label: 'Offer', from: 'Quote', to: 'Offered' },
          { label: 'Revise', from: 'Offered', to: 'Quote' },
          { label: 'Accept', from: 'Offered', to: 'Accepted' },
          { label: 'Accept at once', from: 'Quote', to: 'Accepted' },
          { label: 'Close', from: 'Accepted', to: 'Closed' },
        ],
      },
      ...(lined
        ? [
            {
              kind: 'addLineTable',
              entity,
              label: 'Lines',
              fields: [{ label: 'Description', type: 'text', required: true }],
            },
          ]
        : []),
      {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId,
        revisionId: id(`revision.${local}_sheet_1`),
        previousRevisionId: null,
        entityId: entity,
        label,
        documentKind: 'quote',
        headerQueryId: id(`query.${local}_get`),
        identityFieldId: name,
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
          { kind: 'heading', text: label },
          { kind: 'field', label: 'Name', fieldId: name },
          ...(lined
            ? [
                {
                  kind: 'table',
                  label: 'Lines',
                  queryId: id(`query.${lines}_list`),
                  parentRelationId: id(`relation.${lines}_parent`),
                  currencyFieldId: null,
                  columns: [
                    {
                      fieldId: id(`field.${lines}_description`),
                      label: 'Description',
                    },
                  ],
                },
              ]
            : []),
        ],
        pageNumbers: true,
      },
      {
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'signature',
        entityId: entity,
        fieldId: slot,
        label: 'Customer signature',
        source: { kind: 'template', templateId },
        consent: {
          consentId: id(`consent.${local}`),
          revision: 1,
          locale: 'en-CA',
          title: `${label} consent`,
          text: 'By typing my name and pressing Sign I agree to the attached document.',
        },
        order: 'sequential',
        signers: [
          {
            position: 1,
            roleId: id(`signer.${local}_customer`),
            label: 'Customer',
            party: {
              kind: 'contact',
              relationId: id(`relation.${local}_customer`),
            },
            capacityLabel: 'Authorized representative',
          },
        ],
        completion: { kind: 'none' },
      },
      {
        kind: 'guardMove',
        entity,
        action: 'Accept',
        requires: { kind: 'signed', field: slot },
      },
    ],
  };
}

test(
  'a move waits for the signature on the record as it is now (SIGNED-MOVE-1)',
  { timeout: 1_200_000 },
  async (t) => {
    await withCustomerLink('signed-move', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      const PLAIN = 'custom_order_form';
      const LINED = 'custom_job_sheet';
      const designs = {
        [PLAIN]: design(PLAIN, 'Order Form', false),
        [LINED]: design(LINED, 'Job Sheet', true),
      };
      type Local = keyof typeof designs;
      const all = Object.values(designs);
      // Type, stages, document, slot and guard go live in one change.
      await f.live({
        kind: 'changeSet',
        patches: all.flatMap(({ patches }) => patches),
      });
      const targets =
        (await f.customize.service.targets()).customerLinkTargets ?? [];
      const links = all.map((d) =>
        draftCustomerLink(targets, {
          kind: 'declareCustomerLink',
          revisionId: d.revisionId,
          label: 'Send for signature',
          contactRelationId: d.customer,
          maximumLifetimeHours: 2,
          signatureFieldId: d.slot,
        }),
      );
      await f.live({ kind: 'changeSet', patches: links });
      const linkOf = (local: Local) =>
        links[local === PLAIN ? 0 : 1]!.definitionId;
      for (const [permission, resource] of [
        ...all.flatMap((d) =>
          d.printed.map((field) => [
            field.replace(':field.', ':permission.customer_disclose_'),
            field,
          ]),
        ),
        ...['view', 'download', 'void-signature'].map((name) => [
          'northstar.documents:permission.' + name,
          'northstar.documents:resource.attachments',
        ]),
      ])
        await f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [tenantId, environmentId, f.principalId, permission, resource],
        );

      const { request, sign, voidSignature } = signerOf(f);
      const create = async (local: string, name: string) =>
        (await f.world.create(local, { name }, { customer: f.morgan }))
          .recordId;
      const revisionOf = async (local: string, record: string) =>
        (await f.world.read(local, record)).revision;
      const attempt = async (operation: string, input: object) => {
        try {
          const result = await f.world.invoke(operation, input as never);
          return result.outcome;
        } catch (error) {
          const { code, message } = error as { code?: string; message: string };
          return message.startsWith(String(code))
            ? message
            : `${String(code)}: ${message}`;
        }
      };
      const move = async (local: string, record: string, action: string) =>
        attempt(`${local}_action_${action}`, {
          recordId: record,
          expectedRevision: await revisionOf(local, record),
        });
      const rename = async (local: string, record: string, name: string) =>
        attempt(`${local}_update`, {
          recordId: record,
          expectedRevision: await revisionOf(local, record),
          patch: { [id(`field.${local}_name`)]: name },
        });
      const publish = async (local: Local, record: string) =>
        (await f.publish(record, local, designs[local]!.templateId)).versionId;
      const signCurrent = async (local: Local, record: string) =>
        sign(
          await request(linkOf(local), record, await publish(local, record)),
        );
      const section = async (local: Local, record: string) =>
        (
          await f.app.runtime.entry.run({}, (view) =>
            f.app.runtime.documents!.signatures!(
              view,
              {
                surfaceId: id(`surface.${local}_detail`),
                recordId: record,
                companyId: company,
              },
              [],
            ),
          )
        ).lines[0]!;

      await t.test(
        'Accept is refused without a signature, and a person makes it once signed',
        async () => {
          const record = await create(PLAIN, 'First order');
          assert.equal(await move(PLAIN, record, 'offer'), 'succeeded');
          assert.equal(await move(PLAIN, record, 'accept'), WAITS, 'unsigned');
          const invite = await request(
            linkOf(PLAIN),
            record,
            await publish(PLAIN, record),
          );
          assert.equal(await move(PLAIN, record, 'accept'), WAITS, 'requested');
          const before = await revisionOf(PLAIN, record);
          await sign(invite);
          assert.equal(
            await revisionOf(PLAIN, record),
            before,
            'signing moved the record',
          );
          assert.equal(await move(PLAIN, record, 'accept'), 'succeeded');
        },
      );

      await t.test(
        'another record’s signature does not count, and every move into the state waits',
        async () => {
          const record = await create(PLAIN, 'Second order');
          assert.equal(
            await move(PLAIN, record, 'accept_at_once'),
            WAITS,
            'the other move into Accepted',
          );
        },
      );

      await t.test('a voided signature does not count', async () => {
        const record = await create(PLAIN, 'Voided order');
        await move(PLAIN, record, 'offer');
        const outcome = await signCurrent(PLAIN, record);
        await voidSignature(linkOf(PLAIN), record, outcome);
        assert.equal(await move(PLAIN, record, 'accept'), WAITS, 'voided');
        // A new signature after the void counts again.
        await signCurrent(PLAIN, record);
        assert.equal(await move(PLAIN, record, 'accept'), 'succeeded');
      });

      await t.test(
        'a void that is not yet committed holds the move, which then refuses',
        async () => {
          const record = await create(PLAIN, 'Void race');
          await move(PLAIN, record, 'offer');
          const outcome = await signCurrent(PLAIN, record);
          let settled = false;
          let accepting: Promise<string> = Promise.resolve('not started');
          await voidSignature(linkOf(PLAIN), record, outcome, async () => {
            accepting = move(PLAIN, record, 'accept').finally(() => {
              settled = true;
            });
            await new Promise((resolve) => setTimeout(resolve, 500));
            assert.equal(settled, false, 'the move did not wait for the void');
          });
          assert.equal(await accepting, WAITS, 'void race');
        },
      );

      await t.test(
        'a record changed after signing must be signed again',
        async () => {
          const record = await create(PLAIN, 'Revised order');
          await move(PLAIN, record, 'offer');
          const outcome = await signCurrent(PLAIN, record);
          assert.equal(await move(PLAIN, record, 'revise'), 'succeeded');
          assert.equal(
            (await section(PLAIN, record)).changedSince,
            false,
            'a move alone reads as changed terms',
          );
          assert.equal(await rename(PLAIN, record, 'New terms'), 'succeeded');
          assert.equal(await move(PLAIN, record, 'offer'), 'succeeded');
          assert.equal(await move(PLAIN, record, 'accept'), WAITS, 'revised');
          assert.equal(
            (await section(PLAIN, record)).changedSince,
            true,
            'changed terms read as unchanged',
          );
          await voidSignature(linkOf(PLAIN), record, outcome);
          await signCurrent(PLAIN, record);
          assert.equal(await move(PLAIN, record, 'accept'), 'succeeded');
        },
      );

      await t.test(
        'after Accept the terms cannot change, and the section does not say they did',
        async () => {
          const record = await create(PLAIN, 'Locked order');
          assert.equal(
            await rename(PLAIN, record, 'Locked order, priced'),
            'succeeded',
            'editable in the first state',
          );
          await move(PLAIN, record, 'offer');
          assert.equal(
            await rename(PLAIN, record, 'Changed while offered'),
            'succeeded',
            'editable until the move that waits',
          );
          await signCurrent(PLAIN, record);
          // An edit in the same stage after signing asks for a new signature.
          const early = (await section(PLAIN, record)).outcomes.at(-1)!;
          assert.equal(
            await rename(PLAIN, record, 'Changed after signing'),
            'succeeded',
          );
          assert.equal(await move(PLAIN, record, 'accept'), WAITS, 'edited');
          await voidSignature(linkOf(PLAIN), record, early.outcomeId);
          await signCurrent(PLAIN, record);
          assert.equal(await move(PLAIN, record, 'accept'), 'succeeded');
          assert.match(
            await rename(PLAIN, record, 'Changed after accept'),
            new RegExp(EDIT_LOCKED, 'u'),
            'terms changed after Accept',
          );
          assert.equal(await move(PLAIN, record, 'close'), 'succeeded');
          assert.match(
            await rename(PLAIN, record, 'Changed after close'),
            new RegExp(EDIT_LOCKED, 'u'),
            'terms changed after Close',
          );
          const line = await section(PLAIN, record);
          assert.equal(line.status, 'complete');
          assert.equal(line.changedSince, false, 'moves read as changed terms');
        },
      );

      await t.test(
        'printed lines count: a line changed or added after signing needs a new signature',
        async () => {
          const lines = LINED + '_lines';
          const record = await create(LINED, 'Lined job');
          const addLine = (number: string, description: string) =>
            f.world.create(
              lines,
              { line_number: number, description },
              { parent: record },
            );
          await addLine('1', 'Scissor lift');
          const outcome = await signCurrent(LINED, record);
          await addLine('2', 'Extra harness');
          assert.equal(
            await move(LINED, record, 'accept_at_once'),
            WAITS,
            'a line was added after signing',
          );
          await voidSignature(linkOf(LINED), record, outcome);
          await signCurrent(LINED, record);
          assert.equal(
            await move(LINED, record, 'accept_at_once'),
            'succeeded',
            'two signed lines',
          );
        },
      );

      // Review B1: the type and its records come first, the signature later.
      await t.test(
        'a slot alone freezes no record; its rule fixes the accepted ones, and retiring both frees them',
        async () => {
          const WORK = 'custom_work_order';
          const work = design(WORK, 'Work Order', false);
          const at = (index: number) => work.patches.at(index)!;
          await f.live({
            kind: 'changeSet',
            patches: work.patches.slice(0, -2),
          });
          const offered = await create(WORK, 'Work in progress');
          const accepted = await create(WORK, 'Work accepted');
          assert.equal(await move(WORK, offered, 'offer'), 'succeeded');
          assert.equal(
            await move(WORK, accepted, 'accept_at_once'),
            'succeeded',
          );
          const edits = async () => [
            await rename(WORK, offered, 'Edited ' + randomUUID()),
            await rename(WORK, accepted, 'Edited ' + randomUUID()),
          ];
          await f.live(at(-2));
          assert.deepEqual(
            await edits(),
            ['succeeded', 'succeeded'],
            'a slot froze records already past the first stage',
          );
          await f.live(at(-1));
          const [first, second] = await edits();
          assert.equal(first, 'succeeded', 'the rule froze a stage before it');
          assert.match(
            second!,
            new RegExp(EDIT_LOCKED, 'u'),
            'an accepted record can still change',
          );
          const { signatureSlots } = await f.customize.service.targets();
          await f.live(
            draftSlotRetire({}, signatureSlots ?? [], work.slot) as object,
          );
          assert.deepEqual(
            await edits(),
            ['succeeded', 'succeeded'],
            'the records stayed frozen after the slot was retired',
          );
          const unsigned = await create(WORK, 'Work without a signature');
          assert.equal(
            await move(WORK, unsigned, 'accept_at_once'),
            'succeeded',
          );
        },
      );

      await t.test(
        'the reader answers for the moved record’s own company, to the module runtime only',
        async () => {
          const record = await create(PLAIN, 'Company order');
          await signCurrent(PLAIN, record);
          const answer = async (
            scope: string,
            tenant = tenantId,
            slot = designs[PLAIN].slot,
          ) => {
            const client = await f.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)",
                [tenant, environmentId],
              );
              await client.query('SET LOCAL ROLE north_star_module_runtime');
              return (
                await client.query<{ signed: boolean }>(
                  'SELECT north_star_internal.transition_guard_signature($1,$2,$3,$4) AS signed',
                  [id('entity.' + PLAIN), scope, record, slot],
                )
              ).rows[0]!.signed;
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          };
          assert.equal(await answer(company), true, 'its own company');
          assert.equal(
            await answer(randomUUID()),
            false,
            'another company’s signature counted',
          );
          assert.equal(
            await answer(company, tenantId, designs[LINED].slot),
            false,
            'another slot’s signature counted',
          );
          assert.equal(await answer('shared'), false);
          assert.equal(await answer(company, randomUUID()), false);
          const { rows } = await f.pool.query<{ role: string }>(
            `SELECT r.rolname AS role FROM pg_roles r
              WHERE NOT r.rolsuper AND r.rolname LIKE 'north\\_star%'
                AND has_function_privilege(r.oid,'north_star_internal.transition_guard_signature(text,text,uuid,text)','EXECUTE')
                AND NOT pg_has_role(r.oid,'north_star_module_runtime','MEMBER')`,
          );
          assert.deepEqual(rows, [], 'another login may read signatures');
        },
      );
    });
  },
);
