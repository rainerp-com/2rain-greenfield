// postgres-suite: postgres-456 (estimate 300 s)
/**
 * PAPERS-LINKED-1: the customer's links use the same paper. The customer reads
 * the linked sections, their lines and the worked-out total, signs, and the
 * move that waits for it goes through; a section changed before the answer asks
 * for a new paper, one changed after leaves the signed copy as it was.
 */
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
import { templateFieldIds } from '../../packages/canonical-model/src/document-template-schema.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { HIRE, JOB } from '../helpers/linked-paper-design.js';
import { signerOf } from '../helpers/signed-record.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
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
      const type = [...JOB.type, ...HIRE.type];
      const applied = applyCustomizationPatches(
        live,
        [{ kind: 'changeSet', patches: type } as unknown as CustomizationPatch],
        undefined,
        true,
      );
      assert.ok(applied.status === 'applied', JSON.stringify(applied));
      const signed = JOB.paper(applied.authored);
      const answered = HIRE.paper(applied.authored);
      await f.live({
        kind: 'changeSet',
        patches: [
          ...type,
          signed,
          answered,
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
      const [signLink, decideLink] = [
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
      ];
      const draft = await f.customize.service.draft(
        { kind: 'changeSet', patches: [signLink, decideLink] },
        'visualBuilder',
      );
      assert.equal(draft.status, 'drafted', JSON.stringify(draft));
      const told = JSON.stringify(draft.renderedDiff);
      assert.ok(told.includes('Agreed total'), told);
      assert.ok(!told.includes('field.custom_job_agreed_total'), told);
      await f.customize.service.approve(draft.patchId);
      await f.customize.service.activate(draft.patchId);

      const grant = (permission: string, resource: string) =>
        f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [tenantId, environmentId, f.principalId, permission, resource],
        );
      const discloseOf = (field: string) =>
        field.replace(':field.', ':permission.customer_disclose_');
      for (const paper of [signed, answered])
        for (const field of templateFieldIds(paper as never))
          await grant(discloseOf(field), field);
      for (const name of ['view', 'download', 'void-signature'])
        await grant(
          'northstar.documents:permission.' + name,
          'northstar.documents:resource.attachments',
        );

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
        async () => {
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
          await f.pool.query(
            'DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3)',
            [tenantId, environmentId, discloseOf(JOB.agreed)],
          );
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

      await t.test(
        'a section changed or added before the signature refuses it',
        async () => {
          for (const change of ['price', 'line', 'new'] as const) {
            const job = await arrange(JOB);
            const invite = await request(
              signLink.definitionId,
              job.record,
              await publish(job.local, job.record, signed.templateId),
            );
            if (change === 'price')
              await update(job.part, job.parts[0]!, { price: '1' });
            else if (change === 'line')
              await f.world.create(
                `${job.part}_lines`,
                { line_number: '2', what: 'Late', quantity: '1' },
                { parent: job.parts[0]! },
              );
            else
              await f.world.create(
                job.part,
                { name: 'Late', position: '9', price: '5' },
                { job: job.record },
              );
            await assert.rejects(sign(invite), /./u, change);
          }
        },
      );

      await t.test('the estimate link answers the same paper', async () => {
        const invite = async (record: string, version: string) => {
          const choice = {
            action: 'issue' as const,
            record,
            version,
            predecessor: null,
            company,
            definition: decideLink.definitionId,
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

        const hire = await arrange(HIRE);
        const good = await invite(
          hire.record,
          await publish(hire.local, hire.record, answered.templateId),
        );
        const { rows } = await f.read(good.handle);
        assert.ok(
          documentPdfText(rows[0]!.bytes).includes('Agreed total: 4,570.00'),
        );
        assert.equal(await approve(good), 1);
        assert.notEqual(await stage(hire.record), quoted);
      });
    });
  },
);
