// postgres-suite: postgres-540 (estimate 650 s)
/**
 * BATCH-273, joined tests on PostgreSQL: a paper of linked records that the
 * customer signed (PAPERS-LINKED-1), and the office that bills those records in
 * shares (SECTIONS-ONE-BILL-1). What is billed is not printed, so it opens
 * nothing; a stage, a job or an archive that the paper prints or counts does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  customerDisclosePermission,
  templateFieldIds,
} from '../../packages/canonical-model/src/document-template-schema.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import {
  PAPERS,
  signedDesign,
  type PaperName,
} from '../helpers/batch-273-signed-design.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { stageField } from '../helpers/linked-paper-design.js';
import { BILL, DEAL, PRICE, SECTION } from '../helpers/proof2-make-contract.js';
import { N, field } from '../helpers/proof-names.js';
import { recordTables } from '../helpers/sections-tables.js';
import { signerOf } from '../helpers/signed-record.js';

const WAITS = /waits for the customer's signature on this version/u;
type Named = Readonly<Record<string, string>>;

test(
  'BATCH-273: a job that the customer signed, and its sections are billed',
  { timeout: 1_200_000 },
  async (t) =>
    withCustomerLink('batch-273-signed', async (f) => {
      await f.enroll();
      const { papers, patches } = signedDesign();
      await f.live({
        kind: 'changeSet',
        patches: patches.flatMap((patch) => {
          const set = patch as { kind: string; patches?: readonly unknown[] };
          return set.kind === 'changeSet' ? set.patches! : [patch];
        }),
      });
      const targets =
        (await f.customize.service.targets()).customerLinkTargets ?? [];
      const names = Object.keys(PAPERS) as PaperName[];
      const links = Object.fromEntries(
        names.map((name) => [
          name,
          draftCustomerLink(targets, {
            kind: 'declareCustomerLink',
            revisionId: papers[name].revisionId,
            label: `Sign the ${PAPERS[name].label}`,
            contactRelationId: `${N}relation.${DEAL}_signer`,
            maximumLifetimeHours: 2,
            signatureFieldId: PAPERS[name].slot,
          }),
        ]),
      ) as Record<PaperName, ReturnType<typeof draftCustomerLink>>;
      await f.live({ kind: 'changeSet', patches: names.map((n) => links[n]) });
      const { tenantId, environmentId } = f.staff;
      const grant = (permission: string, resource: string) =>
        f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [tenantId, environmentId, f.principalId, permission, resource],
        );
      for (const shown of new Set([
        ...names.flatMap((name) => templateFieldIds(papers[name] as never)),
        stageField(SECTION),
      ]))
        await grant(customerDisclosePermission(shown), shown);
      for (const name of ['view', 'download'])
        await grant(
          `northstar.documents:permission.${name}`,
          'northstar.documents:resource.attachments',
        );

      const { world, pool } = f;
      const { request, sign } = signerOf(f);
      const revision = async (type: string, id: string) =>
        (await world.read(type, id)).revision;
      const press = async (operation: string, input: object) => {
        const done = await world.invoke(operation, input as never);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
      };
      const act = async (type: string, id: string, action: string) =>
        press(`${type}_action_${action}`, {
          recordId: id,
          expectedRevision: await revision(type, id),
        });
      const said = (run: Promise<unknown>) =>
        run.then(
          () => 'done',
          (error: Error) => error.message,
        );
      const create = async (type: string, values: Named, to: Named) =>
        (await world.create(type, values, to)).recordId;
      const section = async (project: string, name: string, price: string) => {
        const id = await create(
          SECTION,
          { name, currency: 'CAD', price },
          { project, customer: f.morgan },
        );
        const line = await create(
          PRICE,
          { line_number: '1', work: name, agreed: price },
          { parent: id },
        );
        await act(SECTION, id, 'include');
        return { id, line };
      };
      /** A job of 2,400.00, 1,500.00 and 700.00, agreed; its first in work. */
      const job = async (name: string) => {
        const id = await create(
          DEAL,
          { name, currency: 'CAD' },
          { customer: f.morgan, signer: f.morgan },
        );
        const sections = [
          await section(id, 'Posts', '2400'),
          await section(id, 'Frame', '1500'),
          await section(id, 'Doors', '700'),
        ];
        await act(DEAL, id, 'agree');
        await act(SECTION, sections[0]!.id, 'start_work');
        return { id, sections };
      };
      const publish = async (id: string, name: PaperName) =>
        (await f.publish(id, DEAL, papers[name].templateId)).versionId;
      const ask = async (id: string, name: PaperName) =>
        request(links[name].definitionId, id, await publish(id, name));
      const signed = async (name: string) => {
        const made = await job(name);
        await sign(await ask(made.id, 'named'));
        await sign(await ask(made.id, 'every'));
        return made;
      };
      const billUpTo = async (
        { id, line }: { readonly id: string; readonly line: string },
        upTo: string,
      ) =>
        press(`${SECTION}_bill_generate`, {
          recordId: id,
          expectedRevision: await revision(SECTION, id),
          shares: [{ lineId: line, upTo }],
        });
      const billed = async (bill: string) =>
        (
          await world.list(`${N}query.${BILL}_lines_list`, {
            parentScope: {
              recordId: bill,
              relationId: `${N}relation.${BILL}_lines_parent`,
            },
          })
        ).map(({ values }) =>
          Number(values[field(`${BILL}_lines_amount`)]).toFixed(2),
        );
      const deadlocks = async () =>
        (
          await pool.query<{ n: string }>(
            'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname = current_database()',
          )
        ).rows[0]!.n;

      await t.test(
        'half of a section is billed after the signature: both signed moves are still open',
        async () => {
          for (const move of ['close', 'settle']) {
            const { id, sections } = await signed(`Billed ${move}`);
            const done = await billUpTo(sections[0]!, '50');
            const { documentId } = done.capabilityResult as {
              documentId: string;
            };
            assert.deepEqual(await billed(documentId), ['1200.00']);
            assert.equal(
              await said(act(DEAL, id, move)),
              'done',
              'a bill opened a paper that prints nothing of it',
            );
          }
        },
      );

      await t.test(
        'a section changes its stage: open where the paper leaves stages out, refused where it prints every one',
        async () => {
          const { id, sections } = await signed('Stage');
          await act(SECTION, sections[0]!.id, 'finish');
          assert.match(
            await said(act(DEAL, id, 'settle')),
            WAITS,
            'moved on a paper whose printed stage is another one now',
          );
          const read = await f.app.runtime.entry.run({}, (view) =>
            f.app.runtime.documents!.signatures!(
              view,
              {
                surfaceId: `${N}surface.${DEAL}_detail`,
                recordId: id,
                companyId: company,
              },
              [],
            ),
          );
          assert.deepEqual(
            read.lines
              .map((line) => [line.fieldId, line.changedSince])
              .toSorted(),
            [
              [PAPERS.named.slot, false],
              [PAPERS.every.slot, true],
            ].toSorted(),
          );
          assert.equal(await said(act(DEAL, id, 'close')), 'done');
        },
      );

      await t.test(
        'a section that moved to another job, was archived or was cancelled is no longer what was signed',
        async () => {
          const other = await create(
            DEAL,
            { name: 'Another job', currency: 'CAD' },
            { customer: f.morgan },
          );
          const tables = (await recordTables(pool))(SECTION);
          const changes: Readonly<
            Record<string, (id: string, line: string) => Promise<unknown>>
          > = {
            // Customize makes no action that sets this link later; a
            // hand-written design may have one.
            moved: (id) =>
              pool.query(
                `UPDATE ${tables.name} SET ${tables.link('project')}=$1 WHERE record_id=$2`,
                [other, id],
              ),
            // A section goes after its own lines, as on its page.
            archived: async (id, line) => {
              for (const [type, one] of [
                [PRICE, line],
                [SECTION, id],
              ] as const)
                await press(`${type}_archive`, {
                  recordId: one,
                  expectedRevision: await revision(type, one),
                });
            },
          };
          for (const [name, change] of Object.entries(changes)) {
            const { id, sections } = await signed(`Section ${name}`);
            await change(sections[1]!.id, sections[1]!.line);
            assert.match(
              await said(act(DEAL, id, 'close')),
              WAITS,
              `a section was ${name} and the signed job still closed`,
            );
          }
          // An extra that was approved, signed for and then dropped.
          const { id } = await job('Section cancelled');
          const extra = await create(
            SECTION,
            { name: 'Extra', currency: 'CAD', price: '300', answer: 'Yes' },
            { project: id, customer: f.morgan },
          );
          await act(SECTION, extra, 'ask');
          await act(SECTION, extra, 'approve');
          await sign(await ask(id, 'named'));
          await act(SECTION, extra, 'drop');
          assert.match(
            await said(act(DEAL, id, 'close')),
            WAITS,
            'a section was cancelled and the signed job still closed',
          );
        },
      );

      await t.test(
        'a cancelled section that was made again is printed once, or with its stage',
        async () => {
          const { id } = await job('Again');
          for (const drop of [true, false]) {
            const extra = await create(
              SECTION,
              { name: 'Awning', currency: 'CAD', price: '300', answer: 'Yes' },
              { project: id, customer: f.morgan },
            );
            await act(SECTION, extra, 'ask');
            await act(SECTION, extra, drop ? 'decline' : 'approve');
          }
          const text = async (name: PaperName) => {
            const { rows } = await pool.query<{ bytes: Buffer }>(
              `SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`,
              [await publish(id, name)],
            );
            return documentPdfText(rows[0]!.bytes);
          };
          const once = await text('named');
          assert.equal(once.split('Awning').length - 1, 1, once);
          assert.ok(once.includes('4,900.00'), once);
          const both = await text('every');
          assert.equal(both.split('Awning').length - 1, 2, both);
          for (const stage of ['Declined', 'Approved'])
            assert.equal(both.split(stage).length - 1, 1, both);
        },
      );

      await t.test(
        'the customer signs while the office bills: both go through, neither ends the other',
        async () => {
          const before = await deadlocks();
          for (const round of ['1', '2', '3']) {
            const { id, sections } = await job(`At once ${round}`);
            const invite = await ask(id, 'named');
            const [bill] = await Promise.all([
              billUpTo(sections[0]!, '50'),
              sign(invite),
            ]);
            assert.equal(bill.outcome, 'succeeded');
            assert.equal(await said(act(DEAL, id, 'close')), 'done');
          }
          assert.equal(
            await deadlocks(),
            before,
            'a signature and a bill waited for each other',
          );
        },
      );
    }),
);
