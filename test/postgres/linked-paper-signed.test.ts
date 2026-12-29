// postgres-suite: postgres-430 (estimate 300 s)
/**
 * PAPERS-LINKED-1: the customer's links use the same paper. The customer reads
 * the linked sections, their lines and the worked-out total, signs, and the
 * move that waits for it goes through; a section changed before the answer asks
 * for a new paper, one changed after leaves the signed copy as it was.
 */
import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
} from '../../packages/canonical-model/src/shared-names.js';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  customerDisclosePermission,
  templateFieldIds,
} from '../../packages/canonical-model/src/document-template-schema.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { HIRE, JOB, stageField } from '../helpers/linked-paper-design.js';
import { signerOf } from '../helpers/signed-record.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const PARTY_NAME = id('field.party_name');
/** COST-LATER-1: what this customer agreed to pay, which few may read. */
const OWN_RATE = id('field.custom_party_own_rate');
const WAITS =
  /Agree waits for the customer's signature on this version\. If it was signed before the last change or move, void that signature, make a new PDF and ask again\./u;

test(
  'the customer reads, signs and answers a paper of linked records',
  { timeout: 1_200_000 },
  async (t) => {
    await withCustomerLink('linked-paper-signed', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      const live = JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as Record<string, unknown>;
      const type = [
        ...JOB.type,
        ...HIRE.type,
        {
          kind: 'addField',
          entity: id('entity.party'),
          field: {
            label: 'Own rate',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
        },
      ];
      const applied = applyCustomizationPatches(
        live,
        [{ kind: 'changeSet', patches: type } as unknown as CustomizationPatch],
        undefined,
        true,
      );
      assert.ok(applied.status === 'applied', JSON.stringify(applied));
      // PAPER-NAMES-1: and the name of the customer, through the link.
      const signed = JOB.paper(applied.authored, {
        ...JOB.edit,
        fields: [
          ...JOB.edit.fields,
          `${JOB.customer}>${PARTY_NAME}`,
          `${JOB.customer}>${OWN_RATE}`,
        ],
      });
      const answered = HIRE.paper(applied.authored);
      // The owner names no stage to leave out, so each stands on the paper.
      const staged = HIRE.paper(applied.authored, {
        ...HIRE.edit,
        label: 'Every delivery',
        linked: { ...HIRE.edit.linked, leaveOutStages: [] },
      });
      await f.live({
        kind: 'changeSet',
        patches: [
          ...type,
          signed,
          answered,
          staged,
          {
            kind: 'addDocumentField',
            schemaVersion: 'northstar.document-field/v1',
            type: 'signature',
            entityId: JOB.entity,
            fieldId: JOB.slot,
            label: 'Customer signature',
            source: { kind: 'template', templateId: signed.templateId },
            consent: {
              consentId: id('consent.custom_job'),
              revision: 1,
              locale: 'en-CA',
              title: 'Job consent',
              text: 'By typing my name and pressing Sign I agree to the attached document.',
            },
            order: 'sequential',
            signers: [
              {
                position: 1,
                roleId: id('signer.custom_job_customer'),
                label: 'Customer',
                party: { kind: 'contact', relationId: JOB.customer },
                capacityLabel: 'Customer',
              },
            ],
            completion: { kind: 'none' },
          },
          {
            kind: 'guardMove',
            entity: JOB.entity,
            action: 'Agree',
            requires: { kind: 'signed', field: JOB.slot },
          },
        ],
      });
      const targets =
        (await f.customize.service.targets()).customerLinkTargets ?? [];
      const [signLink, decideLink, stagedLink] = [
        draftCustomerLink(targets, {
          kind: 'declareCustomerLink',
          revisionId: signed.revisionId,
          label: 'Sign the job',
          contactRelationId: JOB.customer,
          maximumLifetimeHours: 2,
          signatureFieldId: JOB.slot,
        }),
        draftCustomerLink(targets, {
          kind: 'declareCustomerLink',
          revisionId: answered.revisionId,
          label: 'Answer the estimate',
          contactRelationId: HIRE.customer,
          maximumLifetimeHours: 2,
          approveOperationId: id('operation.custom_hire_action_agree'),
          declineOperationId: id('operation.custom_hire_action_decline'),
        }),
        draftCustomerLink(targets, {
          kind: 'declareCustomerLink',
          revisionId: staged.revisionId,
          label: 'Show every delivery',
          contactRelationId: HIRE.customer,
          maximumLifetimeHours: 2,
          approveOperationId: id('operation.custom_hire_action_agree'),
          declineOperationId: id('operation.custom_hire_action_decline'),
        }),
      ];
      const draft = await f.customize.service.draft(
        { kind: 'changeSet', patches: [signLink, decideLink, stagedLink] },
        'visualBuilder',
      );
      assert.equal(draft.status, 'drafted', JSON.stringify(draft));
      const told = JSON.stringify(draft.renderedDiff);
      assert.ok(told.includes('Agreed total'), told);
      assert.ok(!told.includes('field.custom_job_agreed_total'), told);
      assert.ok(told.includes('Stage of Delivery'), told);
      await f.customize.service.approve(draft.patchId);
      await f.customize.service.activate(draft.patchId);

      const grant = (permission: string, resource: string) =>
        f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [tenantId, environmentId, f.principalId, permission, resource],
        );
      const discloseOf = customerDisclosePermission;
      /** Going live gave the right to show each field a link names. */
      const forbid = async (field: string) => {
        const { rowCount } = await f.pool.query(
          'DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3)',
          [tenantId, environmentId, discloseOf(field)],
        );
        assert.ok(rowCount, `nobody could show ${field}`);
      };
      for (const paper of [signed, answered])
        for (const field of templateFieldIds(paper as never))
          await grant(discloseOf(field), field);
      for (const name of ['view', 'download', 'void-signature'])
        await grant(
          'northstar.documents:permission.' + name,
          'northstar.documents:resource.attachments',
        );

      const rated = await f.world.invoke('party_update', {
        recordId: f.morgan,
        expectedRevision: (await f.world.read('party', f.morgan)).revision,
        patch: { [OWN_RATE]: '88.25' },
      });
      assert.equal(rated.outcome, 'succeeded', JSON.stringify(rated));
      const { request, sign } = signerOf(f);
      const arrange = async (design: typeof JOB) => {
        const [local, part] = [design.entity, design.partEntity].map(
          (one) => one.split(':entity.')[1]!,
        ) as [string, string];
        const { recordId } = await f.world.create(
          local,
          { name: 'Gate', discount: '-30' },
          { customer: f.morgan },
        );
        const parts: string[] = [];
        for (const [index, [name, price]] of [
          ['Posts', '2400'],
          ['Frame', '1500'],
          ['Doors', '700'],
        ].entries()) {
          const made = await f.world.create(
            part,
            { name: name!, position: String(index), price: price! },
            { [local.replace('custom_', '')]: recordId },
          );
          await f.world.create(
            `${part}_lines`,
            { line_number: '1', what: `${name!} part`, quantity: '2' },
            { parent: made.recordId },
          );
          parts.push(made.recordId);
        }
        return { local, part, record: recordId, parts };
      };
      const update = async (
        local: string,
        record: string,
        values: Record<string, string>,
      ) => {
        const { revision } = await f.world.read(local, record);
        const done = await f.world.invoke(`${local}_update`, {
          recordId: record,
          expectedRevision: revision,
          patch: Object.fromEntries(
            Object.entries(values).map(([name, value]) => [
              id(`field.${local}_${name}`),
              value,
            ]),
          ),
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      const agree = async (local: string, record: string) => {
        try {
          return (
            await f.world.invoke(`${local}_action_agree`, {
              recordId: record,
              expectedRevision: (await f.world.read(local, record)).revision,
            } as never)
          ).outcome;
        } catch (error) {
          return (error as Error).message;
        }
      };
      const publish = async (local: string, record: string, template: string) =>
        (await f.publish(record, local, template)).versionId;
      const stored = async (version: string) =>
        (
          await f.pool.query<{ bytes: Buffer }>(
            `SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
              USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`,
            [version],
          )
        ).rows[0]!.bytes;

      await t.test(
        'the total has its own permission, then the customer reads and signs it',
        async (one) => {
          const job = await arrange(JOB);
          const version = await publish(
            job.local,
            job.record,
            signed.templateId,
          );
          const invite = await request(
            signLink.definitionId,
            job.record,
            version,
          );
          await forbid(JOB.agreed);
          assert.equal(
            (await f.read(invite.handle)).rows.length,
            0,
            'a figure nobody may disclose reaches the customer',
          );
          await grant(discloseOf(JOB.agreed), JOB.agreed);
          const { rows } = await f.read(invite.handle);
          assert.equal(rows.length, 1, 'the customer reads the paper');
          const bytes = Buffer.from(rows[0]!.bytes);
          const text = documentPdfText(bytes);
          for (const words of [
            'Posts part',
            '2,400.00',
            '4,600.00',
            'Agreed total: 4,570.00',
          ])
            assert.ok(text.includes(words), `${words} in\n${text}`);
          assert.match(await agree(job.local, job.record), WAITS);
          // Renamed while the link is open: the same paper, still to be signed.
          const customer = await f.world.read('party', f.morgan);
          const was = String(customer.values[PARTY_NAME]);
          assert.ok(text.includes(`Customer · Party name: ${was}`), text);
          await update('party', f.morgan, { name: 'Maple Farm' });
          assert.ok(
            Buffer.from((await f.read(invite.handle)).rows[0]!.bytes).equals(
              bytes,
            ),
          );
          await sign(invite);

          // A section changed after the signature: the signed copy is as it
          // was, and the move says that the paper no longer tells the job.
          await update(job.part, job.parts[2]!, { price: '900' });
          assert.ok((await stored(version)).equals(bytes));
          assert.match(
            await agree(job.local, job.record),
            WAITS,
            'moved on a paper that no longer tells the job',
          );
          assert.equal((await f.read(invite.handle)).rows.length, 1);

          const signatures = await f.app.runtime.entry.run({}, (view) =>
            f.app.runtime.documents!.signatures!(
              view,
              {
                surfaceId: id(`surface.${job.local}_detail`),
                recordId: job.record,
                companyId: company,
              },
              [],
            ),
          );
          assert.equal(signatures.lines[0]!.status, 'complete');
          assert.equal(
            signatures.lines[0]!.changedSince,
            true,
            'the section says the record changed',
          );
          const bundle = () =>
            f.app.runtime.entry.run({}, (view) =>
              f.app.runtime.documents!.signatureBundle!(
                view,
                {
                  surfaceId: id(`surface.${job.local}_detail`),
                  recordId: job.record,
                  companyId: company,
                },
                signatures.lines[0]!.outcomes[0]!.outcomeId,
                [],
              ),
            );
          // Who sees all of it gets as far as the seal, which this test has not.
          await assert.rejects(bundle(), /has no verified seal/u);
          const read = (at: string) =>
            f.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`,
              [id(`permission.${job.part}_read`)],
            );
          // Who may not read the customer is told neither the paper's name nor
          // who signed it, and the database gives no bundle.
          const client = (at: string) =>
            f.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`,
              [id('permission.party_read')],
            );
          const told = () =>
            f.app.runtime.entry.run({}, (view) =>
              f.app.runtime.documents!.signatures!(
                view,
                {
                  surfaceId: id(`surface.${job.local}_detail`),
                  recordId: job.record,
                  companyId: company,
                },
                [],
              ),
            );
          const lines = async () => {
            const { lines: seen, keptBack } = await told();
            // The place of a paper that is kept back is said, and nothing of it.
            assert.deepEqual(
              keptBack,
              seen.length ? undefined : [JOB.slot],
              'who signed is told only of a paper that is not kept back',
            );
            return seen;
          };
          one.after(() => client('NULL'));
          await client('clock_timestamp()');
          assert.deepEqual(
            await lines(),
            [],
            'the signatures of a paper with an unseen name',
          );
          await assert.rejects(bundle(), /record is unavailable/u);
          await client('NULL');
          assert.equal((await lines()).length, 1);
          // COST-LATER-1: who may not read an amount on it is still told that it
          // is there and who signed it, and does not open it.
          const prices = (at: string) =>
            f.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`,
              [id('permission.price_list_read')],
            );
          one.after(() => prices('NULL'));
          await prices('clock_timestamp()');
          await assert.rejects(
            bundle(),
            /“[^”]+\.pdf” prints an amount you may not see/u,
          );
          assert.equal((await lines()).length, 1);
          await prices('NULL');
          await assert.rejects(bundle(), /has no verified seal/u);
          // A right to a record all companies share, held in one of them, shows
          // nothing of it without the mark for names, and the names with it.
          const at = [tenantId, environmentId, f.principalId];
          const held = await f.pool.query<{ role: string }>(
            `UPDATE platform.current_policy_memberships SET legal_entity_id=$4
              WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL AND revoked_at IS NULL
              RETURNING role_id::text AS role`,
            [...at, company],
          );
          assert.ok(held.rows.length);
          const back = () =>
            f.pool.query(
              `UPDATE platform.current_policy_memberships SET legal_entity_id=NULL
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND role_id=ANY($4::uuid[])`,
              [...at, held.rows.map(({ role }) => role)],
            );
          one.after(back);
          await f.pool.query(
            `WITH made AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
               VALUES($1,$2,gen_random_uuid(),'demo-company-names') RETURNING role_id),
             given AS (INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT $1,$2,role_id,'northstar.app:permission.legal_entity_read','northstar.app:entity.legal_entity' FROM made)
             INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
               SELECT $1,$2,gen_random_uuid(),$3,role_id FROM made`,
            at,
          );
          assert.deepEqual(
            await lines(),
            [],
            'the signatures for a right held in one company',
          );
          const names = [SHARED_NAMES_PERMISSION_ID, SHARED_NAMES_RESOURCE_ID];
          await grant(names[0]!, names[1]!);
          assert.equal((await lines()).length, 1, 'with the mark for names');
          await f.pool.query(
            'DELETE FROM platform.current_policy_permission_grants WHERE permission_id=$1',
            [names[0]],
          );
          await back();
          // Without the list itself the database does not give the signature.
          await read('clock_timestamp()');
          await assert.rejects(bundle(), /record is unavailable/u);
          await read('NULL');
          // Who may read the list, and whose role hides the total from them.
          const hides = one.mock.method(
            f.app.runtime.queryGateway,
            'previewWithheldFields',
            () => Promise.resolve(new Set([JOB.agreed])),
          );
          await assert.rejects(
            bundle(),
            /shows something you may not see/u,
            'the signed copy tells a figure',
          );
          assert.deepEqual(await lines(), [], 'nor who signed such a paper');
          hides.mock.restore();
          const again = await arrange(JOB);
          const next = await request(
            signLink.definitionId,
            again.record,
            await publish(again.local, again.record, signed.templateId),
          );
          await sign(next);
          assert.equal(await agree(again.local, again.record), 'succeeded');
        },
      );

      /** Asks for a signature on a new paper of a new job. */
      const invited = async () => {
        const job = await arrange(JOB);
        const invite = await request(
          signLink.definitionId,
          job.record,
          await publish(job.local, job.record, signed.templateId),
        );
        return { ...job, invite };
      };
      /** The database stores no signature on a paper that is no longer true:
       * the paper is still read, the last step (`contact_sign`) gives nothing. */
      const notSigned = async (
        { invite }: Awaited<ReturnType<typeof invited>>,
        why: string,
      ) => {
        assert.equal((await f.read(invite.handle)).rows.length, 1, 'read');
        await assert.rejects(
          sign(invite),
          /^AssertionError.*: the contact signed$/u,
          why,
        );
      };

      await t.test(
        'a printed or counted change before the signature refuses it, and only such a one',
        async () => {
          const priced = await invited();
          await update(priced.part, priced.parts[0]!, { price: '1' });
          await notSigned(priced, 'price');
          // Put back, the paper says again what the job says.
          await update(priced.part, priced.parts[0]!, { price: '2400' });
          await sign(priced.invite);
          assert.equal(await agree(priced.local, priced.record), 'succeeded');

          const lined = await invited();
          await f.world.create(
            `${lined.part}_lines`,
            { line_number: '2', what: 'Late', quantity: '1' },
            { parent: lined.parts[0]! },
          );
          await notSigned(lined, 'line');

          const grown = await invited();
          await f.world.create(
            grown.part,
            { name: 'Late', position: '9', price: '5' },
            { job: grown.record },
          );
          await notSigned(grown, 'new');

          // A remark stands on no paper and in no total.
          const remarked = await invited();
          await update(remarked.part, remarked.parts[0]!, {
            remark: 'Ask for the key',
          });
          await sign(remarked.invite);
          assert.equal(
            await agree(remarked.local, remarked.record),
            'succeeded',
          );
        },
      );

      await t.test(
        'a paper with parts left out is neither offered, nor sent, nor signed',
        async () => {
          const job = await arrange(JOB);
          const target = {
            surfaceId: id(`surface.${job.local}_detail`),
            recordId: job.record,
            companyId: company,
          };
          const asStaff = f.app.runtime.entry.run.bind(f.app.runtime.entry);
          const make = (without?: string | null) =>
            asStaff({}, (view) =>
              f.app.runtime.documents!.generate!(
                view,
                target,
                signed.templateId,
                randomUUID(),
                new AbortController().signal,
                undefined,
                without,
              ),
            );
          const read = (at: string) =>
            f.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`,
              [id(`permission.${job.part}_read`)],
            );
          await read('clock_timestamp()');
          const asked = await make(null).then(
            () => assert.fail('made unasked'),
            (error: { ask?: { without: string }; message: string }) => error,
          );
          // Where nobody can answer, as for an email, no paper is made.
          await assert.rejects(make(), /Only a whole paper can be sent/u);
          const part = await make(asked.ask!.without);
          await read('NULL');
          assert.match(part.fileName, / \(parts left out\)\.pdf$/u);
          const access = () =>
            asStaff({}, (view) =>
              f.app.runtime.documents!.contactAccess!(view, target),
            );
          const offered = await access();
          assert.deepEqual(
            offered.commands.find(
              ({ definitionId }) => definitionId === signLink.definitionId,
            )!.versions,
            [],
            'a paper without its price is offered to send',
          );
          assert.match(
            offered.notices!.join(' '),
            /The newest PDF for “Sign the job” has parts left out/u,
          );
          await assert.rejects(
            request(signLink.definitionId, job.record, part.versionId),
            /staff may request a signature/u,
            'a signature on a paper without its price',
          );
          // A whole one, made by somebody who may see it all, is.
          const whole = await publish(job.local, job.record, signed.templateId);
          const after = await access();
          assert.deepEqual(
            after.commands
              .find(
                ({ definitionId }) => definitionId === signLink.definitionId,
              )!
              .versions.map((one) => one.id),
            [whole],
          );
          assert.equal(after.notices, undefined);
        },
      );

      /** The customer opens a paper that they may answer. */
      const invite = async (
        record: string,
        version: string,
        link = decideLink,
      ) => {
        const choice = {
          action: 'issue' as const,
          record,
          version,
          predecessor: null,
          company,
          definition: link.definitionId,
        };
        const result = await scoped(f.identityPool, f.staff, async (c) => {
          const review = await f.identity.review(c, f.staffSession, choice);
          return f.identity.confirm(
            c,
            f.staffSession,
            choice,
            review.deadline,
            review.reviewed,
            review.requestId,
          );
        });
        const url = result.contactInvitation!;
        const claims = f.identity.invitations.read(
          new URLSearchParams(new URL(url).hash.slice(1)).get('invite')!,
          f.realm.origin,
        );
        const handle = await f.redeem(
          { url, claims },
          await f.account(f.morgan),
        );
        assert.ok(handle, 'the customer opens the estimate');
        return { handle, grant: claims.grant };
      };

      await t.test('the estimate link answers the same paper', async () => {
        const approve = async ({
          handle,
          grant: issued,
        }: Awaited<ReturnType<typeof invite>>) => {
          const scope = [
            tenantId,
            environmentId,
            digest(handle),
            f.realm.generation,
            issued,
          ];
          const [yes, no] = [randomBytes(32), randomBytes(32)];
          await f.reader.query(
            'SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7)',
            [...scope, yes, no],
          );
          const { rows } = await f.pool.query<{ digest: string }>(
            'SELECT digest FROM platform.contact_grants WHERE grant_id=$1',
            [issued],
          );
          return (
            await f.reader.query(
              'SELECT * FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)',
              [...scope, randomUUID(), 'approve', rows[0]!.digest, yes],
            )
          ).rows.length;
        };
        const stage = async (record: string) =>
          Object.entries(
            (await f.world.read('custom_hire', record)).values,
          ).find(([field]) => field.includes(':derived_state_field.'))?.[1];
        const stale = await arrange(HIRE);
        const offered = await invite(
          stale.record,
          await publish(stale.local, stale.record, answered.templateId),
        );
        const quoted = await stage(stale.record);
        assert.ok(quoted, 'the record says its stage');
        await update(stale.part, stale.parts[0]!, { price: '9999' });
        assert.equal(
          await approve(offered).catch(() => 0),
          0,
          'a yes to a total that is no longer so',
        );
        assert.equal(await stage(stale.record), quoted);

        const act = async (record: string, action: string) => {
          const { revision } = await f.world.read('custom_delivery', record);
          const done = await f.world.invoke(
            `custom_delivery_action_${action}`,
            {
              recordId: record,
              expectedRevision: revision,
            },
          );
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        // Cancelled is not counted and not printed: the paper is wrong now.
        const dropped = await arrange(HIRE);
        const before = await invite(
          dropped.record,
          await publish(dropped.local, dropped.record, answered.templateId),
        );
        await act(dropped.parts[0]!, 'cancel');
        assert.equal(
          await approve(before).catch(() => 0),
          0,
          'a yes to a cancelled delivery',
        );

        const hire = await arrange(HIRE);
        const good = await invite(
          hire.record,
          await publish(hire.local, hire.record, answered.templateId),
        );
        // Loaded counts as Planned does, and the paper prints no stage.
        await act(hire.parts[0]!, 'load');
        // A new one that is neither printed nor counted changes nothing.
        const late = await f.world.create(
          hire.part,
          { name: 'Late', position: '9', price: '300' },
          { hire: hire.record },
        );
        await act(late.recordId, 'cancel');
        const { rows } = await f.read(good.handle);
        assert.ok(
          documentPdfText(rows[0]!.bytes).includes('Agreed total: 4,570.00'),
        );
        assert.equal(
          await approve(good).catch(() => 0),
          1,
          'a yes to a loaded delivery',
        );
        assert.notEqual(await stage(hire.record), quoted);
      });

      await t.test(
        'the stage beside a record reaches the customer only when that was agreed',
        async () => {
          const hire = await arrange(HIRE);
          const seen = await invite(
            hire.record,
            await publish(hire.local, hire.record, staged.templateId),
            stagedLink,
          );
          const field = stageField(hire.part);
          await forbid(field);
          assert.equal(
            (await f.read(seen.handle)).rows.length,
            0,
            'a stage nobody may disclose reaches the customer',
          );
          await grant(discloseOf(field), field);
          const { rows } = await f.read(seen.handle);
          assert.match(documentPdfText(rows[0]!.bytes), /Planned/u);
        },
      );
    });
  },
);
