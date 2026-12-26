// postgres-suite: postgres-219 (estimate 240 s)
/**
 * ROLE-PDF-1: papers that were made before the design changed. A price that is
 * hidden from a role today closes the older papers that print it, to that role
 * alone; the paper as it is designed now is made and opened.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { documentPaperPermission } from '../../packages/canonical-model/src/documents.js';
import { documentOffers } from '../../packages/customization/src/targets.js';
import { PAPER_NOT_WHOLE } from '../../packages/postgres-provider/src/document-attachments.js';
import { withCustomerLink } from '../helpers/customer-link-fixture.js';
import {
  entity,
  field,
  HIRE,
  NOT_SEEN,
  NS,
  PAPER_TYPES,
  paperOf,
  QUOTE,
  rolePapers,
} from '../helpers/role-papers.js';

test(
  'a price hidden from the role closes the papers that were made before',
  { timeout: 900_000 },
  async () =>
    withCustomerLink('role-papers-later', async (f) => {
      const { pool } = f;
      const { tenantId, environmentId } = f.staff;
      const offers = (definition: unknown) =>
        documentOffers(definition as never).documentTemplateTargets ?? [];
      const design = async () =>
        (
          await pool.query<{ app: unknown }>(
            'SELECT platform.document_app($1,$2) AS app',
            [tenantId, environmentId],
          )
        ).rows[0]!.app;
      await f.live({ kind: 'changeSet', patches: PAPER_TYPES });
      const quote = paperOf(offers(await design()), 'hire', QUOTE);
      // It reads nothing through a link, so no older check asks about it.
      const plain = paperOf(offers(await design()), 'hire', {
        label: 'Price sheet',
        documentKind: 'quote',
        identityField: field('hire_name'),
        fields: [field('hire_name'), field('hire_price')],
        format: { currency: 'CAD' },
      });
      await f.live({ kind: 'changeSet', patches: [quote, plain] });
      const clerk = {
        kind: 'saveStaffRole',
        role: {
          roleKey: 'clerk',
          label: 'Clerk',
          applicationPermissions: HIRE.map(
            (one) => `${NS}permission.${one}_read`,
          ),
          choices: ['makePapers'],
        },
      };
      // Only the owner, or who holds what a tick brings, may write one.
      await assert.rejects(f.live(clerk), /CUSTOMIZE_ROLE_NOT_DELEGABLE/u);
      for (const one of HIRE)
        await pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [
            tenantId,
            environmentId,
            f.app.runtime.identity.principalId,
            documentPaperPermission(`${NS}entity.${one}`),
            `${NS}entity.${one}`,
          ],
        );
      await f.live(clerk);
      const shop = await rolePapers({
        pool,
        runtime: f.app.runtime,
        world: f.world,
      });
      const { files, hold, inOrder, make, open, refused, whole } = shop;
      const target = await shop.farm();
      await hold(HIRE, ['makePapers']);
      const clerks = await make(target, quote);
      const managers = await make(target, quote, 'manager');
      const priced = await make(target, plain, 'manager');
      whole(await open(target, managers));
      // Hidden while the design still prints it: the paper is refused, not cut.
      await f.live({
        kind: 'declareRoleReads',
        roleKey: 'clerk',
        entity: entity('hire'),
        hiddenFields: [field('hire_price')],
      });
      await shop.design();
      await hold(HIRE, ['makePapers']);
      const before = await shop.papers();
      await refused(make(target, quote), 403, PAPER_NOT_WHOLE);
      assert.equal(await shop.papers(), before);
      assert.deepEqual(await files(target), []);
      await refused(open(target, managers), 404, NOT_SEEN);
      // The same role in every company, with files and the companies' own read:
      // it opens papers without the tick, and this one no more than with it.
      await hold([...HIRE, 'legal_entity'], ['openFiles'], { at: null });
      await refused(open(target, managers), 404, NOT_SEEN);
      await refused(open(target, priced), 404, NOT_SEEN);
      await hold([...HIRE, 'legal_entity'], ['openFiles'], {
        at: null,
        key: 'desk',
      });
      whole(await open(target, managers));
      assert.match(await open(target, priced), /451\.25/u);

      await f.live(
        paperOf(
          offers(await design()),
          'hire',
          {
            ...QUOTE,
            fields: QUOTE.fields.filter((id) => id !== field('hire_price')),
          },
          quote.templateId,
        ),
      );
      await shop.design();
      await hold(HIRE, ['makePapers']);
      await refused(open(target, managers), 404, NOT_SEEN);
      await refused(open(target, clerks), 404, NOT_SEEN);
      assert.deepEqual(await files(target), []);
      const made = await make(target, quote);
      const now = await open(target, made);
      inOrder(now, ['Hire 7', 'Maple Farm', 'Digger']);
      assert.ok(!now.includes('451.25'));
      assert.deepEqual(await files(target), [made.versionId]);
      // A role that sees the price still opens the old one.
      await hold(HIRE, ['makePapers'], { key: 'desk' });
      whole(await open(target, managers));
      whole(await open(target, clerks, 'manager'));
    }),
);
