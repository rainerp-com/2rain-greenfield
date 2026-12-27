// postgres-suite: postgres-795 (estimate 200 s)
/**
 * CANCELLED-ASKS-1: what a customer's own page asks. A quote is sent to be
 * approved and an order form to be signed. Dropped, neither page asks for an
 * answer any more, and the answer would be refused; the record of another
 * customer goes on asking.
 */
import assert from 'node:assert/strict';
import { createServer, request as ask, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { contactHandler } from '../../apps/api/src/contact-http.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { renderSignaturesSection } from '../../apps/web/src/surface-runtime.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { signedDesign } from '../helpers/signed-design.js';
import { signerOf } from '../helpers/signed-record.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const QUOTE = 'custom_offer_sheet';
const FORM = 'custom_order_form';

test(
  'CANCELLED-ASKS-1: the customer of a dropped record is asked for nothing',
  { timeout: 900_000 },
  async () => {
    await withCustomerLink('cancelled-asks-link', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      const quote = signedDesign(QUOTE, 'Offer Sheet', false);
      const form = signedDesign(FORM, 'Order Form', false);
      const droppable = (local: string, from: string, more: object[] = []) => ({
        kind: 'extendLifecycle',
        entity: id('entity.' + local),
        states: [{ label: 'Dropped' }],
        transitions: [
          { label: 'Drop', from, to: 'Dropped', cancels: true },
          { label: 'Take up again', from: 'Dropped', to: from },
          ...more,
        ],
      });
      // The quote is approved on its link, the form is signed; no move waits.
      await f.live({
        kind: 'changeSet',
        patches: [
          ...quote.patches.slice(0, -2),
          // A link's two answers leave the first stage.
          droppable(QUOTE, 'Quote', [
            { label: 'Refuse', from: 'Quote', to: 'Closed' },
          ]),
          ...form.patches.slice(0, -1),
          droppable(FORM, 'Offered'),
        ],
      });
      const targets =
        (await f.customize.service.targets()).customerLinkTargets ?? [];
      const decide = draftCustomerLink(targets, {
        kind: 'declareCustomerLink',
        revisionId: quote.revisionId,
        label: 'Approve offer',
        contactRelationId: quote.customer,
        maximumLifetimeHours: 2,
        approveOperationId: id(`operation.${QUOTE}_action_accept_at_once`),
        declineOperationId: id(`operation.${QUOTE}_action_refuse`),
      });
      const signing = draftCustomerLink(targets, {
        kind: 'declareCustomerLink',
        revisionId: form.revisionId,
        label: 'Send for signature',
        contactRelationId: form.customer,
        maximumLifetimeHours: 2,
        signatureFieldId: form.slot,
      });
      // READ-LINK-90-1: the same question, on a link that stays readable.
      const readable = draftCustomerLink(targets, {
        kind: 'declareCustomerLink',
        revisionId: quote.revisionId,
        label: 'Approve and keep',
        contactRelationId: quote.customer,
        maximumLifetimeHours: 2,
        maximumLifetimeDays: 14,
        readableDays: 90,
        approveOperationId: id(`operation.${QUOTE}_action_accept_at_once`),
        declineOperationId: id(`operation.${QUOTE}_action_refuse`),
      });
      await f.live({ kind: 'changeSet', patches: [decide, signing, readable] });
      for (const [permission, resource] of [
        ...[...quote.printed, ...form.printed].map((field) => [
          field.replace(':field.', ':permission.customer_disclose_'),
          field,
        ]),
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

      const move = async (local: string, recordId: string, action: string) => {
        const done = await f.world.invoke(`${local}_action_${action}`, {
          recordId,
          expectedRevision: (await f.world.read(local, recordId)).revision,
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      const offered = async (local: string, name: string) => {
        const { recordId } = await f.world.create(
          local,
          { name },
          { customer: f.morgan },
        );
        if (local === FORM) await move(local, recordId, 'offer');
        return recordId;
      };
      const sheet = async (local: string, recordId: string) =>
        (
          await f.publish(
            recordId,
            local,
            (local === QUOTE ? quote : form).templateId,
          )
        ).versionId;
      interface Invite {
        readonly handle: string;
        readonly grant: string;
      }
      const scope = (i: Invite) => [
        tenantId,
        environmentId,
        digest(i.handle),
        f.realm.generation,
        i.grant,
      ];

      // The quote's own link, issued by a person.
      const send = async (
        record: string,
        definition = decide.definitionId,
      ): Promise<Invite> => {
        const version = await sheet(QUOTE, record);
        const result = await scoped(f.identityPool, f.staff, async (c) => {
          const choice = {
            action: 'issue' as const,
            record,
            version,
            predecessor: null,
            company,
            definition,
          };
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
        assert.ok(result.contactInvitation);
        const claims = f.identity.invitations.read(
          new URLSearchParams(
            new URL(result.contactInvitation).hash.slice(1),
          ).get('invite')!,
          f.realm.origin,
        );
        const handle = await f.redeem(
          { url: result.contactInvitation, claims },
          await f.account(f.morgan),
        );
        assert.ok(handle);
        return { handle, grant: claims.grant };
      };
      /** What stands beside the question on the quote's page. */
      const asks = async (i: Invite) =>
        (
          await f.reader.query<{ task: { link?: { asks?: string } } }>(
            'SELECT task FROM platform.contact_task($1,$2,$3,$4,$5)',
            scope(i),
          )
        ).rows[0]!.task.link?.asks ?? 'the answer';
      const mine = await offered(QUOTE, 'Mine');
      const other = await offered(QUOTE, 'Beside it');
      const sent = await send(mine);
      const beside = await send(other);
      assert.equal(await asks(sent), 'the answer');
      await move(QUOTE, mine, 'drop');
      assert.equal(
        await asks(sent),
        'over',
        'the customer of a dropped record is still asked for an answer',
      );
      assert.equal(await asks(beside), 'the answer');
      // Taken up again it is a later version: a new link asks for it.
      await move(QUOTE, mine, 'take_up_again');
      assert.equal(await asks(sent), 'changed');
      assert.equal(await asks(await send(mine)), 'the answer');

      // BATCH-281: a link that stays readable for 90 days says it too. The paper
      // can be read, and there is nothing to press.
      const kept = await offered(QUOTE, 'Kept to read');
      const days = await send(kept, readable.definitionId);
      const server = createServer(
        contactHandler(f.realm, f.reader, () =>
          Promise.reject(new Error('no passkey here')),
        ) as RequestListener,
      );
      await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
      const page = (i: Invite) =>
        new Promise<string>((resolve, reject) => {
          ask(
            {
              host: '127.0.0.1',
              port: (server.address() as AddressInfo).port,
              path: '/task/' + i.grant,
              headers: {
                host: new URL(f.realm.origin).host,
                cookie: '__Host-contact-session=' + i.handle,
              },
            },
            (res) => {
              let text = '';
              res.setEncoding('utf8');
              res.on('data', (part: string) => (text += part));
              res.on('end', () => {
                resolve(text);
              });
            },
          )
            .on('error', reject)
            .end();
        });
      try {
        const open = await page(days);
        assert.match(open, /You can answer until/u);
        assert.match(open, /value="approve"/u);
        const paper = (await f.read(days.handle)).rows[0]?.bytes;
        assert.ok(paper);
        await move(QUOTE, kept, 'drop');
        assert.equal(await asks(days), 'over');
        const shut = await page(days);
        assert.match(shut, /This no longer waits for your answer/u);
        assert.match(shut, /You read it as it was sent/u);
        assert.doesNotMatch(
          shut,
          /value="(?:approve|decline)"|You can answer until/u,
          'a dropped quote still offers its two answers',
        );
        assert.deepEqual((await f.read(days.handle)).rows[0]?.bytes, paper);
        // The link of one day says it at once too.
        const short = await offered(QUOTE, 'One day');
        const brief = await send(short);
        await move(QUOTE, short, 'drop');
        const said = await page(brief);
        assert.match(said, /This no longer waits for your answer/u);
        assert.doesNotMatch(said, /value="(?:approve|decline)"/u);
      } finally {
        server.closeAllConnections();
        await new Promise((closed) => server.close(closed));
      }

      // The form's signature.
      const { request, sign } = signerOf(f);
      const status = async (i: Invite) =>
        (
          await f.reader.query<{ context: { status: string } }>(
            'SELECT platform.contact_signature_context($1,$2,$3,$4,$5) AS context',
            scope(i),
          )
        ).rows[0]!.context.status;
      const paper = await offered(FORM, 'To sign');
      const toSign = await request(
        signing.definitionId,
        paper,
        await sheet(FORM, paper),
      );
      const signed = await offered(FORM, 'Signed first');
      const done = await request(
        signing.definitionId,
        signed,
        await sheet(FORM, signed),
      );
      assert.equal(await status(toSign), 'open');
      const section = async (recordId: string) => {
        const target = {
          surfaceId: id(`surface.${FORM}_detail`),
          recordId,
          companyId: company,
        };
        return renderSignaturesSection(
          await f.app.runtime.entry.run({}, (view) =>
            f.app.runtime.documents!.signatures!(view, target, []),
          ),
          target,
          undefined,
        );
      };
      assert.match(await section(paper), /Awaiting signature/u);
      await move(FORM, paper, 'drop');
      assert.equal(
        await status(toSign),
        'changed',
        'the customer of a dropped record is still asked to sign',
      );
      const over = await section(paper);
      assert.match(
        over,
        /Not signed\. This record is cancelled, so no signature is asked for\./u,
      );
      assert.doesNotMatch(over, /Awaiting signature|Request the signature/u);
      // What was signed stays signed after the record is dropped.
      await sign(done);
      await move(FORM, signed, 'drop');
      assert.equal(await status(done), 'complete');
      assert.match(await section(signed), /Signed v1/u);
    });
  },
);
