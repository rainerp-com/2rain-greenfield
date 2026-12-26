// postgres-suite: postgres-219 (estimate 180 s)
/**
 * ROLE-PDF-1: papers that were made before the design changed. A price that is
 * hidden from a role today closes the older papers that print it, to that role
 * alone; the paper as it is designed now is made and opened.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { documentOffers } from '../../packages/customization/src/targets.js';
import { PAPER_NOT_WHOLE } from '../../packages/postgres-provider/src/document-attachments.js';
import { worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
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

const parsed = (patch: unknown): CustomizationPatch => {
  const result = parseCustomizationPatch(patch);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
const TYPES = parsed({ kind: 'changeSet', patches: PAPER_TYPES });
const offers = (authored: unknown) =>
  documentOffers(catalogDefinition(authored as never) as never)
    .documentTemplateTargets ?? [];
const typed = applyCustomizationPatches(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  [TYPES],
  undefined,
  true,
);
assert.ok(typed.status === 'applied', JSON.stringify(typed));
const quote = paperOf(offers(typed.authored), 'hire', QUOTE);
// It reads nothing through a link, so no older check asks about it.
const plain = paperOf(offers(typed.authored), 'hire', {
  label: 'Price sheet',
  documentKind: 'quote',
  identityField: field('hire_name'),
  fields: [field('hire_name'), field('hire_price')],
  format: { currency: 'CAD' },
});
const role = (roleKey: string, label: string) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: HIRE.map((one) => `${NS}permission.${one}_read`),
    choices: ['makePapers'],
  },
});
const papered = applyCustomizationPatches(
  typed.authored,
  [parsed(quote)],
  undefined,
  true,
);
assert.ok(papered.status === 'applied', JSON.stringify(papered));
const withoutPrice = paperOf(
  offers(papered.authored),
  'hire',
  {
    ...QUOTE,
    fields: QUOTE.fields.filter((id) => id !== field('hire_price')),
  },
  quote.templateId,
);

test(
  'a price hidden from the role closes the papers that were made before',
  { timeout: 900_000 },
  async () =>
    withEphemeralPostgres(
      'role-papers-later',
      async ({ connection: c, pool }) => {
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const options = {
          compiledApplication: installableRelease([
            TYPES,
            ...[quote, plain, role('clerk', 'Clerk')].map(parsed),
          ]),
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          port: 0,
          tenantSlug: 'role-papers-later',
          documentDemoScanner: true as const,
        };
        const app = await startComposedApplication(options);
        const customize = await openCustomizeService(options);
        try {
          const live = async (change: unknown) => {
            const draft = await customize.service.draft(
              change,
              'visualBuilder',
            );
            assert.equal(draft.status, 'drafted', JSON.stringify(draft));
            await customize.service.approve(draft.patchId);
            await customize.service.activate(draft.patchId);
          };
          // Only the owner, or who holds what a tick brings, may write one.
          assert.match(
            JSON.stringify(
              await customize.service.draft(
                role('desk', 'Desk'),
                'visualBuilder',
              ),
            ),
            /CUSTOMIZE_ROLE_NOT_DELEGABLE/u,
          );
          const shop = await rolePapers({
            pool,
            runtime: app.runtime,
            world: worldOver(app.runtime, String(c.database)),
          });
          const { files, hold, inOrder, make, open, refused, whole } = shop;
          const target = await shop.farm();
          await hold(HIRE, ['makePapers']);
          const clerks = await make(target, quote);
          const managers = await make(target, quote, 'manager');
          const priced = await make(target, plain, 'manager');
          whole(await open(target, managers));
          // Hidden while the design still prints it: the paper is refused, not cut.
          await live({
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

          await live(withoutPrice);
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
        } finally {
          await customize.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
