import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openStaffDraftingService } from '../../apps/api/src/staff-drafting.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  answersOf,
  changedToFit,
  leftOut,
  publish,
  type bakeryVersions,
} from './bakery.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { pending } from './staff-passkey-review.js';

/**
 * ANSWERS-SIGNED-1: a store with the real sign-in, on versions of ours that are
 * made up. Its people press on the real Decisions page with their passkeys; the
 * staff worker's own passes prepare, record and make live.
 */
type Version = Pick<
  ReturnType<typeof bakeryVersions>['next'],
  'authored' | 'envelope' | 'acknowledgement'
>;
type Prepared = { readonly status: string; readonly preparationId?: string };

const serverOf = (databaseUrl: string) => ({
  databaseUrl,
  tenantSlug: 'staff-browser',
  migrationsDirectory: 'db/migrations',
  providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
  writeInvariants: INVENTORY_WRITE_INVARIANTS,
  capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
});
const customization = (version: Version) => ({
  acknowledgement: version.acknowledgement,
  firstPartyAuthored: version.authored as Record<string, unknown>,
});

/** Before a company has staff accounts: a change goes live. */
export const liveBefore = (
  databaseUrl: string,
  version: Version,
  ...changes: readonly unknown[]
) =>
  beforeStaff(databaseUrl, version, async (opened) => {
    for (const change of changes) await publish(opened, change);
  });

/** Before that too: a change goes live and is taken back. */
export const takenBack = (
  databaseUrl: string,
  version: Version,
  change: unknown,
) =>
  beforeStaff(databaseUrl, version, async (opened) => {
    await publish(opened, change);
    assert.equal((await opened.service.rollback()).status, 'rolledBack');
  });

async function beforeStaff(
  databaseUrl: string,
  version: Version,
  work: (
    opened: Awaited<ReturnType<typeof openCustomizationService>>,
  ) => Promise<unknown>,
) {
  const opened = await openCustomizationService({
    ...serverOf(databaseUrl),
    ...customization(version),
    compiledApplication: version.envelope,
  });
  try {
    await work(opened);
  } finally {
    await opened.close();
  }
}

export function answeringStore(f: BrowserStaffFixture) {
  const review = f.review!;
  const { pool, realm } = f;
  const releaseOf = (version: Version) => ({
    authored: version.authored as Record<string, unknown>,
    compiled: version.envelope as unknown,
    acknowledgement: version.acknowledgement,
  });
  const provider = serverOf(review.databaseUrl('postgres'));
  const pass = async (version?: Version, keep?: string) => {
    const staged: Prepared[] = [];
    const live = await review.activations({
      ...(version && { release: releaseOf(version) }),
      ...(keep && { keep }),
      staging: new Map(),
      staged,
    });
    return {
      live: live.map(({ status }) => status),
      staged,
    };
  };
  return {
    pass,
    /** The person whose browser this is, as the application knows them. */
    async person(page: Page) {
      const cookie = (await page.context().cookies(realm.erpOrigin)).find(
        ({ name }) => name === '__Host-erp-session',
      );
      assert.ok(cookie, 'nobody is signed in');
      return staffRequestEntry(review.runtime, () => ({
        tenantId: realm.tenantId,
        environmentId: realm.environmentId,
        digest: digest(cookie.value),
        foreground: false,
      })).enter({});
    },
    /** A saved change, sent for review and put up for a decision. */
    async sent(
      change: unknown,
      author: Awaited<
        ReturnType<ReturnType<typeof staffRequestEntry>['enter']>
      >,
      version?: Version,
    ) {
      const own = version
        ? await openStaffDraftingService(
            review.databaseUrl('north_star_runtime'),
            realm,
            releaseOf(version),
          )
        : undefined;
      try {
        const { drafting } = own ?? review;
        const live = await readVerifiedServing(review.runtime, author);
        assert.ok(live);
        const base = {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
        const drafted = await drafting.draftStaffPreview(change, author, base);
        assert.ok(
          drafted.status === 'drafted',
          JSON.stringify(drafted).slice(0, 1_500),
        );
        await drafting.requestStaffReview(drafted.patchId, author, base);
        await pass(version);
        const { rows } = await pool.query<{
          status: string;
          refusal: string | null;
          preparation: MintedUuid;
        }>(
          `SELECT status, refusal_code AS refusal, preparation_id AS preparation
             FROM platform.staff_customize_review_requests WHERE patch_id=$1
            ORDER BY requested_at DESC LIMIT 1`,
          [drafted.patchId],
        );
        assert.deepEqual(
          rows.map(({ status, refusal }) => [status, refusal]),
          [['PREPARED', null]],
          'the change was not put up for a review',
        );
        return { ...drafted, preparation: rows[0]!.preparation };
      } finally {
        await own?.close();
      }
    },
    /** A server of ours starts with this version. */
    async boot(version: Version) {
      const app = await createComposedApplicationRuntime({
        ...provider,
        authenticateRequest: async () => null,
        compiledApplication: version.envelope,
        customization: customization(version),
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
      });
      await app.close();
    },
    /** ROAD-SIGNED-2: a later version of ours is deployed: a server starts with
     * it, and the pages run it from now on. */
    async deploy(version: Version) {
      await this.boot(version);
      await review.serves(releaseOf(version));
    },
    /** The service that answers, on the publishing logins. */
    async answering(version: Version) {
      const opened = await openCustomizationService({
        ...provider,
        ...customization(version),
        compiledApplication: version.envelope,
      });
      review.onClose(() => opened.close(), 'the service that answers');
      return opened.service;
    },
    /** What the migration that opens the answers takes off, and nothing else. */
    open: () =>
      pool.query(`
        DROP TRIGGER upgrade_answers_closed ON platform.customization_upgrades;
        DROP TRIGGER upgrade_answers_closed ON platform.release_approvals`),
    async stored(preparation: string) {
      const { rows } = await pool.query<{ text: string }>(
        'SELECT reviewed_diff AS text FROM platform.release_activation_preparations WHERE preparation_id=$1',
        [preparation],
      );
      return rows[0]!.text;
    },
    async receipt(proof: string) {
      const { rows } = await pool.query<{
        refusal: string | null;
        why: string | null;
        approvals: number;
      }>(
        `SELECT d.refusal, d.refusal_reason AS why, (SELECT count(*)::int FROM platform.release_approvals a
            WHERE a.staff_proof_id=d.proof_id) AS approvals
           FROM platform.staff_decision_receipts d WHERE d.proof_id=$1`,
        [proof],
      );
      return rows[0] ?? null;
    },
  };
}

/** Well formed, and about nothing. */
export const anAnswer = () => ({
  sourceReleaseId: randomUUID(),
  baseReleaseRoot: '0'.repeat(64),
  answers: [
    {
      patchId: randomUUID(),
      member: 0,
      findings: [{ code: 'DUPLICATE_LABEL', subject: 'nothing' }],
      from: '0'.repeat(64),
      answer: { do: 'leaveOut', with: [] },
    },
  ],
  read: [],
});

/** One is left out and the other gets another name; everything asked is answered. */
export async function answerBoth(
  service: Awaited<ReturnType<ReturnType<typeof answeringStore>['answering']>>,
  by: Parameters<typeof service.answerUpgrade>[1],
  other: Record<string, unknown>,
) {
  await service.prepareUpgrade();
  const questions = await service.upgradeQuestions();
  assert.equal(questions?.asks.length, 2, JSON.stringify(questions));
  const [changed, left] = questions!.asks;
  return service.answerUpgrade(
    answersOf(questions!, [
      changedToFit(questions!, changed!, other),
      leftOut(questions!, left!),
    ]),
    by,
  );
}

/** Reads one decision on the page and says yes with the passkey. */
export async function readAndConfirm(
  page: Page,
  origin: string,
  preparation: string,
) {
  const rows = (await pending(page, origin)).filter(
    ({ kind }) => kind === 'customize',
  );
  const index = rows.findIndex(({ target }) => target === preparation);
  assert.ok(index >= 0, 'it is not found on Decisions');
  await page
    .getByRole('button', { name: /^customize ·/u })
    .nth(index)
    .click();
  await page.getByRole('button', { name: 'Review terms' }).click();
  const term = page
    .locator('#terms')
    .getByText('Proposed changes', { exact: true });
  await term.waitFor();
  const read = await term.evaluate(
    (node) => node.nextElementSibling?.textContent ?? node.textContent,
  );
  await page.locator('button[value=decision]').click();
  const confirmed = page.getByText(/Confirmed\. Decision reference /u);
  await confirmed.waitFor().catch(async (error: unknown) => {
    throw new Error(
      `no yes was given: ${(await page.getByRole('status').allTextContents()).join(' ')}`,
      { cause: error },
    );
  });
  const proof = (await confirmed.textContent())!
    .split('Decision reference ')[1]!
    .trim();
  return { read, proof: proof as MintedUuid };
}
