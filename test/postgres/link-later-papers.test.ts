// postgres-suite: postgres-676 (estimate 260 s)
/**
 * LINK-SET-LATER S3, B5: a paper names the one it was made for. When the
 * record goes to somebody else, no customer's link offers or opens a paper of
 * before, the open links stop, and the person who changes it is told how many.
 * Inside the company the paper stays.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { mayChange } from '../helpers/link-later-change.js';
import {
  linkLaterPages,
  reasonOf,
  type Preview,
} from '../helpers/link-later-world.js';

test('the papers of the one before', { timeout: 900_000 }, (t) =>
  withCustomerLink('link-later-papers', async (f) => {
    const own = (kind: string, name: string) =>
      `northstar.app:${kind}.${f.local}_${name}`;
    const card_ = `northstar.app:entity.${f.local}`;
    const filesLink = own('link', 'files_wanted');
    await f.live({
      kind: 'changeSet',
      patches: [
        {
          kind: 'addLink',
          entity: card_,
          target: 'northstar.app:entity.party',
          label: 'Customer',
          required: false,
        },
        {
          kind: 'addDocumentField',
          schemaVersion: 'northstar.document-field/v1',
          type: 'files',
          entityId: card_,
          fieldId: own('field', 'files'),
          label: 'Files',
          maxCount: 4,
          required: false,
          allowedCategoryIds: [own('category', 'photo')],
        },
        {
          kind: 'addUploadCategory',
          schemaVersion: 'northstar.document-category/v1',
          entityId: card_,
          fieldId: own('field', 'files'),
          categoryId: own('category', 'photo'),
          label: 'Photo',
          contentTypes: ['image/png'],
          maxBytes: 1024,
          maxCount: 4,
          required: false,
          retentionClass: 'northstar.documents:retention.manual',
          visibility: 'customer',
          documentExpiryDate: null,
        },
        {
          kind: 'declareCustomerLink',
          schemaVersion: 'northstar.customer-link/v1',
          definitionId: filesLink,
          label: 'Send us photos',
          entityId: card_,
          contactRelationId: own('relation', 'recipient'),
          maximumLifetimeHours: 4,
          purpose: {
            kind: 'submitFiles',
            fieldId: own('field', 'files'),
            categoryIds: [own('category', 'photo')],
          },
        },
      ],
    });
    await f.live(mayChange(f.local, ['recipient', 'customer']));
    const pages = linkLaterPages({
      run: (_actor, body) => f.app.runtime.entry.run({}, body),
      gateway: f.app.runtime.linkChanges,
    });
    const card = (
      await f.world.create(
        f.local,
        { name: 'Quote for Morgan' },
        { recipient: f.morgan },
      )
    ).recordId;
    const offered = async () => {
      const client = await f.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `SELECT set_config('north_star.tenant_id',$1,true),
                  set_config('north_star.environment_id',$2,true),
                  set_config('north_star.principal_id',$3,true)`,
          [f.staff.tenantId, f.staff.environmentId, f.principalId],
        );
        await client.query('SET LOCAL ROLE north_star_runtime');
        return (
          await client.query<{ id: string }>(
            'SELECT version_id::text AS id FROM platform.contact_publications($1,$2,$3,$4)',
            [
              company,
              `northstar.app:entity.${f.local}`,
              card,
              f.link.definitionId,
            ],
          )
        ).rows.map(({ id }) => id);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    };
    const forMorgan = (await f.publish(card)).versionId;
    assert.deepEqual(await offered(), [forMorgan]);
    await f.enroll(card);
    const invite = await f.issue(card, forMorgan);
    const reads = await f.redeem(invite, await f.account(f.morgan));
    assert.ok(reads);
    assert.equal((await f.read(reads)).rows.length, 1);

    const at = pages.ask(f.local, 'recipient', card, f.taylor, company);

    await t.test(
      'another customer, the same contact: his links and papers stop',
      async () => {
        const { recordId } = await f.world.create(
          f.local,
          { name: 'Quote for Morgan’s firm' },
          { recipient: f.morgan, customer: f.morgan },
        );
        const paper = (await f.publish(recordId)).versionId;
        await f.issue(recordId, paper);
        await f.staffAction('issue', recordId, null, null, company, filesLink);
        /** The grants of the record that are live, by what they are for. */
        const live = async () => {
          const client = await f.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              `SELECT set_config('north_star.tenant_id',$1,true),
                      set_config('north_star.environment_id',$2,true),
                      set_config('north_star.principal_id',$3,true)`,
              [f.staff.tenantId, f.staff.environmentId, f.principalId],
            );
            const { rows } = await client.query<{ is: string }>(
              `SELECT CASE WHEN g.version_id IS NULL THEN 'files' ELSE 'paper' END AS is
                 FROM platform.contact_grants g
                WHERE g.record_id=$1 AND (platform.contact_live_grant(g.grant_id,g.restore_generation)).grant_id IS NOT NULL
                ORDER BY 1`,
              [recordId],
            );
            return rows.map((row) => row.is);
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        assert.deepEqual(await live(), ['files', 'paper']);
        const other = pages.ask(
          f.local,
          'customer',
          recordId,
          f.taylor,
          company,
        );
        const seen = await pages.look(other);
        assert.equal(seen.kind, 'preview', JSON.stringify(seen));
        const { stops, papers } = seen as Preview;
        assert.deepEqual({ stops, papers }, { stops: 2, papers: 1 });
        assert.equal(
          reasonOf(await pages.yes(other, seen as Preview)),
          'changed',
        );
        assert.deepEqual(
          await live(),
          [],
          'a link of the customer before goes on working',
        );
      },
    );

    await t.test('the review tells what stops', async () => {
      const seen = await pages.look(at);
      assert.equal(seen.kind, 'preview', JSON.stringify(seen));
      const { stops, papers } = seen as Preview;
      assert.deepEqual({ stops, papers }, { stops: 1, papers: 1 });
      // A look stops nothing.
      assert.equal((await f.read(reads)).rows.length, 1);
      assert.deepEqual(await offered(), [forMorgan]);
    });

    await t.test('after it neither is offered nor opened', async () => {
      assert.equal(reasonOf(await pages.change(at)), 'changed');
      assert.deepEqual(await offered(), [], 'the paper of before is offered');
      assert.equal(
        (await f.read(reads)).rows.length,
        0,
        'the paper of before is opened',
      );
      await assert.rejects(f.issue(card, forMorgan));
      // Inside the company it is there as before.
      const { rows } = await f.pool.query(
        'SELECT FROM platform.document_versions WHERE version_id=$1',
        [forMorgan],
      );
      assert.equal(rows.length, 1);
    });

    await t.test('a new paper goes to the new one', async () => {
      const forTaylor = (await f.publish(card)).versionId;
      assert.deepEqual(
        await offered(),
        [forTaylor],
        'the paper of before is offered',
      );
      // Back again: neither the one of before nor this one.
      const back = pages.ask(f.local, 'recipient', card, f.morgan, company);
      const seen = await pages.look(back);
      assert.equal((seen as Preview).papers, 1);
      assert.equal(reasonOf(await pages.change(back)), 'changed');
      assert.deepEqual(await offered(), []);
      // His link of then has the right contact again, and an old paper.
      assert.equal(
        (await f.read(reads)).rows.length,
        0,
        'an old link opens the paper of before',
      );
    });

    await t.test('a yes that is not the one of the page', async () => {
      const own = (
        await f.world.create(
          f.local,
          { name: 'Another' },
          { recipient: f.morgan },
        )
      ).recordId;
      const other = pages.ask(f.local, 'recipient', own, f.taylor, company);
      const seen = (await pages.look(other)) as Preview;
      const { digest } = seen.confirmation;
      const changed = {
        ...seen,
        confirmation: {
          ...seen.confirmation,
          digest: digest.replace(/.$/u, (one) => (one === 'A' ? 'Q' : 'A')),
        },
      };
      assert.equal(reasonOf(await pages.yes(other, changed)), 'moved');
      const { rowCount } = await f.pool.query(
        `SELECT FROM platform.trust_business_change_documents
          WHERE record_id=$1 AND action_id LIKE '%_set_recipient'`,
        [own],
      );
      assert.equal(rowCount, 0);
      assert.equal(reasonOf(await pages.yes(other, seen)), 'changed');
    });
  }),
);
