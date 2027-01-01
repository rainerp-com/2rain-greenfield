// postgres-suite: postgres-113 (estimate 528 s)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import pg from 'pg';
import { canonicalize } from '../../packages/canonical-model/src/canonicalize.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { privateCount } from '../helpers/change-count.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import {
  initRoot,
  pgSealerDb,
  rotate,
  start as startSealer,
} from '../../apps/api/src/receipt-sealer.js';
import {
  intentText,
  sha256Hex,
  trustedKeys,
  verifyReceiptBundle,
  voidVerdict,
  type KeyEntry,
  type Seal,
} from '../../packages/postgres-provider/src/signature-receipt.js';
import { readReceiptBundle } from '../../packages/postgres-provider/src/stored-zip.js';

// X14 slice 4a-1. Every record type, template, signature slot and sign link
// below is authored through Customize; no code names a business.
const id = (suffix: string) => 'northstar.app:' + suffix;
const b64u = (b: Buffer) => b.toString('base64url');

test(
  'a named contact signs the exact issued version',
  { timeout: 1700000 },
  async (t) => {
    await withCustomerLink('contract-sign', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      // Rental and repair: an agreement with priced lines in its own currency.
      const local = 'custom_rental_agreement',
        entity = id('entity.' + local),
        lines = local + '_lines';
      // Handyman: a change order signed by the homeowner.
      const orderLocal = 'custom_change_order',
        order = id('entity.' + orderLocal);
      await f.live({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Rental Agreement',
            companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Currency', type: 'currency', required: true },
            ],
          },
          {
            kind: 'addLineTable',
            entity,
            label: 'Lines',
            fields: [
              { label: 'Description', type: 'text', required: true },
              {
                label: 'Rate',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
                required: true,
              },
            ],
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
            kind: 'addRecordType',
            label: 'Change Order',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
          },
          {
            kind: 'addLink',
            entity: order,
            target: id('entity.party'),
            label: 'Homeowner',
            recipientScope: 'tenantShared',
            required: false,
          },
        ],
      });
      const format = {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
      };
      const field = (name: string) => id('field.' + local + '_' + name);
      const lineField = (name: string) => id('field.' + lines + '_' + name);
      const agreementSheet = {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: id('template.custom_rental_agreement_sheet'),
        revisionId: id('revision.custom_rental_agreement_sheet_1'),
        previousRevisionId: null,
        entityId: entity,
        label: 'Rental agreement',
        documentKind: 'quote',
        headerQueryId: id('query.' + local + '_get'),
        identityFieldId: field('name'),
        currencyFieldId: field('currency'),
        format,
        layout: [
          { kind: 'heading', text: 'Rental agreement' },
          { kind: 'field', label: 'Agreement', fieldId: field('name') },
          {
            kind: 'table',
            label: 'Equipment',
            queryId: id('query.' + lines + '_list'),
            parentRelationId: id('relation.' + lines + '_parent'),
            currencyFieldId: null,
            columns: [
              { fieldId: lineField('description'), label: 'Description' },
              { fieldId: lineField('rate'), label: 'Rate' },
            ],
          },
        ],
        pageNumbers: true,
      };
      const orderSheet = {
        ...agreementSheet,
        templateId: id('template.custom_change_order_sheet'),
        revisionId: id('revision.custom_change_order_sheet_1'),
        entityId: order,
        label: 'Change order',
        documentKind: 'workOrder',
        headerQueryId: id('query.' + orderLocal + '_get'),
        identityFieldId: id('field.' + orderLocal + '_name'),
        currencyFieldId: null,
        layout: [
          { kind: 'heading', text: 'Change order' },
          {
            kind: 'field',
            label: 'Change',
            fieldId: id('field.' + orderLocal + '_name'),
          },
        ],
      };
      const consent = {
        consentId: id('consent.rental_agreement'),
        revision: 2,
        locale: 'en-CA',
        title: 'Rental agreement consent',
        text: 'By typing my name and pressing Sign I agree to the attached agreement for the listed equipment and rates.',
      };
      const slotField = id('field.' + local + '_customer_signature');
      const orderSlotField = id('field.' + orderLocal + '_homeowner_signature');
      const slot = (
        entityId: string,
        fieldId: string,
        templateId: string,
        relationId: string,
        c: typeof consent,
        label: string,
      ) => ({
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'signature',
        entityId,
        fieldId,
        label,
        source: { kind: 'template', templateId },
        consent: c,
        order: 'sequential',
        signers: [
          {
            position: 1,
            roleId: id('signer.customer'),
            label: 'Customer',
            party: { kind: 'contact', relationId },
            capacityLabel: 'Authorized representative',
          },
        ],
        completion: { kind: 'none' },
      });
      await f.live({
        kind: 'changeSet',
        patches: [
          agreementSheet,
          orderSheet,
          slot(
            entity,
            slotField,
            agreementSheet.templateId,
            id('relation.' + local + '_customer'),
            consent,
            'Customer signature',
          ),
          slot(
            order,
            orderSlotField,
            orderSheet.templateId,
            id('relation.' + orderLocal + '_homeowner'),
            {
              ...consent,
              consentId: id('consent.change_order'),
              revision: 1,
              title: 'Change order consent',
              text: 'By typing my name and pressing Sign I approve this change to the work and its price.',
            },
            'Homeowner signature',
          ),
        ],
      });
      const targets =
        (await f.customize.service.targets()).customerLinkTargets ?? [];
      const signLink = draftCustomerLink(targets, {
        kind: 'declareCustomerLink',
        revisionId: agreementSheet.revisionId,
        label: 'Sign rental agreement',
        contactRelationId: id('relation.' + local + '_customer'),
        maximumLifetimeHours: 2,
        signatureFieldId: slotField,
      });
      const orderLink = draftCustomerLink(targets, {
        kind: 'declareCustomerLink',
        revisionId: orderSheet.revisionId,
        label: 'Sign change order',
        contactRelationId: id('relation.' + orderLocal + '_homeowner'),
        maximumLifetimeHours: 2,
        signatureFieldId: orderSlotField,
      });
      assert.equal(signLink.purpose.kind, 'sign');
      await f.live({ kind: 'changeSet', patches: [signLink, orderLink] });

      const grant = (permission: string, resource: string) =>
        f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [tenantId, environmentId, f.principalId, permission, resource],
        );
      const disclose = (f_: string) =>
        f_.replace(':field.', ':permission.customer_disclose_');
      for (const disclosed of [
        field('name'),
        field('currency'),
        lineField('description'),
        lineField('rate'),
        id('field.' + orderLocal + '_name'),
      ])
        await grant(disclose(disclosed), disclosed);
      const attachments = 'northstar.documents:resource.attachments';
      for (const p of ['view', 'download', 'void-signature'])
        await grant('northstar.documents:permission.' + p, attachments);

      const physical = async (entityId: string) =>
        (
          await f.pool.query<{ tab: string; rev: string }>(
            `SELECT ent->>'physicalTableName' AS tab, ent #>> '{optimisticRevision,column}' AS rev
            FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
            WHERE ent->>'entityId'=$3`,
            [tenantId, environmentId, entityId],
          )
        ).rows[0]!;
      const lineTable = await physical(id('entity.' + lines));
      const revisionOf = async (
        record: string,
        table: { tab: string; rev: string },
      ) =>
        Number(
          (
            await f.pool.query<{ rev: string }>(
              `SELECT "${table.rev}"::text AS rev FROM north_star_module."${table.tab}" WHERE record_id=$1`,
              [record],
            )
          ).rows[0]!.rev,
        );
      const agreement = async (name: string, rate = '480') => {
        const record = await f.world.create(
          local,
          { name, currency: 'CAD' },
          { customer: f.morgan },
        );
        const line = await f.world.create(
          lines,
          { line_number: '1', description: 'Scissor lift', rate },
          { parent: record.recordId },
        );
        return { record: record.recordId, line: line.recordId };
      };
      const publish = async (
        record: string,
        type = local,
        templateId = agreementSheet.templateId,
      ) => (await f.publish(record, type, templateId)).versionId;
      const editRate = async (line: string, rate: string) =>
        f.world.invoke(lines + '_update', {
          recordId: line,
          expectedRevision: await revisionOf(line, lineTable),
          patch: { [lineField('rate')]: rate },
        });

      const staffDigest = digest(f.staffSession);
      // Request signature: the staff terms and commit on the identity
      // connection, as the staff passkey confirmation runs them.
      const requestTerms = (
        c: pg.PoolClient,
        record: string,
        version: string,
        requestId: string,
        definition = signLink.definitionId,
      ) =>
        c
          .query<{ terms: Record<string, unknown> | null }>(
            'SELECT platform.signature_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS terms',
            [
              tenantId,
              environmentId,
              staffDigest,
              company,
              definition,
              record,
              version,
              'request-signature',
              null,
              f.realm.generation,
              requestId,
              null,
            ],
          )
          .then((r) => r.rows[0]!.terms);
      const request = async (
        record: string,
        version: string,
        definition = signLink.definitionId,
      ) => {
        const claims = await scoped(f.identityPool, f.staff, async (c) => {
          const requestId = randomUUID();
          const terms = await requestTerms(
            c,
            record,
            version,
            requestId,
            definition,
          );
          if (!terms) return null;
          const now = (
            await c.query<{ now: number }>(
              'SELECT floor(extract(epoch FROM platform.staff_observed_time()))::double precision AS now',
            )
          ).rows[0]!.now;
          const result = await c.query<{
            result: {
              grant: string;
              issuer: string;
              aud: string;
              exp: number;
              kid: string;
            } | null;
          }>(
            'SELECT platform.signature_staff_commit($1,$2,$3,$4,$5,$6,$7,to_timestamp($8),$9) AS result',
            [
              tenantId,
              environmentId,
              staffDigest,
              JSON.stringify(terms),
              Buffer.from(canonicalize(terms.consent)),
              null,
              f.identity.invitations.keyId,
              now + 3600,
              requestId,
            ],
          );
          return result.rows[0]!.result;
        });
        if (!claims) return null;
        const handle = await f.redeem(
          { url: '', claims } as never,
          await f.account(f.morgan),
        );
        assert.ok(handle, 'the named contact redeems a sign invitation');
        return { handle, grant: claims.grant, record, version };
      };
      type Invite = NonNullable<Awaited<ReturnType<typeof request>>>;
      const requested = async (
        record: string,
        version: string,
        definition?: string,
      ) => {
        const i = await request(record, version, definition);
        assert.ok(i, 'staff requested a signature');
        return i;
      };
      const scope = (i: Invite) => [
        tenantId,
        environmentId,
        digest(i.handle),
        f.realm.generation,
        i.grant,
      ];
      const context = async (i: Invite) =>
        (
          await f.reader.query<{ context: Record<string, unknown> | null }>(
            'SELECT platform.contact_signature_context($1,$2,$3,$4,$5) AS context',
            scope(i),
          )
        ).rows[0]!.context;
      const name = 'Morgan Ellison';
      const open = async (i: Invite, typed = name) => {
        const ctx = await context(i);
        if (!ctx) return null;
        const intent = intentText({
          grantId: i.grant,
          obligationId: String(ctx.obligationId),
          pointerRevision: Number(ctx.pointerRevision),
          position: Number(ctx.position),
          versionId: String(ctx.versionId),
          pdfSha256: String(ctx.pdfSha256),
          consentDigest: String(ctx.consentDigest),
          outcome: 'sign',
          captureDigest: sha256Hex(Buffer.from(typed, 'utf8')),
          nonce: b64u(randomBytes(32)),
        });
        return (
          await f.reader.query<{ challenge: Buffer | null }>(
            'SELECT platform.contact_signature_open($1,$2,$3,$4,$5,$6,$7,$8) AS challenge',
            [...scope(i), 'sign', typed, Buffer.from(intent, 'utf8')],
          )
        ).rows[0]!.challenge;
      };
      // The database suite supplies the verifier's result: verified only
      // when `verify` (the identity service calls it after
      // verifyAuthenticationResponse succeeds).
      const ceremony = async (i: Invite, challenge: Buffer, verify = true) =>
        scoped(f.identityPool, f.staff, async (c) => {
          const browser = digest(randomBytes(16).toString('hex'));
          const begun = (
            await c.query<{ authentication_id: string }>(
              'SELECT * FROM platform.contact_sign_ceremony_begin($1,$2,$3,$4,$5)',
              [tenantId, environmentId, digest(i.handle), browser, challenge],
            )
          ).rows[0];
          assert.ok(begun, 'a sign ceremony begins for an open challenge');
          const answered = await c.query(
            'SELECT * FROM platform.contact_sign_ceremony_answer($1,$2,$3,$4,$5,$6,$7)',
            [
              tenantId,
              environmentId,
              begun.authentication_id,
              browser,
              randomBytes(37),
              Buffer.from(
                JSON.stringify({
                  type: 'webauthn.get',
                  challenge: b64u(challenge),
                  origin: f.realm.origin,
                }),
              ),
              randomBytes(64),
            ],
          );
          assert.equal(answered.rowCount, 1);
          if (verify)
            assert.equal(
              (
                await c.query<{ ok: boolean }>(
                  'SELECT platform.contact_ceremony_verified($1,$2,$3,1) AS ok',
                  [tenantId, environmentId, begun.authentication_id],
                )
              ).rows[0]!.ok,
              true,
            );
          return begun.authentication_id;
        });
      const proposedTime = async () =>
        (
          await f.reader.query<{ at: string }>(
            'SELECT platform.signature_proposed_time() AS at',
          )
        ).rows[0]!.at;
      const receiptFor = async (
        i: Invite,
        challenge: Buffer,
        auth: string,
        typed = name,
        occurredAt?: string,
      ) => {
        const draft = (
          await f.reader.query<{ draft: Record<string, unknown> | null }>(
            'SELECT platform.contact_signature_draft($1,$2,$3,$4,$5,$6,$7,$8) AS draft',
            [...scope(i), challenge, auth, typed],
          )
        ).rows[0]!.draft;
        assert.ok(draft, 'the receipt draft is available');
        return Buffer.from(
          canonicalize({
            ...draft,
            receiptId: randomUUID(),
            occurredAt: occurredAt ?? (await proposedTime()),
          }),
          'utf8',
        );
      };
      const commit = async (
        i: Invite,
        challenge: Buffer,
        auth: string,
        receipt: Buffer,
        key: string = randomUUID(),
      ) =>
        (
          await f.reader.query<{
            outcome: string;
            receipt_sha256: string;
            occurred_at: string;
          }>(
            'SELECT * FROM platform.contact_sign($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [...scope(i), key, challenge, receipt, auth],
          )
        ).rows;
      const signNow = async (i: Invite) => {
        await f.read(i.handle);
        const challenge = await open(i);
        assert.ok(challenge, 'a challenge opens after reading');
        const auth = await ceremony(i, challenge);
        return commit(i, challenge, auth, await receiptFor(i, challenge, auth));
      };
      const signatures = async (record: string) =>
        (
          await f.pool.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM platform.signature_outcomes x JOIN platform.signature_obligations o USING(obligation_id) WHERE o.record_id=$1 AND x.kind='signed'",
            [record],
          )
        ).rows[0]!.n;
      const obligation = async (record: string) =>
        (
          await f.pool.query<{
            obligation_id: string;
            status: string;
            pointer_revision: string;
            version_id: string;
            digest: string;
          }>(
            'SELECT * FROM platform.signature_obligations WHERE record_id=$1',
            [record],
          )
        ).rows[0]!;

      await t.test(
        'a named contact signs and the receipt binds the exact version',
        async () => {
          const a = await agreement('RA-1042 replacement lift');
          const v3 = await publish(a.record);
          const waiting = await privateCount(f.pool, {
            tenant: tenantId,
            environment: environmentId,
            company,
            entity,
            what: 'openSignature',
            part: slotField,
          });
          assert.equal(
            await waiting(),
            '0',
            'an unsigned paper alone was counted as a request',
          );
          const i = await requested(a.record, v3);
          assert.equal(
            await waiting(),
            '1',
            'an open signature obligation was missed',
          );
          assert.equal(
            await waiting({ company: randomUUID() }),
            null,
            'a signature crossed companies',
          );
          assert.equal(
            await waiting({ entity: order }),
            null,
            'the wrong type returned a signature count',
          );
          assert.equal(
            await waiting({ part: orderSlotField }),
            null,
            'the wrong field returned a signature count',
          );
          assert.equal(
            await waiting({ entity: order, part: orderSlotField }),
            '0',
            'a signature crossed into the other field',
          );
          const rows = await signNow(i);
          assert.equal(rows.length, 1, 'the signature was stored');
          const stored = (
            await f.pool.query<{
              receipt: Buffer;
              receipt_sha256: string;
              digest: string;
              pointer_revision: string;
              capture: { value: string };
              intent: Buffer;
              client_data_json: Buffer;
              invocation_id: string;
            }>(
              'SELECT * FROM platform.signature_outcomes WHERE outcome_id=$1',
              [rows[0]!.outcome],
            )
          ).rows[0]!;
          const receipt = JSON.parse(stored.receipt.toString('utf8')) as Record<
            string,
            Record<string, unknown>
          >;
          assert.equal(canonicalize(receipt), stored.receipt.toString('utf8'));
          assert.equal(sha256Hex(stored.receipt), stored.receipt_sha256);
          assert.equal(receipt.document!.versionId, v3);
          assert.equal(receipt.document!.sha256, stored.digest);
          assert.equal(receipt.capture!.value, name);
          assert.equal(receipt.slot!.label, 'Customer signature');
          assert.equal(receipt.consent!.revision, 2);
          // The challenge recomputes from the retained intent.
          const challenge = JSON.parse(stored.client_data_json.toString('utf8'))
            .challenge as string;
          assert.equal(
            challenge,
            b64u(
              Buffer.from(
                sha256Hex(
                  Buffer.concat([
                    Buffer.from('northstar.sign-intent/v1\n'),
                    stored.intent,
                  ]),
                ),
                'hex',
              ),
            ),
          );
          assert.equal((await obligation(a.record)).status, 'complete');
          assert.equal(
            await waiting(),
            '0',
            'a complete signature was counted as open',
          );
          const trust = await f.pool.query(
            'SELECT 1 FROM platform.trust_business_change_documents WHERE invocation_id=$1 AND record_id=$2',
            [stored.invocation_id, a.record],
          );
          assert.equal(trust.rowCount, 1, 'one trust receipt names the record');
          // A signed grant stays live: context still reads, open refuses.
          assert.equal((await context(i))?.status, 'complete');
          assert.equal(
            await open(i),
            null,
            'a complete obligation opens nothing',
          );
          // An exact retry returns the stored receipt; double sign is refused.
          assert.equal(await signatures(a.record), 1);
        },
      );

      await t.test(
        'a double sign stores one outcome and an exact retry returns it',
        async () => {
          const a = await agreement('Two tabs');
          const i = await requested(a.record, await publish(a.record));
          await f.read(i.handle);
          const first = (await open(i))!,
            second = (await open(i))!;
          const authA = await ceremony(i, first),
            authB = await ceremony(i, second);
          const key = randomUUID();
          const receiptA = await receiptFor(i, first, authA);
          const receiptB = await receiptFor(i, second, authB);
          const [x, y] = await Promise.all([
            commit(i, first, authA, receiptA, key),
            commit(i, second, authB, receiptB),
          ]);
          assert.equal(x.length + y.length, 1, 'exactly one signature');
          assert.equal(await signatures(a.record), 1);
          if (x.length) {
            const retry = await commit(i, first, authA, receiptA, key);
            assert.equal(retry[0]?.outcome, x[0]!.outcome);
          }
        },
      );

      await t.test(
        'R2 a same-bytes re-request kills the earlier challenge',
        async () => {
          const a = await agreement('Same bytes');
          const v = await publish(a.record);
          const i = await requested(a.record, v);
          await f.read(i.handle);
          const challenge = (await open(i))!;
          const auth = await ceremony(i, challenge);
          // The pointer moves to n+1 over the same version and digest.
          const before = await obligation(a.record);
          await requested(a.record, v);
          const after = await obligation(a.record);
          assert.equal(after.digest, before.digest);
          assert.equal(
            Number(after.pointer_revision),
            Number(before.pointer_revision) + 1,
          );
          // Receipt bytes carry the obligation's current pointer, version and digest.
          const receipt = Buffer.from(
            canonicalize({
              ...(await draftDirect(challenge, auth, i)),
              occurredAt: await proposedTime(),
            }),
          );
          assert.deepEqual(
            await commit(i, challenge, auth, receipt),
            [],
            'an earlier pointer signed',
          );
          assert.equal(await signatures(a.record), 0);
        },
      );

      // A draft built as the superuser from the obligation's current values,
      // for cases where the contact's grant is no longer current.
      // The writer computes captions under the issuer's authority (as
      // contact_recipient installs it), so the draft does the same.
      async function draftDirect(challenge: Buffer, auth: string, i: Invite) {
        const c = await f.pool.connect();
        try {
          await c.query('BEGIN');
          await c.query(
            `SELECT set_config('north_star.tenant_id',g.tenant_id::text,true),
              set_config('north_star.environment_id',g.environment_id::text,true),
              set_config('north_star.principal_id',g.issuer_id::text,true)
            FROM platform.contact_grants g WHERE g.grant_id=$1`,
            [i.grant],
          );
          return (
            await c.query<{ body: Record<string, unknown> }>(
              `SELECT platform.signature_sign_body(g,o,ch,cer,$3,NULL,$4::uuid) AS body
              FROM platform.contact_grants g JOIN platform.signature_obligations o ON o.obligation_id=g.obligation_id,
                platform.signature_challenges ch, platform.contact_ceremonies cer
              WHERE g.grant_id=$1 AND ch.challenge_digest=$2 AND cer.authentication_id=$5`,
              [i.grant, challenge, name, randomUUID(), auth],
            )
          ).rows[0]!.body;
        } finally {
          await c.query('ROLLBACK');
          c.release();
        }
      }

      await t.test(
        'R3 a challenge for v3 cannot sign a repointed v4',
        async () => {
          const a = await agreement('Repointed');
          const v3 = await publish(a.record);
          const i = await requested(a.record, v3);
          await f.read(i.handle);
          const challenge = (await open(i))!;
          const auth = await ceremony(i, challenge);
          const v4 = await publish(a.record);
          const v4digest = (
            await f.pool.query<{ digest: string }>(
              'SELECT digest FROM platform.document_versions WHERE version_id=$1',
              [v4],
            )
          ).rows[0]!.digest;
          // Fixture: repoint without a pointer bump (no writer does this).
          await f.pool.query(
            'UPDATE platform.signature_obligations SET version_id=$2,digest=$3 WHERE record_id=$1',
            [a.record, v4, v4digest],
          );
          const receipt = await receiptFor(i, challenge, auth);
          assert.equal(
            (JSON.parse(receipt.toString()) as { document: { sha256: string } })
              .document.sha256,
            v4digest,
          );
          assert.deepEqual(
            await commit(i, challenge, auth, receipt),
            [],
            'a repointed digest signed',
          );
          assert.equal(await signatures(a.record), 0);
        },
      );

      await t.test(
        'R4 a second signed outcome at one position is refused',
        async () => {
          const a = await agreement('Backstop');
          const i = await requested(a.record, await publish(a.record));
          const [signed] = await signNow(i);
          assert.ok(signed);
          // As the table owner, bypassing the writer and every trigger: only
          // the partial unique index stands.
          const c = await f.pool.connect();
          try {
            await c.query('BEGIN');
            await c.query("SET LOCAL session_replication_role='replica'");
            await assert.rejects(
              c.query(
                `INSERT INTO platform.signature_outcomes(tenant_id,environment_id,company_id,outcome_id,obligation_id,pointer_revision,position,kind,
                signer_account_id,contact_type,contact_id,display_name,role_id,role_label,capacity_label,on_behalf_of,version_id,digest,consent_digest,
                capture,capture_digest,authentication_id,intent,authenticator_data,client_data_json,assertion_signature,credential_id,credential_public_key,
                served_at,disclose_event_id,grant_id,request_key,request_digest,release_id,fence,occurred_at,receipt,receipt_sha256,event_id,invocation_id)
              SELECT tenant_id,environment_id,company_id,gen_random_uuid(),obligation_id,pointer_revision,position,kind,
                signer_account_id,contact_type,contact_id,display_name,role_id,role_label,capacity_label,on_behalf_of,version_id,digest,consent_digest,
                capture,capture_digest,gen_random_uuid(),intent,authenticator_data,client_data_json,assertion_signature,credential_id,credential_public_key,
                served_at,disclose_event_id,grant_id,gen_random_uuid(),request_digest,release_id,fence,occurred_at,receipt,receipt_sha256,gen_random_uuid(),gen_random_uuid()
              FROM platform.signature_outcomes WHERE outcome_id=$1`,
                [signed.outcome],
              ),
              /signature_one_outcome/u,
              'a second outcome was stored',
            );
          } finally {
            await c.query('ROLLBACK');
            c.release();
          }
          assert.equal(await signatures(a.record), 1);
        },
      );

      await t.test('R5 an unverified assertion signs nothing', async () => {
        const a = await agreement('Bad assertion');
        const i = await requested(a.record, await publish(a.record));
        await f.read(i.handle);
        const challenge = (await open(i))!;
        // The reply carries the right challenge; verification failed, so
        // verified_at stays null while answered_at is set and recent.
        const auth = await ceremony(i, challenge, false);
        const receipt = await receiptFor(i, challenge, auth);
        assert.deepEqual(
          await commit(i, challenge, auth, receipt),
          [],
          'an unverified ceremony signed',
        );
        assert.equal(await signatures(a.record), 0);
      });

      await t.test(
        'R6 an edited rate after v3 refuses the v3 signature',
        async () => {
          const a = await agreement('Rate change');
          const i = await requested(a.record, await publish(a.record));
          await f.read(i.handle);
          const challenge = (await open(i))!;
          const auth = await ceremony(i, challenge);
          const receipt = await receiptFor(i, challenge, auth);
          assert.equal((await editRate(a.line, '540')).outcome, 'succeeded');
          assert.deepEqual(
            await commit(i, challenge, auth, receipt),
            [],
            'a stale version signed',
          );
          assert.equal(await signatures(a.record), 0);
        },
      );

      await t.test(
        'R13 a withdrawn disclosure yields zero bytes on a sign link',
        async () => {
          const a = await agreement('Withdrawn field');
          const i = await requested(a.record, await publish(a.record));
          const withdrawn = await f.pool.query(
            'DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) RETURNING *',
            [tenantId, environmentId, disclose(lineField('rate'))],
          );
          assert.ok(withdrawn.rowCount);
          try {
            const read = await f.read(i.handle);
            assert.equal(
              read.rows.length,
              0,
              'a withdrawn field was disclosed',
            );
          } finally {
            await grant(disclose(lineField('rate')), lineField('rate'));
          }
        },
      );

      await t.test(
        'R14 no challenge without a disclosure in this session',
        async () => {
          const a = await agreement('Unread');
          const i = await requested(a.record, await publish(a.record));
          assert.equal(await open(i), null, 'a challenge opened unread');
        },
      );

      await t.test(
        'the time on a receipt is bounded by the ceremony and the database clock',
        async () => {
          const a = await agreement('Clock bounds');
          const i = await requested(a.record, await publish(a.record));
          await f.read(i.handle);
          const challenge = (await open(i))!;
          const auth = await ceremony(i, challenge);
          const early = await receiptFor(
            i,
            challenge,
            auth,
            name,
            '2020-01-01T00:00:00.000000Z',
          );
          assert.deepEqual(await commit(i, challenge, auth, early), []);
          const late = await receiptFor(
            i,
            challenge,
            auth,
            name,
            '2999-01-01T00:00:00.000000Z',
          );
          assert.deepEqual(await commit(i, challenge, auth, late), []);
          const ok = await receiptFor(i, challenge, auth);
          assert.equal((await commit(i, challenge, auth, ok)).length, 1);
        },
      );

      await t.test(
        'a ceremony for another grant, another credential or a consumed prompt cannot sign',
        async () => {
          const a = await agreement('Foreign ceremony');
          const b = await agreement('Second agreement');
          const i = await requested(a.record, await publish(a.record));
          const j = await requested(b.record, await publish(b.record));
          await f.read(i.handle);
          await f.read(j.handle);
          const ci = (await open(i))!,
            cj = (await open(j))!;
          const authJ = await ceremony(j, cj);
          // j's verified ceremony over j's challenge cannot complete i.
          assert.deepEqual(
            await commit(i, ci, authJ, await receiptFor(j, cj, authJ)),
            [],
          );
          // A ceremony consumed by a newer prompt from the same browser is unusable.
          const authI = await ceremony(i, ci);
          await f.pool.query(
            'UPDATE platform.contact_ceremonies SET consumed_at=now() WHERE authentication_id=$1',
            [authI],
          );
          assert.deepEqual(
            await commit(i, ci, authI, await receiptFor(i, ci, authI)),
            [],
          );
          assert.equal(await signatures(a.record), 0);
        },
      );

      await t.test(
        'sign versus re-request: point first kills the old grant; sign first refuses the point',
        async () => {
          const a = await agreement('Point first');
          const v = await publish(a.record);
          const i = await requested(a.record, v);
          await f.read(i.handle);
          const challenge = (await open(i))!;
          const auth = await ceremony(i, challenge);
          const receipt = await receiptFor(i, challenge, auth);
          await requested(a.record, v);
          assert.deepEqual(await commit(i, challenge, auth, receipt), []);
          assert.equal(await signatures(a.record), 0);
          const b = await agreement('Sign first');
          const vb = await publish(b.record);
          const k = await requested(b.record, vb);
          assert.equal((await signNow(k)).length, 1);
          assert.equal(
            await request(b.record, vb),
            null,
            'a complete obligation needs a void first',
          );
        },
      );

      await t.test(
        'sign versus a line edit: the edit waits on the header and the slot reads changed since',
        async () => {
          const a = await agreement('Line race');
          const i = await requested(a.record, await publish(a.record));
          await f.read(i.handle);
          const challenge = (await open(i))!;
          const auth = await ceremony(i, challenge);
          const receipt = await receiptFor(i, challenge, auth);
          const signer = new pg.Client({
            connectionString: f.databaseUrl.replace(
              /\/\/[^@]+@/u,
              '//north_star_contact@',
            ),
          });
          await signer.connect();
          try {
            await signer.query('BEGIN');
            const signed = await signer.query(
              'SELECT * FROM platform.contact_sign($1,$2,$3,$4,$5,$6,$7,$8,$9)',
              [...scope(i), randomUUID(), challenge, receipt, auth],
            );
            assert.equal(signed.rowCount, 1);
            const edit = editRate(a.line, '540');
            await new Promise((resolve) => setTimeout(resolve, 300));
            await signer.query('COMMIT');
            assert.equal((await edit).outcome, 'succeeded');
          } finally {
            await signer.end();
          }
          assert.equal(await signatures(a.record), 1);
          const changed = (
            await f.pool.query<{ changed: boolean }>(
              `SELECT NOT platform.document_generated_allowed(v.generated_source,v.release_id,$2,$3,$1,true) AS changed
            FROM platform.signature_obligations o JOIN platform.document_versions v USING(version_id) WHERE o.record_id=$1`,
              [a.record, company, entity],
            )
          ).rows[0]!.changed;
          assert.equal(changed, true, 'the record changed since the signature');
        },
      );

      await t.test(
        'a replacement invitation keeps the pointer and is refused once signed',
        async () => {
          const a = await agreement('Reissue');
          const i = await requested(a.record, await publish(a.record));
          assert.equal((await signNow(i)).length, 1);
          await assert.rejects(
            f
              .staffAction('reissue', a.record, i.version, i.grant)
              .catch((e: unknown) => {
                throw e;
              }),
          );
        },
      );

      // Replace invitation on the sign link, as the staff page reviews it.
      const reissueTerms = (record: string, version: string, prior: string) =>
        scoped(f.identityPool, f.staff, async (c) =>
          c
            .query<{ terms: Record<string, unknown> | null }>(
              'SELECT platform.contact_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS terms',
              [
                tenantId,
                environmentId,
                staffDigest,
                company,
                signLink.definitionId,
                record,
                version,
                'reissue',
                prior,
                f.realm.generation,
                randomUUID(),
              ],
            )
            .then((r) => r.rows[0]!.terms),
        );

      await t.test(
        "D4 a replacement sign invitation keeps the obligation's version",
        async () => {
          const a = await agreement('Reissue version');
          const v1 = await publish(a.record);
          const i = await requested(a.record, v1);
          const v2 = await publish(a.record);
          assert.ok(
            await reissueTerms(a.record, v1, i.grant),
            'the same version can replace the invitation',
          );
          assert.equal(
            await reissueTerms(a.record, v2, i.grant),
            null,
            'a replacement swapped in another version',
          );
        },
      );

      const sealerPool = new pg.Pool({
        connectionString: f.databaseUrl.replace(
          /\/\/[^@]+@/u,
          '//north_star_receipt_signer@',
        ),
        max: 2,
      });
      const sealerDir = await mkdtemp(join(tmpdir(), 'receipt-sealer-'));
      const alarms: unknown[] = [];
      const sealer = {
        db: pgSealerDb(sealerPool),
        dir: sealerDir,
        operator: 'operator',
        alarm: (a: unknown) => alarms.push(a),
      };
      try {
        const root = await initRoot(sealer);
        // The office Record's Signatures section (staff runtime gateway).
        const documents = f.app.runtime.documents!;
        const target = (recordId: string) => ({
          surfaceId: id('surface.' + local + '_detail'),
          recordId,
          companyId: company,
        });
        const office = (record: string) =>
          f.app.runtime.entry.run({}, (v) =>
            documents.signatures!(v, target(record), [root]),
          );
        const officeBundle = (record: string, outcome: string) =>
          f.app.runtime.entry.run({}, (v) =>
            documents.signatureBundle!(v, target(record), outcome, [root]),
          );

        await t.test(
          'a sealed signature reads signed on the Record and downloads a receipt that verifies',
          async () => {
            const a = await agreement('Office agreement');
            const i = await requested(a.record, await publish(a.record));
            const [signed] = await signNow(i);
            const before = (await office(a.record)).lines[0]!.outcomes[0]!;
            assert.equal(before.seal, 'pending');
            assert.equal(before.canDownload, false);
            await startSealer(sealer, { once: true });
            const read = await office(a.record);
            assert.deepEqual(read.roots, [root]);
            const line = read.lines[0]!;
            assert.equal(line.label, 'Customer signature');
            // COST-LATER-1: the bundle holds the paper, so it asks what the paper
            // prints (`kept-cost-later` proves the question itself).
            const gateway = documents as unknown as {
              printsWithheld: () => Promise<boolean>;
            };
            const asked = t.mock.method(gateway, 'printsWithheld', () =>
              Promise.resolve(true),
            );
            await assert.rejects(
              officeBundle(a.record, line.outcomes[0]!.outcomeId),
              /^Error: “[^”]+\.pdf” prints an amount you may not see, so it does not open for you\./u,
            );
            assert.equal((await office(a.record)).lines.length, 1);
            asked.mock.restore();
            assert.equal(line.fieldId, slotField);
            const outcome = line.outcomes[0]!;
            assert.equal(outcome.outcomeId, signed!.outcome);
            assert.equal(outcome.seal, 'sealed');
            assert.equal(outcome.canDownload, true);
            assert.equal(line.canVoid, true);
            const files = readReceiptBundle(
              (await officeBundle(a.record, signed!.outcome)).bytes,
            );
            assert.equal(files.seals.length, 1);
            assert.equal(
              verifyReceiptBundle(files, { rootKids: [root] }).text,
              'valid — revocation not checked (no current key set supplied)',
            );
          },
        );

        await t.test(
          'ROLE-CHOICES-1 a signed paper and its signer are shown only to who may read all it was made from',
          async () => {
            const a = await agreement('Signed with its rates');
            const unsigned = await agreement('Not signed yet');
            const paper = await publish(unsigned.record);
            const i = await requested(a.record, await publish(a.record));
            const [signed] = await signNow(i);
            await startSealer(sealer, { once: true });
            const headers = { cookie: 'northstar-demo-actor=manager' };
            const them = await f.app.runtime.entry.run({ headers }, (v) =>
              Promise.resolve(v.principalId),
            );
            // One role in this company: the record, its files, not its lines.
            const read = (type: string) =>
              [id(`permission.${type}_read`), id(`entity.${type}`)] as const;
            const pairs = [
              [
                'northstar.runtime:permission.semantic-query-boundary',
                'northstar.runtime:gateway.semantic-query',
              ],
              [
                'northstar.runtime:permission.legal-entity-read-scope',
                'northstar.runtime:scope.legal-entity',
              ],
              read(local),
              ...['view', 'download'].map(
                (what) =>
                  [
                    `northstar.documents:permission.${what}`,
                    'northstar.documents:resource.attachments',
                  ] as const,
              ),
            ] as const;
            const role = randomUUID();
            await f.pool.query(
              `UPDATE platform.current_policy_memberships SET revoked_at=now()
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
              [tenantId, environmentId, them],
            );
            await f.pool.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
              [tenantId, environmentId, role, 'opens-files'],
            );
            const give = (permission: string, resource: string) =>
              f.pool.query(
                'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
                [tenantId, environmentId, role, permission, resource],
              );
            for (const [permission, resource] of pairs)
              await give(permission, resource);
            await f.pool.query(
              `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
              [tenantId, environmentId, them, role, company],
            );
            const theirs = () =>
              f.app.runtime.entry.run({ headers }, (v) =>
                documents.signatures!(v, target(a.record), [root]),
              );
            const bundle = () =>
              f.app.runtime.entry.run({ headers }, (v) =>
                documents.signatureBundle!(
                  v,
                  target(a.record),
                  signed!.outcome,
                  [root],
                ),
              );
            // They do read the record and its files.
            assert.deepEqual(
              await f.app.runtime.entry.run({ headers }, (v) =>
                documents.list(v, target(a.record)),
              ),
              [],
              'the paper stands among the files',
            );
            assert.deepEqual(
              (await theirs()).lines,
              [],
              'the signer of a paper is shown to who may not read it',
            );
            await assert.rejects(bundle(), { status: 404 });
            // Its lines too, but not the name of the company, which no role of
            // one company reads yet: still neither.
            await give(...read(lines));
            assert.deepEqual((await theirs()).lines, []);
            await assert.rejects(bundle(), { status: 404 });
            // ROLE-PDF-1: the tick for papers opens a paper nobody signed, and
            // neither a signed one, nor its bundle, nor its signer.
            await give(
              'northstar.runtime:permission.semantic-operation-boundary',
              'northstar.runtime:gateway.semantic-operation',
            );
            await give(
              id(`permission.document_paper_${local}`),
              id(`entity.${local}`),
            );
            const papers = (record: string) =>
              f.app.runtime.entry.run({ headers }, (v) =>
                documents.list(v, target(record)),
              );
            assert.deepEqual(
              (await papers(unsigned.record)).map((one) => one.versionId),
              [paper],
            );
            const named = await papers(a.record);
            const { rows: kept } = await f.pool.query<{
              link: string;
              version: string;
            }>(
              'SELECT link_id AS link, version_id AS version FROM platform.document_versions WHERE record_id=$1',
              [a.record],
            );
            assert.equal(kept.length, 1);
            const opened = await f.app.runtime.entry
              .run({ headers }, (v) =>
                documents.read(
                  v,
                  target(a.record),
                  kept[0]!.link,
                  kept[0]!.version,
                  () => undefined,
                ),
              )
              .then(
                () => 'opened',
                (error: { status?: number }) => error.status,
              );
            assert.deepEqual((await theirs()).lines, []);
            await assert.rejects(bundle(), { status: 404 });
            // The owner has both, also after the design of the lines changed.
            const stands = async () => {
              const line = (await office(a.record)).lines[0]!;
              assert.equal(line.outcomes[0]!.canDownload, true);
              assert.ok(
                (await officeBundle(a.record, signed!.outcome)).bytes.length >
                  1000,
              );
            };
            await stands();
            await f.live({
              kind: 'addField',
              entity: id('entity.' + lines),
              field: { label: 'Serial', type: 'text', required: false },
            });
            await stands();
            // Said last: the change above gave everybody their rights again.
            assert.deepEqual(named, [], 'a signed paper is named by the tick');
            assert.equal(opened, 404, 'a signed paper is opened by the tick');
          },
        );

        await t.test(
          'R15 a junk seal reads cannot be verified and offers no download',
          async () => {
            const a = await agreement('Junk seal');
            const i = await requested(a.record, await publish(a.record));
            const [signed] = await signNow(i);
            const junk = (
              await f.pool.query<{ seal_id: string }>(
                `INSERT INTO platform.signature_receipt_seals(tenant_id,environment_id,outcome_id,kid,sealed_at,signature)
                SELECT x.tenant_id,x.environment_id,x.outcome_id,k.kid,x.occurred_at+interval '1 second',$2
                  FROM platform.signature_outcomes x, platform.receipt_signing_keys k
                 WHERE x.outcome_id=$1 AND k.retired_at IS NULL AND k.revoked_at IS NULL
                RETURNING seal_id`,
                [signed!.outcome, randomBytes(64)],
              )
            ).rows[0]!.seal_id;
            const outcome = (await office(a.record)).lines[0]!.outcomes[0]!;
            assert.equal(outcome.seal, 'unverifiable', 'a junk seal verified');
            assert.equal(outcome.canDownload, false);
            await assert.rejects(officeBundle(a.record, signed!.outcome), {
              status: 403,
            });
            const flagged = (
              await f.pool.query<{ flagged: boolean }>(
                'SELECT flagged_at IS NOT NULL AS flagged FROM platform.signature_receipt_seals WHERE seal_id=$1',
                [junk],
              )
            ).rows[0]!.flagged;
            assert.equal(flagged, true, 'the junk seal was flagged');
          },
        );

        await t.test(
          'D3 a wrong root setting flags no good seal, and only the office can flag',
          async () => {
            const a = await agreement('Wrong root');
            const i = await requested(a.record, await publish(a.record));
            const [signed] = await signNow(i);
            await startSealer(sealer, { once: true });
            const wrongRoot = randomBytes(32).toString('base64url');
            const read = await f.app.runtime.entry.run({}, (v) =>
              documents.signatures!(v, target(a.record), [wrongRoot]),
            );
            assert.equal(
              read.lines[0]!.outcomes[0]!.seal,
              'unverifiable',
              'a seal read as verified under a wrong root',
            );
            const flagged = (
              await f.pool.query<{ n: number }>(
                'SELECT count(*)::int AS n FROM platform.signature_receipt_seals WHERE outcome_id=$1 AND flagged_at IS NOT NULL',
                [signed!.outcome],
              )
            ).rows[0]!.n;
            assert.equal(
              flagged,
              0,
              'a good seal was flagged under a wrong root',
            );
            assert.equal(
              (await office(a.record)).lines[0]!.outcomes[0]!.seal,
              'sealed',
            );
            const contactMayFlag = (
              await f.pool.query<{ may: boolean }>(
                "SELECT has_function_privilege('north_star_contact','platform.signature_seal_flag(uuid,uuid)','EXECUTE') AS may",
              )
            ).rows[0]!.may;
            assert.equal(
              contactMayFlag,
              false,
              'the contact login may flag a seal',
            );
          },
        );

        const keyRows = async () =>
          (
            await f.reader.query<{ keys: KeyEntry[] }>(
              'SELECT platform.receipt_key_history() AS keys',
            )
          ).rows[0]!.keys;
        const bundleFor = async (i: Invite) => {
          const rows = (
            await f.reader.query<{
              kind: string;
              receipt: Buffer;
              seals: (Seal & { sealId: string; flagged: boolean })[];
              document: Buffer;
            }>(
              'SELECT * FROM platform.contact_signature_receipts($1,$2,$3,$4,$5,true)',
              scope(i),
            )
          ).rows;
          const signed = rows.find((r) => r.kind === 'signed')!;
          return {
            receipt: signed.receipt,
            pdf: signed.document,
            seals: signed.seals.map(({ kid, sealedAt, sig }) => ({
              kid,
              alg: 'Ed25519' as const,
              sealedAt,
              sig,
            })),
            keys: await keyRows(),
            rows,
          };
        };

        await t.test(
          'the isolated sealer seals a receipt that verifies offline from the pinned root',
          async () => {
            const a = await agreement('Sealed agreement');
            const i = await requested(a.record, await publish(a.record));
            assert.equal((await signNow(i)).length, 1);
            await startSealer(sealer, { once: true });
            const bundle = await bundleFor(i);
            assert.equal(bundle.seals.length, 1);
            assert.equal(
              verifyReceiptBundle(bundle, { rootKids: [root] }).text,
              'valid — revocation not checked (no current key set supplied)',
            );
            const edited = Buffer.from(
              bundle.receipt
                .toString()
                .replace(
                  /"occurredAt":"(\d{4})/u,
                  (_, y: string) => `"occurredAt":"${String(Number(y) - 1)}`,
                ),
            );
            assert.equal(
              verifyReceiptBundle(
                { ...bundle, receipt: edited },
                { rootKids: [root] },
              ).ok,
              false,
            );
            // Note 11a: a running sealer commits one more seal by the old key
            // after the rotation read its time; the old key's retirement is
            // still later than that seal.
            const late = await agreement('Late seal');
            const [lateSigned] = await signNow(
              await requested(late.record, await publish(late.record)),
            );
            let lateSeal: string | undefined;
            const racing = {
              ...sealer,
              db: {
                ...sealer.db,
                keyRegister: async (
                  r: Parameters<typeof sealer.db.keyRegister>[0],
                ) => {
                  if (r.eventKind === 'rotate' && lateSeal === undefined) {
                    const w = (
                      await sealerPool.query<{
                        active_kid: string;
                        db_now: string;
                      }>('SELECT * FROM platform.signature_seal_work(0)')
                    ).rows[0]!;
                    lateSeal = (
                      await sealerPool.query<{ id: string }>(
                        'SELECT platform.signature_seal($1,$2,$3,$4,NULL) AS id',
                        [
                          lateSigned!.outcome,
                          w.active_kid,
                          w.db_now,
                          randomBytes(64),
                        ],
                      )
                    ).rows[0]!.id;
                  }
                  return sealer.db.keyRegister(r);
                },
              },
            };
            // After a rotation the original bundle still verifies.
            await rotate(racing);
            assert.ok(lateSeal);
            const retiredAfter = (
              await f.pool.query<{ ok: boolean }>(
                `SELECT k.retired_at>s.sealed_at AS ok FROM platform.signature_receipt_seals s
                  JOIN platform.receipt_signing_keys k USING(kid) WHERE s.seal_id=$1`,
                [lateSeal],
              )
            ).rows[0]!.ok;
            assert.equal(
              retiredAfter,
              true,
              'the old key retired before a seal it made',
            );
            const later = await bundleFor(i);
            assert.equal(
              verifyReceiptBundle(
                { ...bundle, keys: later.keys },
                { rootKids: [root] },
              ).ok,
              true,
            );
            assert.equal(trustedKeys(later.keys, [root]).keys.length, 2);
          },
        );

        await t.test('R8 only the sealer login stores a seal', async () => {
          const a = await agreement('Seal grant');
          const i = await requested(a.record, await publish(a.record));
          const [signed] = await signNow(i);
          const active = (
            await sealerPool.query<{ active_kid: string; db_now: string }>(
              'SELECT * FROM platform.signature_seal_work(0)',
            )
          ).rows[0]!;
          for (const role of [
            'north_star_contact',
            'north_star_runtime',
            'north_star_workflow_worker',
          ]) {
            const client = new pg.Client({
              connectionString: f.databaseUrl.replace(
                /\/\/[^@]+@/u,
                '//' + role + '@',
              ),
            });
            await client.connect();
            try {
              const at = (
                await f.pool.query<{ at: string }>(
                  'SELECT platform.signature_proposed_time() AS at',
                )
              ).rows[0]!.at;
              await client
                .query('SELECT platform.signature_seal($1,$2,$3,$4,NULL)', [
                  signed!.outcome,
                  active.active_kid,
                  at,
                  randomBytes(64),
                ])
                .catch(() => undefined);
            } finally {
              await client.end();
            }
          }
          const seals = await f.pool.query(
            'SELECT 1 FROM platform.signature_receipt_seals WHERE outcome_id=$1',
            [signed!.outcome],
          );
          assert.equal(seals.rowCount, 0, 'another login stored a seal');
        });

        await t.test(
          'the sealer login can execute nothing but its five functions',
          async () => {
            const { rows } = await f.pool.query<{ name: string }>(
              `SELECT p.proname AS name FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname IN ('platform','north_star_internal','north_star_module','public')
              AND has_function_privilege('north_star_receipt_signer',p.oid,'EXECUTE') ORDER BY 1`,
            );
            const granted = rows
              .map((r) => r.name)
              .filter((n) => /seal|receipt_key/u.test(n));
            assert.deepEqual(granted, [
              'receipt_key_register',
              'receipt_key_retire',
              'receipt_key_revoke',
              'signature_seal',
              'signature_seal_work',
            ]);
            const tables = await f.pool.query(
              `SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='platform' AND c.relkind='r'
              AND (has_table_privilege('north_star_receipt_signer',c.oid,'SELECT') OR has_table_privilege('north_star_receipt_signer',c.oid,'INSERT')
                OR has_table_privilege('north_star_receipt_signer',c.oid,'UPDATE'))`,
            );
            assert.equal(tables.rowCount, 0);
          },
        );

        await t.test(
          'the seal writer refuses a time outside its bound and a retired key',
          async () => {
            const a = await agreement('Seal bounds');
            const i = await requested(a.record, await publish(a.record));
            const [signed] = await signNow(i);
            const work = (
              await sealerPool.query<{ active_kid: string; db_now: string }>(
                'SELECT * FROM platform.signature_seal_work(0)',
              )
            ).rows[0]!;
            await assert.rejects(
              sealerPool.query(
                'SELECT platform.signature_seal($1,$2,$3,$4,NULL)',
                [
                  signed!.outcome,
                  work.active_kid,
                  '2020-01-01T00:00:00.000000Z',
                  randomBytes(64),
                ],
              ),
            );
            await assert.rejects(
              sealerPool.query(
                'SELECT platform.signature_seal($1,$2,$3,$4,NULL)',
                [signed!.outcome, root, work.db_now, randomBytes(64)],
              ),
              /not the active key/u,
            );
            // A second successor of one kid is refused.
            await assert.rejects(
              f.pool.query(
                "INSERT INTO platform.receipt_signing_keys(kid,alg,spki,activated_at,predecessor_kid,rotation_statement) SELECT encode(sha256('x'::bytea),'hex'),'Ed25519','x'::bytea,now(),$1,$2",
                [root, randomBytes(64)],
              ),
            );
            // Retirement and revocation are set once.
            await assert.rejects(
              sealerPool.query('SELECT platform.receipt_key_retire($1,$2,$3)', [
                root,
                work.db_now,
                'operator',
              ]),
            );
          },
        );

        await t.test(
          'note 11d the seal writer refuses when the database clock went backwards',
          async () => {
            const a = await agreement('Clock backwards');
            const i = await requested(a.record, await publish(a.record));
            const [signed] = await signNow(i);
            const work = (
              await sealerPool.query<{ active_kid: string; db_now: string }>(
                'SELECT * FROM platform.signature_seal_work(0)',
              )
            ).rows[0]!;
            // The staff clock's floor an hour ahead: staff_observed_time() is NULL.
            await f.pool.query(
              "SELECT setval('north_star_internal.staff_clock_microseconds',(extract(epoch FROM clock_timestamp())*1000000)::bigint+3600000000)",
            );
            try {
              await assert.rejects(
                sealerPool.query(
                  'SELECT platform.signature_seal($1,$2,$3,$4,NULL)',
                  [
                    signed!.outcome,
                    work.active_kid,
                    work.db_now,
                    randomBytes(64),
                  ],
                ),
                /refused/u,
                'a seal was stored with no observed time',
              );
            } finally {
              await f.pool.query(
                "SELECT setval('north_star_internal.staff_clock_microseconds',(extract(epoch FROM clock_timestamp())*1000000)::bigint)",
              );
            }
          },
        );

        await t.test(
          'R9 a void keeps the original and adds a void receipt',
          async () => {
            const a = await agreement('Voided agreement');
            const i = await requested(a.record, await publish(a.record));
            const [signed] = await signNow(i);
            const voided = await scoped(f.identityPool, f.staff, async (c) => {
              const requestId = randomUUID();
              const terms = (
                await c.query<{
                  terms: { receipt: Record<string, unknown> } | null;
                }>(
                  'SELECT platform.signature_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS terms',
                  [
                    tenantId,
                    environmentId,
                    staffDigest,
                    company,
                    signLink.definitionId,
                    a.record,
                    null,
                    'void-signature',
                    signed!.outcome,
                    f.realm.generation,
                    requestId,
                    'Customer asked to correct the rate',
                  ],
                )
              ).rows[0]!.terms;
              assert.ok(terms, 'void terms');
              const at = (
                await c.query<{ at: string }>(
                  'SELECT platform.signature_proposed_time() AS at',
                )
              ).rows[0]!.at;
              const receipt = Buffer.from(
                canonicalize({
                  ...terms.receipt,
                  receiptId: randomUUID(),
                  occurredAt: at,
                }),
              );
              return (
                await c.query<{ result: { voided: boolean } | null }>(
                  'SELECT platform.signature_staff_commit($1,$2,$3,$4,$5,$6,$7,$8,$9) AS result',
                  [
                    tenantId,
                    environmentId,
                    staffDigest,
                    JSON.stringify(terms),
                    null,
                    receipt,
                    null,
                    null,
                    requestId,
                  ],
                )
              ).rows[0]!.result;
            });
            assert.equal(voided?.voided, true);
            const rows = (
              await f.reader.query<{
                kind: string;
                receipt: Buffer;
                receipt_sha256: string;
              }>(
                'SELECT * FROM platform.contact_signature_receipts($1,$2,$3,$4,$5,false)',
                scope(i),
              )
            ).rows;
            assert.equal(rows.length, 2, 'the void outcome is missing');
            const original = rows.find((r) => r.kind === 'signed')!;
            const voidReceipt = JSON.parse(
              rows.find((r) => r.kind === 'voided')!.receipt.toString(),
            ) as {
              voids: { receiptSha256: string };
            };
            assert.equal(
              voidReceipt.voids.receiptSha256,
              original.receipt_sha256,
            );
            assert.equal((await obligation(a.record)).status, 'voided');
            // Note 10c: the office bundle of the voided signature carries the
            // void receipt, and the void verifies against this receipt.
            await startSealer(sealer, { once: true });
            const files = readReceiptBundle(
              (await officeBundle(a.record, signed!.outcome)).bytes,
            );
            assert.ok(
              files.voided,
              'the bundle of a voided signature has no void',
            );
            assert.equal(
              voidVerdict(files, files.voided, { rootKids: [root] }).ok,
              true,
            );
            // A re-request after the void is a new point.
            assert.ok(await request(a.record, i.version));
          },
        );

        await t.test(
          'note 7 a void is never dated before the signature it voids',
          async () => {
            const a = await agreement('Backdated void');
            const i = await requested(a.record, await publish(a.record));
            const [signed] = await signNow(i);
            // One microsecond before the signature, still inside the 5 s
            // bound of the database clock.
            const early = (
              await f.pool.query<{ at: string }>(
                `SELECT platform.signature_time_text(occurred_at-interval '1 microsecond') AS at
                  FROM platform.signature_outcomes WHERE outcome_id=$1`,
                [signed!.outcome],
              )
            ).rows[0]!.at;
            const commitVoid = (proposed: string | null) =>
              scoped(f.identityPool, f.staff, async (c) => {
                const requestId = randomUUID();
                const terms = (
                  await c.query<{
                    terms: { receipt: Record<string, unknown> } | null;
                  }>(
                    'SELECT platform.signature_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS terms',
                    [
                      tenantId,
                      environmentId,
                      staffDigest,
                      company,
                      signLink.definitionId,
                      a.record,
                      null,
                      'void-signature',
                      signed!.outcome,
                      f.realm.generation,
                      requestId,
                      'Signed by mistake',
                    ],
                  )
                ).rows[0]!.terms;
                assert.ok(terms, 'void terms');
                const at =
                  proposed ??
                  (
                    await c.query<{ at: string }>(
                      'SELECT platform.signature_proposed_time() AS at',
                    )
                  ).rows[0]!.at;
                const receipt = Buffer.from(
                  canonicalize({
                    ...terms.receipt,
                    receiptId: randomUUID(),
                    occurredAt: at,
                  }),
                );
                return (
                  await c.query<{ result: { voided: boolean } | null }>(
                    'SELECT platform.signature_staff_commit($1,$2,$3,$4,$5,$6,$7,$8,$9) AS result',
                    [
                      tenantId,
                      environmentId,
                      staffDigest,
                      JSON.stringify(terms),
                      null,
                      receipt,
                      null,
                      null,
                      requestId,
                    ],
                  )
                ).rows[0]!.result;
              });
            assert.equal(
              await commitVoid(early),
              null,
              'a void was dated before the signature it voids',
            );
            assert.equal((await commitVoid(null))?.voided, true);
          },
        );

        await t.test(
          'a homeowner signs a change order through the same block',
          async () => {
            const record = await f.world.create(
              orderLocal,
              { name: 'Add a second outlet' },
              { homeowner: f.morgan },
            );
            const i = await requested(
              record.recordId,
              await publish(record.recordId, orderLocal, orderSheet.templateId),
              orderLink.definitionId,
            );
            assert.equal((await signNow(i)).length, 1);
          },
        );
      } finally {
        await sealerPool.end();
        await rm(sealerDir, { recursive: true, force: true });
      }
    });
  },
);
