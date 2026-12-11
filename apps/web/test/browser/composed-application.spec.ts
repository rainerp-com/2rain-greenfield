import { liveAdmission } from '../../../../test/helpers/posting-admission.js';
import { reviewTask, returnToRecord } from './complete-task.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';
import { addTestStyle } from './test-style.js';
import type { Page } from '@playwright/test';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import { trustedContextForRequestRuntimeView } from '@north-star/runtime/request-runtime-view';
import pg from 'pg';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  startComposedApplication,
} from '../../../api/src/composition-root.js';
import {
  INVENTORY_POSTING_CAPABILITY_ID,
  INVENTORY_POSTING_CAPABILITY_VERSION,
  INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
  PostgresInventoryPostingService,
  type InventoryAdjustmentPostingCommandV1,
} from '../../../../packages/postgres-provider/src/inventory-posting-service.js';
import { TrustedActorEnvelopeIssuer } from '../../../../packages/postgres-provider/src/trust/trusted-actor-envelope.js';
import { SHARED_LIST_QUERY_VERSION } from '../../../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../../../packages/runtime/src/semantic-query-gateway.js';
import { withEphemeralPostgres } from '../../../../test/helpers/postgres.js';

const applicationNamespace = 'northstar.app';
// Bounded integration-test allowances, not latency assertions. Every journey
// below is dominated by real page loads: a traced run of the grouped-navigation
// journey measured 3.8-6.0s per navigation against 336ms for all 31 of its
// assertions combined, so a journey's cost is its navigation count and the
// per-navigation cost is the composed application's, not this packet's: the
// packet changes `surface-runtime.ts` by one line. Each bound is ~2x the
// duration measured for its slowest journey with the bounds
// lifted; all nine then passed on their assertions, so every prior failure was
// the bound rather than a defect: navigation 34.4s, on-hand 20.9s, scoped
// inventory 37.2s, posting route 49.4s, scoped form persistence 78s, focus
// ring 36.6s. The doubling absorbs hosted-runner and contention variance.
// Semantic assertions and the 5s expect timeout are unchanged.
const journeyTimeoutMilliseconds = Object.freeze({
  focusRing: 75_000,
  inventoryNavigation: 70_000,
  onHandLookup: 45_000,
  // This multi-form lifecycle now performs real current-policy reads/writes
  // and restarts the composed application, so it is the most variable journey
  // here. It measured 56.4s against its previous 60s bound in an uncontended
  // run -- passing, but with 6% of headroom on a suite that inflates 1.5-1.7x
  // under worker contention. Same allowance as the rest; not a latency
  // assertion, and all semantic assertions stay intact.
  partyLifecycle: 115_000,
  postingRoute: 100_000,
  repairedFormAnatomy: 160_000,
  scopedInventory: 75_000,
});
const sharedSetupTimeoutMilliseconds = 180_000;

type ComposedApplication = Awaited<ReturnType<typeof startComposedApplication>>;

interface ComposedApplicationFixture {
  readonly currentBaseUrl: () => string;
  readonly restart: (() => Promise<void>) | undefined;
}

interface ComposedWorkerFixtures {
  readonly composedApplication: ComposedApplicationFixture;
}

const composedTest = test.extend<object, ComposedWorkerFixtures>({
  composedApplication: [
    async ({ browserName }, use) => {
      const externalBaseUrl = process.env.COMPOSED_APPLICATION_BASE_URL;
      if (externalBaseUrl) {
        await use({
          currentBaseUrl: () => externalBaseUrl,
          restart: undefined,
        });
        return;
      }

      await withEphemeralPostgres(
        `composed-${browserName}-journeys`,
        async ({ connection, pool }) => {
          const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
          let application: ComposedApplication | undefined =
            await startComposedApplication({
              databaseUrl,
              port: 0,
              tenantSlug: 'composed-browser-tenant',
            });
          try {
            // A fresh database admits the complete immutable application lineage
            // once, including the additional on-hand surface revision.
            await assertSeedTrust(pool, application);
            await seedPostedInventory(pool, databaseUrl, application);
            await use({
              currentBaseUrl: () => {
                if (!application) {
                  throw new Error('the composed application is not running');
                }
                return application.baseUrl;
              },
              restart: async () => {
                const currentApplication = application;
                if (!currentApplication) {
                  throw new Error('the composed application is not running');
                }
                application = undefined;
                await currentApplication.close();
                application = await startComposedApplication({
                  databaseUrl,
                  port: 0,
                  tenantSlug: 'composed-browser-tenant',
                });
              },
            });
          } finally {
            await application?.close();
          }
        },
      );
    },
    { scope: 'worker', timeout: sharedSetupTimeoutMilliseconds },
  ],
});

composedTest.describe('composed application journeys', () => {
  composedTest(
    'navigates grouped Inventory and responsive lists',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.inventoryNavigation);
      await inventoryNavigationJourney(
        page,
        composedApplication.currentBaseUrl(),
      );
    },
  );

  composedTest(
    'opens grouped master, stock, and purchasing lists',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.inventoryNavigation);
      await inventoryRecordNavigationJourney(
        page,
        composedApplication.currentBaseUrl(),
      );
    },
  );

  composedTest(
    'refuses incomplete and duplicate on-hand scopes',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.onHandLookup);
      await onHandLookupRefusalJourney(
        page,
        composedApplication.currentBaseUrl(),
      );
    },
  );

  composedTest(
    'looks up on-hand stock in the selected legal entity',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.onHandLookup);
      await onHandLookupJourney(page, composedApplication.currentBaseUrl());
    },
  );

  composedTest(
    'scopes immutable Inventory movement lists',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.scopedInventory);
      await scopedInventoryListJourney(
        page,
        composedApplication.currentBaseUrl(),
      );
    },
  );

  composedTest(
    'scopes immutable Inventory records and refuses writes',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.scopedInventory);
      await scopedInventoryJourney(page, composedApplication.currentBaseUrl());
    },
  );

  composedTest(
    'renders repaired forms through their real controls',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.repairedFormAnatomy);
      await repairedFormAnatomyJourney(
        page,
        composedApplication.currentBaseUrl(),
      );
    },
  );

  composedTest(
    'saves scoped inventory documents and their owned lines',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.repairedFormAnatomy);
      await scopedFormPersistenceJourney(
        page,
        composedApplication.currentBaseUrl(),
      );
    },
  );

  composedTest(
    'persists the Party lifecycle across restart',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.partyLifecycle);
      await partyLifecycleJourney(page, composedApplication.currentBaseUrl());
      if (!composedApplication.restart) return;

      // Restart runs governed application startup (including current AUTH),
      // so give it the same bounded allowance as initial fixture startup.
      composedTest.setTimeout(
        journeyTimeoutMilliseconds.partyLifecycle +
          sharedSetupTimeoutMilliseconds,
      );
      await composedTest.step('restart governed application', async () => {
        await composedApplication.restart!();
      });
      await page.goto(
        surfaceUrl(composedApplication.currentBaseUrl(), 'party_list'),
      );
      await expect(
        page.getByRole('cell', {
          name: 'Browser-persisted Party',
          exact: true,
        }),
      ).toBeVisible();
    },
  );

  composedTest(
    'renders one staged adjustment and opens it in the stock document editor',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.postingRoute);
      await postingRouteDraftJourney(
        page,
        composedApplication.currentBaseUrl(),
      );
    },
  );

  composedTest(
    'posts one staged adjustment and keeps its business effect immutable',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.postingRoute);
      await postingRouteJourney(page, composedApplication.currentBaseUrl());
    },
  );
});

/**
 * ADR-0035 §2.2. The focus ring is gated by **derivation**, not by a list.
 *
 * §2.1 claimed `--b500` cleared 3:1 "everywhere the ring lands" and shipped two
 * states below the floor. The claim survived review because the gate measured
 * three hardcoded grounds, and "three grounds" silently became "every ground" —
 * a completeness claim taken from the test's own coverage rather than from the
 * consumers of the token.
 *
 * So this reads the shipped stylesheet out of the browser's CSSOM, finds every
 * `:focus-visible` rule there is, resolves each rule's own declared ring colour,
 * and measures it against the ground each *matched element* actually sits on.
 * Every `<details>` is forced open and both viewports are visited, because two
 * of the grounds exist only inside an open overlay. A seventh focus selector
 * added anywhere in the stylesheet is therefore measured without this file
 * changing — which is the property §2.1's gate did not have.
 *
 * It runs against the composed application because that is the only page where
 * all ten derived selectors have real elements.
 */
const FOCUS_RING_MINIMUM_CONTRAST = 3;
/** The tax code the focus-ring journey reads a plain record page on. */
const focusRingTaxCodeId = '74000000-0000-4000-8000-0000000000f1';

interface FocusRingMeasurement {
  readonly declaredRing: string;
  readonly focusable: boolean;
  readonly groundColor: string;
  readonly groundLabel: string;
  readonly renderedColor: string;
  readonly renderedStyle: string;
  readonly renderedWidth: string;
  readonly selector: string;
  readonly state: string;
}

interface FocusRingObservation {
  readonly measurements: readonly FocusRingMeasurement[];
  readonly selectorsDerived: readonly string[];
  /** Matched but with no layout box in that state — counted, never dropped. */
  readonly subjectsNotRendered: readonly string[];
  readonly selectorsWithoutSubject: readonly string[];
}

composedTest.describe('focus ring coverage', () => {
  for (const scheme of ['light', 'dark'] as const) {
    composedTest(
      `every focus-visible rule clears 3:1 on every ${scheme} ground it lands on`,
      async ({ composedApplication, page }) => {
        composedTest.setTimeout(journeyTimeoutMilliseconds.focusRing);
        const observed = await readFocusRingCoverage(
          page,
          composedApplication.currentBaseUrl(),
          scheme,
        );
        const result = observeFocusRingCoverage(observed);

        assert.ok(observed.selectorsDerived.length > 0);
        assert.ok(result.measurementsRead > 0);
        console.log(
          `focus ring coverage (${scheme}): ${String(observed.selectorsDerived.length)} :focus-visible selectors derived from the stylesheet, ${String(result.measurementsRead)} selector/ground measurements across ${String(result.grounds.length)} distinct grounds`,
        );
        console.log(`  selectors: ${observed.selectorsDerived.join(' | ')}`);
        console.log(`  grounds: ${result.grounds.join(' | ')}`);
        console.log(
          `  painted rings: ${String(result.paintedRingsRead)} of ${String(result.measurementsRead)}; subjects with no layout box: ${String(observed.subjectsNotRendered.length)}`,
        );
        console.log(`  worst: ${result.worst}`);
        assert.equal(result.paintedRingsRead, result.measurementsRead);

        // This pins a KNOWN ABSENCE, and it is not a coverage claim — the
        // distinction the confirm review named correctly. The unreached set is
        // held by EXACT equality, never by an allowlist that can grow.
        // `.list-page-link` renders only when a list has a next cursor, and no
        // composed-application list seeds past its compiled
        // `maximumResultCount`, so this packet cannot reach it; its ring is
        // `--focus-ring-surface`, which the reached selectors measure on the
        // actual grounds above. A second unreached selector, or this one
        // becoming reachable, changes the array and reds either way.
        //
        // `.form-fields select` left this set when ADR-0053's native empty-intent
        // select made the selector reachable without profile-v2 field metadata.
        // The control ring now names `input`, `select` and `textarea` outright
        // (order lines, task inputs and multiline fields had the browser
        // default), and the draft-editor state gives `textarea` its subject.
        assert.deepEqual(observed.selectorsWithoutSubject, [
          '.list-page-link:focus-visible',
        ]);
        assert.deepEqual(result.violations, []);
      },
    );
  }

  composedTest(
    'focus-ring red: a seventh selector on an unmeasured ground is derived and fails',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.focusRing);
      const baseUrl = composedApplication.currentBaseUrl();
      const before = await readFocusRingCoverage(page, baseUrl);
      // Neither this selector nor this ground exists in the shipped stylesheet.
      // A gate driven by a hand-written list stays green here however wrong the
      // colour is, which is exactly how §2.1 shipped.
      const after = await readFocusRingCoverage(
        page,
        baseUrl,
        'light',
        '.skip-link:focus-visible{outline:3px solid var(--paper);outline-offset:2px}',
      );
      const result = observeFocusRingCoverage(after);

      assert.equal(
        after.selectorsDerived.length,
        before.selectorsDerived.length + 1,
      );
      assert.ok(after.selectorsDerived.includes('.skip-link:focus-visible'));
      assert.ok(
        result.measurementsRead >
          observeFocusRingCoverage(before).measurementsRead,
      );
      // Isolated: the injected selector matches an element no shipped focus rule
      // matches, so nothing else moves. The ground set is unchanged and exactly
      // one violation appears.
      assert.deepEqual(
        result.grounds,
        observeFocusRingCoverage(before).grounds,
      );
      assert.deepEqual(result.violations, [
        'FOCUS_RING_CONTRAST:.skip-link:focus-visible',
      ]);
    },
  );

  composedTest(
    'focus-ring red: one token everywhere fails wherever it is not the right end of the ramp',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.focusRing);
      // A ring token that reads on the sheet but not on the sidebar's ground:
      // the Ledger sidebar is its own ground, so its ring is measured there.
      const observed = await readFocusRingCoverage(
        page,
        composedApplication.currentBaseUrl(),
        'light',
        ':root{--focus-ring-rail:var(--faint)!important}',
      );
      const result = observeFocusRingCoverage(observed);

      assert.ok(result.measurementsRead > 0);
      assert.deepEqual(result.violations, [
        'FOCUS_RING_CONTRAST:.navigation-group > summary:focus-visible',
        'FOCUS_RING_CONTRAST:.navigation-settings > summary:focus-visible',
        'FOCUS_RING_CONTRAST:.sidebar a:focus-visible',
      ]);
    },
  );

  composedTest(
    'focus-ring red: a ring suppressed to zero width is observed as unpainted',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.focusRing);
      // The declaration still says `3px solid var(--focus-ring-rail)` and still
      // resolves to a passing colour. Only the painted indicator is gone, so
      // nothing that reads declarations can see this.
      const observed = await readFocusRingCoverage(
        page,
        composedApplication.currentBaseUrl(),
        'light',
        '.sidebar a{outline-width:0!important}',
      );
      const result = observeFocusRingCoverage(observed);

      assert.ok(result.measurementsRead > 0);
      assert.deepEqual(result.violations, [
        'FOCUS_RING_NOT_PAINTED:.sidebar a:focus-visible',
      ]);
    },
  );

  composedTest(
    'focus-ring red: outline none is observed as no indicator, not as inherited text colour',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.focusRing);
      // `resolveColor` used to strip the keyword `none`, hand the probe an empty
      // colour and read back the probe's inherited text colour — a confident
      // measurement of a ring that does not exist.
      const observed = await readFocusRingCoverage(
        page,
        composedApplication.currentBaseUrl(),
        'light',
        '.sidebar a:focus-visible{outline:none!important}',
      );
      const result = observeFocusRingCoverage(observed);

      assert.ok(result.measurementsRead > 0);
      assert.deepEqual(result.violations, [
        'FOCUS_RING_DECLARED_NONE:.sidebar a:focus-visible',
        'FOCUS_RING_NOT_PAINTED:.sidebar a:focus-visible',
      ]);
    },
  );

  composedTest(
    'focus-ring red: a painted ring that is not the declared token is observed',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.focusRing);
      // FOCUS_RING_CASCADE had no committed red: `outline-width:0` exits through
      // NOT_PAINTED, `outline:none` through DECLARED_NONE, and every token and
      // selector control exits through CONTRAST. A branch never seen to fail is
      // not evidence.
      //
      // `--ink` is a real token on this sidebar, so this is the realistic shape
      // of the defect — another rule declaring a different legitimate token
      // wins — rather than an implausible colour. On both grounds `.sidebar a`
      // occupies (`--side` and the current item's `--sheet`) ink clears the
      // 3:1 floor by far, so contrast cannot fire and only the cascade check can.
      const observed = await readFocusRingCoverage(
        page,
        composedApplication.currentBaseUrl(),
        'light',
        '.sidebar a{outline-color:var(--ink)!important}',
      );
      const result = observeFocusRingCoverage(observed);
      assert.ok(result.measurementsRead > 0);

      // The injection landed in the direction intended: painted moved, declared
      // did not. Without this the control could red for an unrelated reason.
      const railSubjects = observed.measurements.filter(
        (measurement) => measurement.selector === '.sidebar a:focus-visible',
      );
      assert.ok(railSubjects.length > 0);
      assert.deepEqual(
        [...new Set(railSubjects.map((subject) => subject.renderedColor))],
        // --ink and --accent as approved in VISUAL V1.
        ['rgb(20, 23, 28)'],
      );
      assert.deepEqual(
        [...new Set(railSubjects.map((subject) => subject.declaredRing))],
        ['rgb(14, 107, 117)'],
      );

      // Isolation, in order: contrast green, the two neighbouring branches
      // absent, and then the cascade set exactly.
      assert.deepEqual(
        result.violations.filter((violation) =>
          violation.startsWith('FOCUS_RING_CONTRAST:'),
        ),
        [],
      );
      assert.deepEqual(
        result.violations.filter(
          (violation) =>
            violation.startsWith('FOCUS_RING_NOT_PAINTED:') ||
            violation.startsWith('FOCUS_RING_DECLARED_NONE:'),
        ),
        [],
      );
      assert.deepEqual(result.violations, [
        'FOCUS_RING_CASCADE:.sidebar a:focus-visible',
      ]);
    },
  );

  composedTest(
    'focus-ring red: a regression confined to the dark block is observed',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.focusRing);
      // The ring is the accent, which dark redefines. Putting the light
      // accent into the dark scheme is invisible to any light-only run.
      const observed = await readFocusRingCoverage(
        page,
        composedApplication.currentBaseUrl(),
        'dark',
        ':root{--focus-ring-surface:#0E6670!important}',
      );
      const result = observeFocusRingCoverage(observed);

      assert.ok(result.measurementsRead > 0);
      assert.ok(
        result.violations.length > 0,
        `dark-only regression was not observed; worst was ${result.worst}`,
      );
      assert.ok(
        result.violations.every((violation) =>
          violation.startsWith('FOCUS_RING_CONTRAST:'),
        ),
        result.violations.join(' | '),
      );
    },
  );

  composedTest(
    'focus-ring red: a ring that reads on the sheet fails on the sidebar ground it also lands on',
    async ({ composedApplication, page }) => {
      composedTest.setTimeout(journeyTimeoutMilliseconds.focusRing);
      // The Ledger sidebar is its own ground (--side), and its current item
      // sits on a sheet. A rail ring of --rule-2 is a hairline on both, so
      // both sidebar selectors red, and only they do.
      const observed = await readFocusRingCoverage(
        page,
        composedApplication.currentBaseUrl(),
        'light',
        ':root{--focus-ring-rail:var(--rule-2)!important}',
      );
      const result = observeFocusRingCoverage(observed);

      // The control is only meaningful if the sidebar ground was actually
      // reached, so that is asserted before the violation is.
      const linkGrounds = observed.measurements
        .filter(
          (measurement) => measurement.selector === '.sidebar a:focus-visible',
        )
        .map((measurement) => parseComputedColor(measurement.groundColor).hex);
      assert.ok(
        // --side as approved in VISUAL V1.
        linkGrounds.includes('#fbfbfc'),
        `the sidebar ground was never measured; grounds were ${result.grounds.join(' | ')}`,
      );
      assert.deepEqual(result.violations, [
        'FOCUS_RING_CONTRAST:.navigation-group > summary:focus-visible',
        'FOCUS_RING_CONTRAST:.navigation-settings > summary:focus-visible',
        'FOCUS_RING_CONTRAST:.sidebar a:focus-visible',
      ]);
    },
  );
});

/**
 * Drives the application into every state a ring can land in, then derives
 * coverage from the CSSOM and the DOM together.
 */
async function readFocusRingCoverage(
  page: Page,
  baseUrl: string,
  scheme: 'dark' | 'light' = 'light',
  injected: string | null = null,
): Promise<FocusRingObservation> {
  await page.emulateMedia({ colorScheme: scheme });
  const measurements: FocusRingMeasurement[] = [];
  const selectorsDerived = new Set<string>();
  const subjectsNotRendered: string[] = [];
  const withSubject = new Set<string>();

  const states: { go: () => Promise<void>; label: string }[] = [
    {
      go: async () => {
        await page.goto(surfaceUrl(baseUrl, 'party_list'));
      },
      label: 'list',
    },
    {
      go: async () => {
        await page.goto(surfaceUrl(baseUrl, 'party_form'));
      },
      label: 'form',
    },
    {
      // Navigated by href rather than clicked: in the compact viewport the
      // fixed bottom navigation intercepts the pointer, and this gate is about
      // the rendered state, not about how a human reaches it.
      go: async () => {
        await page.goto(surfaceUrl(baseUrl, 'party_list'));
        const href = await page
          .locator('.record-link')
          .first()
          .getAttribute('href');
        if (href) await page.goto(new URL(href, baseUrl).href);
      },
      label: 'record',
    },
    {
      // A declared List (SALES-PARITY): its view tabs and sort headers carry
      // their own rings.
      go: async () => {
        await page.goto(
          scopedSurfaceUrl(
            baseUrl,
            'sales_order_list',
            await loadSurfaceScopeParameterId('sales_order_list'),
            browserLegalEntityId,
          ),
        );
      },
      label: 'declared list',
    },
    {
      // A declared List with rows: its sort headers render only over rows.
      go: async () => {
        await page.goto(
          scopedSurfaceUrl(
            baseUrl,
            'posted_stock_balance_list',
            await loadSurfaceScopeParameterId('posted_stock_balance_list'),
            browserLegalEntityId,
          ),
        );
      },
      label: 'declared list with rows',
    },
    {
      // The Warehouse (WAREHOUSE-MODE): its tiles carry a ring of their own,
      // and its scan box and Open button the shared control ring, each on the
      // ground it sits on.
      go: async () => {
        await page.goto(
          scopedSurfaceUrl(
            baseUrl,
            'inventory_warehouse',
            await loadSurfaceScopeParameterId('inventory_warehouse'),
            browserLegalEntityId,
          ),
        );
      },
      label: 'launcher',
    },
    {
      // A plain record page with its field sections: a tax code's. A party's
      // page is its customer workspace and a location's its own (LOCATIONS),
      // and no other plain page with sections is seeded, so the state saves
      // one tax code through its generic form -- one fixed record and request
      // key, so every later visit replays the same create -- and reads it.
      go: async () => {
        const created = await page.request.post(
          surfaceUrl(baseUrl, 'tax_code_form'),
          {
            form: {
              idempotencyKey: '74000000-0000-4000-8000-0000000000f2',
              operationId: 'northstar.app:operation.tax_code_create',
              recordId: focusRingTaxCodeId,
              'value:northstar.app:field.tax_code_code': 'FOCUS-RING',
              'value:northstar.app:field.tax_code_name':
                'Focus ring measurement',
              'value:northstar.app:field.tax_code_rate_percent': '5',
            },
          },
        );
        expect(created.status()).toBe(200);
        await page.goto(
          `${surfaceUrl(baseUrl, 'tax_code_detail')}&record=${focusRingTaxCodeId}`,
        );
        await expect(
          page.locator('details.record-section-group summary'),
        ).toHaveCount(1);
      },
      label: 'plain record',
    },
    {
      // The draft editor: its multiline notes, order-line inputs and reference
      // comboboxes carry the shared control ring, so each is measured on the
      // ground it actually sits on.
      go: async () => {
        await page.goto(
          scopedSurfaceUrl(
            baseUrl,
            'sales_order_form',
            await loadSurfaceScopeParameterId('sales_order_form'),
            browserLegalEntityId,
          ),
        );
      },
      label: 'editor',
    },
  ];

  for (const state of states) {
    await page.setViewportSize({ height: 720, width: 1280 });
    await state.go();
    if (injected) await addTestStyle(page, injected);
    for (const viewport of [
      { height: 720, label: 'wide', width: 1280 },
      { height: 844, label: 'compact', width: 390 },
    ]) {
      await page.setViewportSize({
        height: viewport.height,
        width: viewport.width,
      });
      const pass = await page.evaluate((label: string) => {
        for (const details of document.querySelectorAll('details')) {
          details.open = true;
        }

        const focusRules: { outline: string; selector: string }[] = [];
        const walk = (rules: CSSRuleList) => {
          for (const rule of rules) {
            const styleRule = rule as CSSStyleRule;
            const isStyleRule = typeof styleRule.selectorText === 'string';
            // A modern CSSStyleRule carries `cssRules` for CSS nesting, so an
            // `'cssRules' in rule` test swallows every style rule before its
            // selector is read. Recurse into both, classify by selector.
            const nested = (rule as Partial<CSSGroupingRule>).cssRules;
            if (nested && nested.length > 0) walk(nested);
            if (!isStyleRule) continue;
            if (!styleRule.selectorText.includes(':focus-visible')) continue;
            const outline =
              styleRule.style.getPropertyValue('outline') ||
              styleRule.style.getPropertyValue('outline-color') ||
              /outline\s*:\s*([^;}]+)/.exec(styleRule.cssText)?.[1] ||
              '';
            const offset = Number.parseFloat(
              styleRule.style.getPropertyValue('outline-offset') || '0',
            );
            for (const selector of styleRule.selectorText.split(',')) {
              const trimmed = selector.trim();
              if (!trimmed.includes(':focus-visible')) continue;
              focusRules.push({
                outline: `${outline}|${String(Number.isFinite(offset) ? offset : 0)}`,
                selector: trimmed,
              });
            }
          }
        };
        for (const sheet of document.styleSheets) {
          walk(sheet.cssRules);
        }

        const opaque = (color: string): boolean => {
          const parts = color.match(/-?\d+(?:\.\d+)?/g);
          if (!parts || parts.length < 3) return false;
          return parts.length > 3 ? Number(parts[3]) >= 1 : true;
        };
        const groundFor = (
          element: Element,
          outlineOffset: number,
        ): { color: string; label: string } | null => {
          let node: Element | null =
            outlineOffset < 0 ? element : element.parentElement;
          while (node) {
            const background = getComputedStyle(node).backgroundColor;
            if (opaque(background)) {
              const classes =
                typeof node.className === 'string' && node.className.trim()
                  ? `.${node.className.trim().split(/\s+/).join('.')}`
                  : '';
              return {
                color: background,
                label: `${node.tagName.toLowerCase()}${classes}`,
              };
            }
            node = node.parentElement;
          }
          return null;
        };

        const probe = document.createElement('span');
        probe.style.position = 'absolute';
        probe.style.left = '-9999px';
        document.body.append(probe);
        // `outline: none` declares no ring at all. Stripping the keyword and
        // handing the probe an empty colour reads back the probe's INHERITED
        // text colour — a confident measurement of a ring that does not exist —
        // so the absent case returns '' and the observer reports it.
        const resolveColor = (declaration: string): string => {
          const colorText = declaration
            .replace(/\b\d+(?:\.\d+)?(?:px|em|rem)\b/g, '')
            .replace(
              /\b(?:solid|dashed|dotted|double|groove|ridge|inset|outset|none|hidden|auto)\b/g,
              '',
            )
            .trim();
          if (colorText === '') return '';
          probe.style.color = '';
          probe.style.color = colorText;
          return getComputedStyle(probe).color;
        };

        const skipped: string[] = [];
        const rows: {
          declaredRing: string;
          focusable: boolean;
          groundColor: string;
          groundLabel: string;
          renderedColor: string;
          renderedStyle: string;
          renderedWidth: string;
          selector: string;
          state: string;
        }[] = [];
        const derived: string[] = [];
        try {
          for (const { outline, selector } of focusRules) {
            derived.push(selector);
            const [declaration = '', offsetText = '0'] = outline.split('|');
            const outlineOffset = Number.parseFloat(offsetText);
            const base = selector.replaceAll(':focus-visible', '');
            let matched: Element[] = [];
            try {
              matched = [...document.querySelectorAll(base)];
            } catch {
              matched = [];
            }
            const declaredRing = resolveColor(declaration);
            for (const element of matched) {
              if (element === probe) continue;
              if (element.getClientRects().length === 0) {
                skipped.push(`${selector}@${label}`);
                continue;
              }
              const ground = groundFor(element, outlineOffset);
              // The declaration is an intention; this is the indicator. Focus
              // the subject and read what the browser painted, which is the only
              // way `outline-width:0!important` elsewhere in the cascade, or a
              // rule that simply lost, can be seen at all.
              let focusable = false;
              if (element instanceof HTMLElement) {
                element.focus();
                focusable = document.activeElement === element;
              }
              const painted = getComputedStyle(element);
              rows.push({
                declaredRing,
                focusable,
                groundColor: ground?.color ?? '',
                groundLabel: ground?.label ?? 'unresolved',
                renderedColor: focusable ? painted.outlineColor : '',
                renderedStyle: focusable ? painted.outlineStyle : '',
                renderedWidth: focusable ? painted.outlineWidth : '',
                selector,
                state: label,
              });
            }
          }
        } finally {
          probe.remove();
        }
        return { derived, rows, skipped };
      }, `${state.label}/${viewport.label}`);

      for (const selector of pass.derived) selectorsDerived.add(selector);
      for (const entry of pass.skipped) subjectsNotRendered.push(entry);
      for (const row of pass.rows) {
        withSubject.add(row.selector);
        measurements.push(row);
      }
    }
  }

  return {
    measurements,
    selectorsDerived: [...selectorsDerived].sort(),
    subjectsNotRendered: subjectsNotRendered.toSorted(),
    selectorsWithoutSubject: [...selectorsDerived]
      .filter((selector) => !withSubject.has(selector))
      .sort(),
  };
}

function observeFocusRingCoverage(observation: FocusRingObservation) {
  const violations = new Set<string>();
  const grounds = new Set<string>();
  let worstRatio = Number.POSITIVE_INFINITY;
  let worst = 'none measured';

  for (const measurement of observation.measurements) {
    // Rendered first. A contrast number computed from a declaration that never
    // reached the screen is the defect this gate was blocked for.
    if (!measurement.focusable) {
      violations.add(`FOCUS_RING_UNFOCUSABLE:${measurement.selector}`);
      continue;
    }
    if (measurement.declaredRing === '') {
      violations.add(`FOCUS_RING_DECLARED_NONE:${measurement.selector}`);
      continue;
    }
    if (
      measurement.renderedStyle === 'none' ||
      measurement.renderedStyle === 'hidden' ||
      Number.parseFloat(measurement.renderedWidth) === 0
    ) {
      violations.add(`FOCUS_RING_NOT_PAINTED:${measurement.selector}`);
      continue;
    }
    // The cascade proof: what the browser painted must be the ring this
    // subject's own rule declared. A rule that lost, or an override anywhere
    // else, separates these two and nothing before this line notices.
    if (measurement.renderedColor !== measurement.declaredRing) {
      violations.add(`FOCUS_RING_CASCADE:${measurement.selector}`);
      continue;
    }
    if (measurement.groundColor === '') {
      violations.add(`FOCUS_RING_GROUND_UNRESOLVED:${measurement.selector}`);
      continue;
    }
    const ring = parseComputedColor(measurement.renderedColor);
    const ground = parseComputedColor(measurement.groundColor);
    if (!ring.opaque || !ground.opaque) {
      violations.add(`FOCUS_RING_NON_OPAQUE:${measurement.selector}`);
      continue;
    }
    const ratio = contrastRatio(ring.hex, ground.hex);
    grounds.add(`${measurement.groundLabel} ${ground.hex}`);
    if (ratio < worstRatio) {
      worstRatio = ratio;
      worst = `${measurement.selector} on ${measurement.groundLabel} (${measurement.state}) = ${ratio.toFixed(2)}:1`;
    }
    if (ratio < FOCUS_RING_MINIMUM_CONTRAST) {
      violations.add(`FOCUS_RING_CONTRAST:${measurement.selector}`);
    }
  }

  return {
    grounds: [...grounds].sort(),
    measurementsRead: observation.measurements.length,
    paintedRingsRead: observation.measurements.filter(
      (measurement) =>
        measurement.focusable &&
        measurement.renderedStyle !== 'none' &&
        Number.parseFloat(measurement.renderedWidth) > 0,
    ).length,
    violations: [...violations].sort(),
    worst,
  };
}

/** A computed colour is only measurable when it is opaque. */
function parseComputedColor(value: string): {
  readonly hex: string;
  readonly opaque: boolean;
} {
  const channels = value.match(/-?\d+(?:\.\d+)?/g);
  if (!channels || channels.length < 3) return { hex: '', opaque: false };
  const alpha = channels.length > 3 ? Number(channels[3]) : 1;
  if (!Number.isFinite(alpha) || alpha < 1) return { hex: '', opaque: false };
  return {
    hex: `#${channels
      .slice(0, 3)
      .map((channel) =>
        Math.round(Number(channel)).toString(16).padStart(2, '0'),
      )
      .join('')}`,
    opaque: true,
  };
}

function contrastRatio(foreground: string, background: string): number {
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

function luminance(color: string): number {
  const linear = [1, 3, 5]
    .map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16) / 255)
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
  return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
}

async function inventoryNavigationJourney(
  page: Page,
  baseUrl: string,
): Promise<void> {
  await page.goto(surfaceUrl(baseUrl, 'party_list'));
  const navigation = page.getByRole('navigation', {
    name: 'Release navigation',
  });
  const primaryEntries = navigation.locator('.navigation-tree > li');
  // Business modules lead compiled navigation; supporting masters share More.
  // All leaves remain reachable within the five-entry compact budget.
  await expect(primaryEntries).toHaveCount(5);
  await expect(
    primaryEntries.locator(
      ':scope > a > span:nth-child(2), :scope > details > summary > span:nth-child(2) > .nav-group-label',
    ),
  ).toHaveText(['Sales', 'Purchasing', 'Stock', 'Contacts', 'More']);
  // Sales lists its counter sales (SALES-EXTRAS; INTEGRATION, decision
  // I-M8(a)) and invoices (ruling C) beside its orders, Purchasing its
  // expected receipts (PURCHASING-PARITY), approvals/settings (APPROVALS) and
  // bills (PAYABLES) beside its orders, Inventory Catalog's Buying worklist and
  // Stock by item (REPLENISHMENT) and Catalog its tax codes (ruling B) and
  // price lists (SALES-EXTRAS) beside its items.
  // LOOK-1 round 2: Today heads the work queues, so Stock does not repeat
  // it; Stock lists its day-to-day destinations and keeps the occasional ones
  // under its own Other; Companies are Contacts and Inventory value is Stock.
  await expect(navigation.locator('a > span:nth-child(2)')).toHaveText([
    'Counter sales',
    'Invoices',
    'Sales orders',
    'Expected receipts',
    'Purchase orders',
    'Bills',
    'Inventory value',
    'Warehouse',
    'Buying worklist',
    'Stock by item',
    'Stock by location',
    'Stock counts',
    'Companies',
    'Customers and suppliers',
    'Contact roles',
    'Items',
    'Price lists',
    'Tax codes',
    'Locations',
    // Books: its Budgets (BUDGET-1) and Journal drafts (DOCUMENT-POSTING),
    // now a two-destination group.
    'Budgets',
    'Journal drafts',
    // LOOK-1 round 3: the groups' occasional destinations, in one Settings.
    'Stock movements',
    'Period locks',
    'Inventory transactions',
  ]);
  // Inside the collapsed Sales and Purchasing groups: hidden text names
  // nothing, so each link is found by its text rather than its accessible name.
  const salesOwner = navigation.locator('a', { hasText: 'Sales orders' });
  const purchasingOwner = navigation.locator('a', {
    hasText: 'Purchase orders',
  });
  await expect(salesOwner).toHaveAttribute(
    'href',
    /surface=northstar\.app%3Asurface\.sales_order_list/u,
  );
  await expect(purchasingOwner).toHaveAttribute(
    'href',
    /surface=northstar\.app%3Asurface\.purchase_order_list/u,
  );
  await expect(
    navigation.getByRole('link', {
      name: /Reservation|Sales order line|Shipment|Goods receipt|Purchase order line/u,
    }),
  ).toHaveCount(0);
  // BUDGET-1: Budgets opens in the company, with its status tabs.
  const budgets = navigation.locator('a', { hasText: 'Budgets' });
  await expect(budgets).toHaveAttribute(
    'href',
    /surface=northstar\.app%3Asurface\.bookkeeping_budget_list/u,
  );
  const budgetScope = await loadSurfaceScopeParameterId(
    'bookkeeping_budget_list',
  );
  await page.goto(
    scopedSurfaceUrl(
      baseUrl,
      'bookkeeping_budget_list',
      budgetScope,
      browserLegalEntityId,
    ),
  );
  await expect(
    page.getByRole('heading', { level: 1, name: 'Budgets' }),
  ).toBeVisible();
  for (const view of ['All', 'Draft', 'Approved', 'Superseded'])
    await expect(
      page.getByRole('link', { name: `${view} 0`, exact: true }),
    ).toBeVisible();
  const reservationScope =
    await loadSurfaceScopeParameterId('reservation_list');
  await page.goto(
    scopedSurfaceUrl(
      baseUrl,
      'reservation_list',
      reservationScope,
      browserLegalEntityId,
    ),
  );
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reservation' }),
  ).toBeVisible();
  await expect(salesOwner).toHaveAttribute('aria-current', 'page');
  expect(new URL(page.url()).searchParams.get(reservationScope)).toBe(
    browserLegalEntityId,
  );
  await page.goto(surfaceUrl(baseUrl, 'party_list'));
  await expect(
    navigation.getByRole('link', { name: /detail|form/i }),
  ).toHaveCount(0);
  await expect(
    primaryEntries.getByRole('group').filter({ hasText: 'Contacts' }),
  ).toBeVisible();
  const moreNavigation = primaryEntries
    .getByRole('group')
    .filter({ hasText: 'More' });
  await moreNavigation.getByText('More', { exact: true }).click();
  await expect(
    moreNavigation.getByText('Catalog', { exact: true }),
  ).toBeVisible();
  await expect(
    navigation.getByRole('link', { name: 'Locations', exact: true }),
  ).toBeVisible();
  await moreNavigation.getByText('More', { exact: true }).click();
  const inventoryNavigation = primaryEntries.getByRole('group').filter({
    has: page.locator(':scope > summary').getByText('Stock', { exact: true }),
  });
  await expect(inventoryNavigation).toBeVisible();
  await inventoryNavigation.getByText('Stock', { exact: true }).click();
  await expect(inventoryNavigation.locator('a > span:nth-child(2)')).toHaveText(
    [
      'Inventory value',
      'Warehouse',
      'Buying worklist',
      'Stock by item',
      'Stock by location',
      'Stock counts',
    ],
  );
  await inventoryNavigation.getByText('Stock', { exact: true }).click();
  await expect(moreNavigation).toBeVisible();
  await expect(
    page.locator('[data-diagnostic-code="UNSUPPORTED_COMPONENT"]'),
  ).toHaveCount(0);
  await expect(page.locator('[data-platform-slot="list:title"]')).toBeVisible();
  await expect(
    page.locator('[data-platform-slot="list:dataGrid"]'),
  ).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'Alpine Office Supply', exact: true }),
  ).toBeVisible();
  const responsiveList = page.locator(
    '[data-list-rendering="responsive-single"]',
  );
  const firstResponsiveRow = responsiveList
    .locator('tr[data-compact-card="true"]')
    .first();
  await expect(responsiveList).toHaveCount(1);
  await expect(firstResponsiveRow).toHaveCSS('display', 'table-row');
  const priorities = await firstResponsiveRow
    .locator('[data-column-priority]')
    .evaluateAll((cells) =>
      cells.map((cell) => Number(cell.getAttribute('data-column-priority'))),
    );
  expect(priorities).toEqual(
    [...priorities].sort((left, right) => left - right),
  );

  const bulkBar = page.locator(
    '[data-platform-slot="list:bulkActions"] [data-bulk-selection-form]',
  );
  const firstSelector = firstResponsiveRow.getByRole('checkbox');
  // No instructions before a choice (LOOK-1): the bar appears with one.
  await expect(bulkBar).toBeHidden();
  await expect(bulkBar.getByText('Selection ready')).toBeHidden();
  await firstSelector.check();
  await expect(bulkBar.getByText('Selection ready')).toBeVisible();
  await bulkBar.getByRole('button', { name: 'Clear selection' }).click();
  await expect(firstSelector).not.toBeChecked();

  await page.setViewportSize({ height: 844, width: 390 });
  await expect(responsiveList).toHaveCount(1);
  await expect(firstResponsiveRow).toHaveCSS('display', 'flex');
  const titleLink = firstResponsiveRow.locator(
    'td[data-cell-role="title"] .record-link',
  );
  const selector = firstResponsiveRow.locator('.record-selector');
  const titleBox = (await titleLink.boundingBox())!;
  const selectBox = (await selector.boundingBox())!;
  for (const box of [titleBox, selectBox]) {
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  expect(selectBox.x + selectBox.width).toBeLessThanOrEqual(titleBox.x);
  expect(selectBox.y).toBeLessThan(titleBox.y + titleBox.height);
  expect(titleBox.y).toBeLessThan(selectBox.y + selectBox.height);
  // LOOK-1 (owner ruling): at phone width the sidebar is a drawer behind the
  // menu button; opened, it shows at most five top-level entries, each group
  // a disclosure.
  await expect(page.locator('.sidebar')).toHaveCSS('position', 'fixed');
  await expect(page.locator('.sidebar')).toBeHidden();
  await page.locator('.shell-menu > summary').click();
  await expect(page.locator('.sidebar')).toBeVisible();
  await expect(navigation.locator('.navigation-tree > li')).toHaveCount(5);
  await page.locator('.shell-menu > summary').click();
  await expect(page.locator('.sidebar')).toBeHidden();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ height: 720, width: 1280 });
  await inventoryNavigation.getByText('Stock', { exact: true }).click();
  // Every Inventory destination opens with the authorized company and readable
  // content: no legal-entity hurdle and no unreadable binding. Line tables are
  // shown inside their documents rather than as destinations of their own.
  for (const destination of [
    'Stock movements',
    'Period locks',
    'Inventory transactions',
    'Warehouse',
    // REPLENISHMENT: Catalog's items, read in the company like the rest.
    'Buying worklist',
    'Stock by item',
    'Stock counts',
  ]) {
    const link = navigation.getByRole('link', {
      name: destination,
      exact: true,
    });
    // An occasional destination waits under the menu's Settings (round 3).
    if (!(await link.isVisible()))
      await navigation.locator('details.navigation-settings > summary').click();
    await link.click();
    await expect(
      page.getByRole('heading', { level: 1, name: destination }),
    ).toBeVisible();
    await expect(
      page.locator(
        '[data-message="QUERY_LEGAL_ENTITY_SCOPE_REQUIRED"], [data-message="INVALID_SURFACE_BINDING"]',
      ),
    ).toHaveCount(0);
    await inventoryNavigation.getByText('Stock', { exact: true }).click();
  }
  // The List reads the stock documents query, so entry selects the company
  // under that query's operand (STOCK-COUNTS).
  await page.goto(surfaceUrl(baseUrl, 'inventory_transaction_list'));
  await expect(page).toHaveURL(/inventory_document_list_legal_entity_scope=/u);
}

async function inventoryRecordNavigationJourney(
  page: Page,
  baseUrl: string,
): Promise<void> {
  await page.goto(surfaceUrl(baseUrl, 'party_list'));
  const navigation = page.getByRole('navigation', {
    name: 'Release navigation',
  });
  const primaryEntries = navigation.locator('.navigation-tree > li');
  const inventoryNavigation = primaryEntries.getByRole('group').filter({
    has: page.locator(':scope > summary').getByText('Stock', { exact: true }),
  });
  const moreNavigation = primaryEntries
    .getByRole('group')
    .filter({ hasText: 'More' });
  await moreNavigation.getByText('More', { exact: true }).click();
  // Purchasing is a group of its orders and expected receipts; its orders
  // link sits inside it, found by text while the group is collapsed.
  const purchasingGroup = primaryEntries
    .getByRole('group')
    .filter({ hasText: 'Purchasing' });
  const purchasingNavigation = navigation.locator('a', {
    hasText: 'Purchase orders',
  });
  const postedStockScope = await loadSurfaceScopeParameterId(
    'posted_stock_balance_list',
  );
  const purchasingScope = await loadSurfaceScopeParameterId(
    'purchase_order_list',
  );

  // Catalog is a group of its items and tax codes (ruling B).
  await moreNavigation.getByText('Catalog', { exact: true }).click();
  await navigation.getByRole('link', { name: 'Items', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Items' }),
  ).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'Field notebook', exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('[data-diagnostic-code="UNSUPPORTED_COMPONENT"]'),
  ).toHaveCount(0);
  await moreNavigation.getByText('More', { exact: true }).click();
  await navigation
    .getByRole('link', { name: 'Locations', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Locations' }),
  ).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'Calgary warehouse', exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('[data-diagnostic-code="UNSUPPORTED_COMPONENT"]'),
  ).toHaveCount(0);
  await inventoryNavigation.getByText('Stock', { exact: true }).click();
  await inventoryNavigation
    .getByRole('link', { name: 'Stock by location', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Stock by location' }),
  ).toBeVisible();
  const company = page.getByRole('navigation', { name: 'Company' });
  await expect(company).toHaveAttribute(
    'data-scope-parameter-id',
    postedStockScope,
  );
  const defaultCompany = company.getByRole('link', {
    name: COMPOSED_APPLICATION_INVENTORY_SCOPE.entityName,
    exact: true,
  });
  const defaultCompanyHref = await defaultCompany.getAttribute('href');
  expect(defaultCompanyHref).not.toBeNull();
  expect(
    new URL(defaultCompanyHref ?? '', baseUrl).searchParams.get(
      postedStockScope,
    ),
  ).toBe(browserLegalEntityId);
  await defaultCompany.click();
  expect(new URL(page.url()).searchParams.get(postedStockScope)).toBe(
    browserLegalEntityId,
  );
  await expect(
    page.locator('[data-platform-slot="list:dataGrid"]'),
  ).toBeVisible();
  // A declared List names the item and location through their own lists
  // (SALES-PARITY) rather than showing their ids.
  await expect(
    page.getByRole('cell', { name: 'Field notebook', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'CAL-WH', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: /^5(?:\.0+)?$/u })).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'EA', exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('[data-diagnostic-code="UNSUPPORTED_COMPONENT"]'),
  ).toHaveCount(0);
  const purchasingHref = await purchasingNavigation.getAttribute('href');
  expect(purchasingHref).not.toBeNull();
  expect(
    new URL(purchasingHref ?? '', baseUrl).searchParams.get(purchasingScope),
  ).toBe(browserLegalEntityId);
  await purchasingGroup.getByText('Purchasing', { exact: true }).click();
  await purchasingNavigation.click();
  expect(new URL(page.url()).searchParams.get(purchasingScope)).toBe(
    browserLegalEntityId,
  );
  await expect(
    page.getByRole('navigation', { name: 'Company' }).getByRole('link', {
      name: COMPOSED_APPLICATION_INVENTORY_SCOPE.entityName,
      exact: true,
    }),
  ).toHaveAttribute('aria-current', 'true');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Purchase order' }),
  ).toBeVisible();
  await expect(
    page.locator('[data-platform-slot="list:dataGrid"]'),
  ).toBeVisible();
}

async function onHandLookupRefusalJourney(
  page: Page,
  baseUrl: string,
): Promise<void> {
  const onHandLookup = await loadOnHandLookupProjection();
  const onHandValues = new Map<string, string>([
    [onHandLookup.legalEntityParameterId, browserLegalEntityId],
    [onHandLookup.inputParameters[0]!.parameterId, demoItemId],
    [onHandLookup.inputParameters[1]!.parameterId, demoLocationId],
    [onHandLookup.inputParameters[2]!.parameterId, browserPostingInstant],
    [onHandLookup.inputParameters[3]!.parameterId, browserPostingInstant],
  ]);
  for (const missingParameterId of onHandLookup.parameterIds) {
    const missingUrl = new URL(surfaceUrl(baseUrl, 'inventory_on_hand_lookup'));
    for (const [parameterId, value] of onHandValues) {
      if (parameterId !== missingParameterId) {
        missingUrl.searchParams.set(parameterId, value);
      }
    }
    const response = await page.goto(missingUrl.href);
    expect(response?.status()).toBe(422);
    const diagnosticCode =
      missingParameterId === onHandLookup.legalEntityParameterId
        ? 'QUERY_LEGAL_ENTITY_SCOPE_REQUIRED'
        : 'QUERY_PARAMETER_REQUIRED';
    await expect(
      page.locator(`[data-diagnostic-code="${diagnosticCode}"]`),
    ).toBeVisible();
    await expect(
      page.locator('[data-platform-slot="task:scanInput"]'),
    ).toBeVisible();
    await expect(page.locator('[data-aggregate-value]')).toHaveCount(0);
  }

  const duplicateScopeUrl = new URL(
    surfaceUrl(baseUrl, 'inventory_on_hand_lookup'),
  );
  for (const [parameterId, value] of onHandValues) {
    duplicateScopeUrl.searchParams.set(parameterId, value);
  }
  duplicateScopeUrl.searchParams.append(
    onHandLookup.legalEntityParameterId,
    browserAlternateLegalEntityId,
  );
  const duplicateScopeResponse = await page.goto(duplicateScopeUrl.href);
  expect(duplicateScopeResponse?.status()).toBe(422);
  expect(
    new URL(page.url()).searchParams.getAll(
      onHandLookup.legalEntityParameterId,
    ),
  ).toEqual([browserLegalEntityId, browserAlternateLegalEntityId]);
  await expect(
    page.locator('[data-diagnostic-code="QUERY_LEGAL_ENTITY_SCOPE_REQUIRED"]'),
  ).toBeVisible();
  await expect(page.locator('[data-aggregate-value]')).toHaveCount(0);
}

async function onHandLookupJourney(page: Page, baseUrl: string): Promise<void> {
  const onHandLookup = await loadOnHandLookupProjection();
  const onHandValues = new Map<string, string>([
    [onHandLookup.legalEntityParameterId, browserLegalEntityId],
    [onHandLookup.inputParameters[0]!.parameterId, demoItemId],
    [onHandLookup.inputParameters[1]!.parameterId, demoLocationId],
    [onHandLookup.inputParameters[2]!.parameterId, browserPostingInstant],
    [onHandLookup.inputParameters[3]!.parameterId, browserPostingInstant],
  ]);

  const blankFirstDuplicateScopeUrl = new URL(
    surfaceUrl(baseUrl, 'inventory_on_hand_lookup'),
  );
  for (const [parameterId, value] of onHandValues) {
    if (parameterId !== onHandLookup.legalEntityParameterId) {
      blankFirstDuplicateScopeUrl.searchParams.set(parameterId, value);
    }
  }
  blankFirstDuplicateScopeUrl.searchParams.set(
    onHandLookup.legalEntityParameterId,
    '',
  );
  blankFirstDuplicateScopeUrl.searchParams.append(
    onHandLookup.legalEntityParameterId,
    browserLegalEntityId,
  );
  const blankFirstDuplicateScopeResponse = await page.goto(
    blankFirstDuplicateScopeUrl.href,
  );
  // A malformed scope now fails at current authorization before query
  // execution. The rendered denial is still a non-data page and retains the
  // caller's URL so the exact spoof attempt remains observable.
  expect(blankFirstDuplicateScopeResponse?.status()).toBe(200);
  expect(
    new URL(page.url()).searchParams.getAll(
      onHandLookup.legalEntityParameterId,
    ),
  ).toEqual(['', browserLegalEntityId]);
  await expect(
    page.locator('[data-diagnostic-code="QUERY_PERMISSION_DENIED"]'),
  ).toBeVisible();
  await expect(
    page
      .getByRole('navigation', { name: 'Company' })
      .locator('[aria-current="true"]'),
  ).toHaveCount(0);
  await expect(
    page
      .locator('[data-platform-slot="task:scanInput"] form')
      .locator(`input[name="${onHandLookup.legalEntityParameterId}"]`),
  ).toHaveCount(0);
  await expect(page.locator('[data-aggregate-value]')).toHaveCount(0);

  await page.goto(surfaceUrl(baseUrl, 'inventory_on_hand_lookup'));
  await expect(
    page.getByRole('heading', { level: 1, name: onHandLookup.label }),
  ).toBeVisible();
  const taskPageHeading = page.locator(
    '#surface-content > header.surface-heading',
  );
  await expect(taskPageHeading.locator(':scope > *')).toHaveText([
    onHandLookup.label,
    onHandLookup.statusRoles.join(''),
  ]);
  await expect(taskPageHeading).toHaveText(
    [onHandLookup.label, onHandLookup.statusRoles.join('')].join(' '),
  );
  await expect(taskPageHeading.locator('[data-status-role]')).toHaveText(
    onHandLookup.statusRoles,
  );
  await expect(taskPageHeading).not.toContainText(
    `${onHandLookup.archetype} surface`,
  );
  await expect(page.locator('#surface-content')).not.toContainText(
    onHandLookup.surfaceId,
  );
  await page
    .getByRole('navigation', { name: 'Company' })
    .getByRole('link', {
      name: COMPOSED_APPLICATION_INVENTORY_SCOPE.entityCode,
    })
    .click();
  expect(
    new URL(page.url()).searchParams.get(onHandLookup.legalEntityParameterId),
  ).toBe(browserLegalEntityId);
  const onHandForm = page.locator('[data-platform-slot="task:scanInput"] form');
  await expect(
    page.locator('[data-platform-slot="task:decision"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-platform-slot="task:primaryAction"]'),
  ).toBeVisible();
  expect(
    await onHandForm
      .locator('input[name]')
      .evaluateAll((inputs) =>
        inputs
          .map((input) => input.getAttribute('name'))
          .filter(
            (name): name is string => name !== null && name !== 'surface',
          ),
      ),
  ).toEqual(onHandLookup.parameterIds);
  await expect(
    page.getByRole('navigation', { name: 'Company' }),
  ).toHaveAttribute(
    'data-scope-parameter-id',
    onHandLookup.legalEntityParameterId,
  );
  for (const parameter of onHandLookup.inputParameters) {
    await onHandForm
      .locator(`input[name="${parameter.parameterId}"]`)
      .fill(onHandValues.get(parameter.parameterId) ?? '');
  }
  await page.getByRole('button', { name: 'Look up' }).click();
  const balance = page.getByRole('status', { name: 'Lookup result' });
  await expect(balance).toHaveText('5');
  await expect(balance).toHaveAttribute('data-aggregate-value', '5');

  await page
    .getByRole('navigation', { name: 'Company' })
    .getByRole('link', { name: browserAlternateInventoryScope.entityCode })
    .click();
  await expect(balance).toHaveText('0');
  expect(
    new URL(page.url()).searchParams.get(onHandLookup.legalEntityParameterId),
  ).toBe(browserAlternateLegalEntityId);
  for (const parameter of onHandLookup.inputParameters) {
    expect(new URL(page.url()).searchParams.get(parameter.parameterId)).toBe(
      onHandValues.get(parameter.parameterId),
    );
  }
  await page
    .getByRole('navigation', { name: 'Company' })
    .getByRole('link', {
      name: COMPOSED_APPLICATION_INVENTORY_SCOPE.entityCode,
    })
    .click();
  await expect(balance).toHaveText('5');
}

async function scopedInventoryListJourney(
  page: Page,
  baseUrl: string,
): Promise<void> {
  const inventoryScopeParameters = {
    movementDetail: await loadSurfaceScopeParameterId(
      'inventory_movement_detail',
    ),
    movementList: await loadSurfaceScopeParameterId('inventory_movement_list'),
    transactionDetail: await loadSurfaceScopeParameterId(
      'inventory_transaction_detail',
    ),
    transactionForm: await loadSurfaceScopeParameterId(
      'inventory_transaction_form',
    ),
    transactionList: await loadSurfaceScopeParameterId(
      'inventory_transaction_list',
    ),
  } as const;
  // Every company-scoped List declares workspace entry, so a movement list is
  // never read unscoped: a company outside the principal's active authorized
  // ones is refused by name with no rows, and entry opens the principal's
  // current company pinned in the URL.
  const foreignMovementResponse = await page.goto(
    scopedSurfaceUrl(
      baseUrl,
      'inventory_movement_list',
      inventoryScopeParameters.movementList,
      randomUUID(),
    ),
  );
  expect(foreignMovementResponse?.status()).toBe(422);
  await expect(
    page.locator('[data-diagnostic-code="WORKSPACE_COMPANY_UNAVAILABLE"]'),
  ).toHaveCount(1);
  await expect(
    page.locator('tr', { hasText: 'browser-posted-adjustment' }),
  ).toHaveCount(0);
  await page.goto(
    scopedSurfaceUrl(
      baseUrl,
      'inventory_movement_list',
      inventoryScopeParameters.movementList,
      browserLegalEntityId,
    ),
  );
  const unscopedMovementUrl = surfaceUrl(baseUrl, 'inventory_movement_list');
  const unscopedMovementResponse = await page.goto(unscopedMovementUrl);
  expect(unscopedMovementResponse?.status()).toBe(200);
  expect(
    new URL(page.url()).searchParams.get(inventoryScopeParameters.movementList),
  ).toBe(browserLegalEntityId);
  const legalEntityPicker = page.getByRole('navigation', {
    name: 'Company',
  });
  await expect(legalEntityPicker).toBeVisible();
  await expect(legalEntityPicker).toHaveAttribute(
    'data-scope-parameter-id',
    inventoryScopeParameters.movementList,
  );
  await expect(
    legalEntityPicker.locator('[aria-current="true"]'),
  ).toHaveAttribute('data-legal-entity-id', browserLegalEntityId);
  const defaultLegalEntity = legalEntityPicker.getByRole('link', {
    name: COMPOSED_APPLICATION_INVENTORY_SCOPE.entityCode,
  });
  const defaultLegalEntityHref = await defaultLegalEntity.getAttribute('href');
  expect(defaultLegalEntityHref).not.toBeNull();
  expect(
    new URL(defaultLegalEntityHref ?? '', baseUrl).searchParams.get(
      inventoryScopeParameters.movementList,
    ),
  ).toBe(browserLegalEntityId);
  await page.setViewportSize({ height: 844, width: 390 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ height: 720, width: 1280 });
  await defaultLegalEntity.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Stock movements' }),
  ).toBeVisible();
  let movementRow = page.locator('tr', {
    hasText: 'browser-posted-adjustment',
  });
  await expect(movementRow).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Company' })
    .getByRole('link', { name: browserAlternateInventoryScope.entityCode })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Stock movements' }),
  ).toBeVisible();
  await expect(movementRow).toHaveCount(0);
  expect(
    new URL(page.url()).searchParams.get(inventoryScopeParameters.movementList),
  ).toBe(browserAlternateLegalEntityId);
  await page
    .getByRole('navigation', { name: 'Company' })
    .getByRole('link', {
      name: COMPOSED_APPLICATION_INVENTORY_SCOPE.entityCode,
    })
    .click();
  movementRow = page.locator('tr', { hasText: 'browser-posted-adjustment' });
  await expect(movementRow).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'New', exact: true }),
  ).toHaveCount(0);
}

async function scopedInventoryJourney(
  page: Page,
  baseUrl: string,
): Promise<void> {
  const inventoryScopeParameters = {
    movementDetail: await loadSurfaceScopeParameterId(
      'inventory_movement_detail',
    ),
    movementList: await loadSurfaceScopeParameterId('inventory_movement_list'),
    transactionDetail: await loadSurfaceScopeParameterId(
      'inventory_transaction_detail',
    ),
    transactionForm: await loadSurfaceScopeParameterId(
      'inventory_transaction_form',
    ),
    transactionList: await loadSurfaceScopeParameterId(
      'inventory_transaction_list',
    ),
  } as const;
  await page.goto(
    scopedSurfaceUrl(
      baseUrl,
      'inventory_movement_list',
      inventoryScopeParameters.movementList,
      browserLegalEntityId,
    ),
  );
  const movementRow = page.locator('tr', {
    hasText: 'browser-posted-adjustment',
  });
  await expect(movementRow).toBeVisible();
  await movementRow.getByRole('link').click();
  expect(
    new URL(page.url()).searchParams.get(
      inventoryScopeParameters.movementDetail,
    ),
  ).toBe(browserLegalEntityId);
  await expect(
    page.getByRole('heading', { level: 1, name: 'browser-posted-adjustment' }),
  ).toBeVisible();
  await expect(page.locator('form.capability-command')).toHaveCount(0);

  const scopedInventoryNavigation = page
    .getByRole('navigation', { name: 'Release navigation' })
    .locator('.navigation-tree > li')
    .getByRole('group')
    .filter({
      has: page.locator(':scope > summary').getByText('Stock', { exact: true }),
    });
  await scopedInventoryNavigation.getByText('Stock', { exact: true }).click();
  const transactionsLink = page
    .getByRole('navigation', { name: 'Release navigation' })
    .getByRole('link', { name: 'Inventory transactions', exact: true });
  // An occasional destination waits under the menu's Settings (round 3).
  if (!(await transactionsLink.isVisible()))
    await page.locator('details.navigation-settings > summary').click();
  await transactionsLink.click();
  expect(
    new URL(page.url()).searchParams.get(
      inventoryScopeParameters.transactionList,
    ),
  ).toBe(browserLegalEntityId);
  const transactionRow = page.locator('tr', { hasText: 'ADJ-BROWSER-001' });
  await expect(transactionRow).toBeVisible();
  // ALSO INVERTED BY ADR-0054, and this one was not obvious from the diff.
  //
  // This asserted the Inventory transaction list offers no `New` link. That was
  // never a statement that transactions are read-only -- the module authors a
  // form for them, so they are declared writable. `renderListTitle` renders
  // `New` only through `relatedSurface(context, 'form')`, which returns the form
  // ONLY if it supports create or update; the broken anatomy made that false, so
  // the affordance vanished and the suite recorded its absence as intended.
  //
  // The declared intent is now honoured: the link exists and points at the form.
  const newTransaction = page.getByRole('link', { name: 'New', exact: true });
  await expect(newTransaction).toHaveCount(1);
  await expect(newTransaction).toHaveAttribute(
    'href',
    new RegExp(encodeURIComponent('surface.inventory_transaction_form')),
  );
  await transactionRow.getByRole('link').click();
  expect(new URL(page.url()).searchParams.get('record')).toBe(
    browserTransactionId,
  );
  // The record's identity is on its page, in its quiet technical details
  // (LOOK-1 round 2).
  await expect(
    page.locator(`.record-technical[data-record-id="${browserTransactionId}"]`),
  ).toBeAttached();
  await expect(page.locator('form.capability-command')).toHaveCount(0);
  // THE THIRD INVERSION, and it is the one ADR-0054 predicted rather than found.
  //
  // Archive and Restore were absent here for the same single reason as the `New`
  // link: `surfaceSupportsRuntimeIntent`'s `record` branch grants a lifecycle
  // intent only when a RELATED FORM supports create or update, so a visibly
  // inert entity cannot be mutated by posting around its release-defined UI.
  // Repairing the form is therefore what re-admits lifecycle control on the
  // paired detail surface -- one line in the module, three affordances restored.
  //
  // The grammar's placement is asserted with them: destructive actions live
  // behind the overflow and are never a lone exposed control.
  const lifecycleOverflow = page.locator(
    '[data-platform-slot="record:commandBar"] details.composition-record-actions',
  );
  const transactionArchive = page.getByRole('button', { name: 'Archive' });
  await expect(lifecycleOverflow).toBeVisible();
  await expect(transactionArchive).toBeHidden();
  await lifecycleOverflow.locator('summary').click();
  await expect(transactionArchive).toBeVisible();
  const inventoryTransactionDetailUrl = `${scopedSurfaceUrl(
    baseUrl,
    'inventory_transaction_detail',
    inventoryScopeParameters.transactionDetail,
    browserLegalEntityId,
  )}&record=${encodeURIComponent(browserTransactionId)}`;
  for (const [intent, idempotencyKey] of [
    ['archive', '74000000-0000-4000-8000-000000000007'],
    ['restore', '74000000-0000-4000-8000-000000000008'],
  ] as const) {
    const refusedLifecycleWrite = await page.request.post(
      inventoryTransactionDetailUrl,
      {
        form: {
          expectedRevision: '2',
          idempotencyKey,
          intent,
          recordId: browserTransactionId,
        },
      },
    );
    expect(refusedLifecycleWrite.status()).toBe(422);
    expect(await refusedLifecycleWrite.text()).toContain(
      'OPERATION_UNSUPPORTED',
    );
  }
  await page.goto(inventoryTransactionDetailUrl);
  // The record's identity is on its page, in its quiet technical details
  // (LOOK-1 round 2).
  await expect(
    page.locator(`.record-technical[data-record-id="${browserTransactionId}"]`),
  ).toBeAttached();
  const inventoryTransactionFormUrl = scopedSurfaceUrl(
    baseUrl,
    'inventory_transaction_form',
    inventoryScopeParameters.transactionForm,
    browserLegalEntityId,
  );
  // ADR-0054 INVERTS THIS BLOCK, and the inversion is the point.
  //
  // Until 2026-08-17 this asserted the scoped Inventory create form was inert:
  // an UNSUPPORTED_COMPONENT alert, zero textboxes, zero buttons, and a forged
  // write refused 422 OPERATION_UNSUPPORTED. Every one of those was TRUE and
  // every one of them was a contract on a defect -- the form declared a
  // `record:activity` slot the registry renders nowhere, so the whole surface
  // refused before a field could exist.
  //
  // Each assertion's MEANING is preserved by being turned over, not deleted:
  // the surface that could not render now renders, the slot that produced the
  // diagnostic is gone, the absent controls are present, and the write that was
  // refused at COMPOSITION is now admitted that far and judged on its content.
  await page.goto(inventoryTransactionFormUrl);
  await expect(
    page.locator('[data-diagnostic-code="UNSUPPORTED_COMPONENT"]'),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { level: 1, name: 'New Inventory transaction' }),
  ).toBeVisible();
  await expect(page.getByRole('textbox').first()).toBeVisible();
  await expect(
    page
      .locator('[data-platform-slot="record:commandBar"]')
      .getByRole('button', {
        name: 'Save',
      }),
  ).toBeVisible();
  // The forged write is kept verbatim and still refuses 422
  // OPERATION_UNSUPPORTED.
  //
  // MEASURED 2026-08-17, and recorded because it corrects what this line was
  // believed to prove: this assertion never discriminated the anatomy defect.
  // The payload carries `intent` and no `operationId`, and ADR-0051 made the
  // write path OPERATION-addressed, so it is refused for being unaddressed no
  // matter what the surface declares. It was green before the repair and is
  // green after it, for a reason that has nothing to do with slots.
  //
  // It is kept because refusing an unaddressed write is worth asserting on its
  // own terms. It is NOT evidence about anatomy, and the discriminating write
  // below is what carries that claim.
  const forgedWrite = await page.request.post(inventoryTransactionFormUrl, {
    form: {
      idempotencyKey: '74000000-0000-4000-8000-000000000005',
      intent: 'create',
      recordId: '74000000-0000-4000-8000-000000000006',
    },
  });
  expect(forgedWrite.status()).toBe(422);
  expect(await forgedWrite.text()).toContain('OPERATION_UNSUPPORTED');
}

/**
 * ADR-0054's control: the five repaired Inventory form surfaces render.
 *
 * This is the observation the packet exists to produce, and it is deliberately
 * NOT "no longer UNSUPPORTED_COMPONENT". A surface can lose that diagnostic and
 * still be useless, so each surface must show the five grammar slots, at least
 * one real input control, and a save control that targets the form.
 *
 * `party_form` is the untouched twin: it was already conformant before this
 * packet and is asserted through the identical helper, so a regression in the
 * helper itself cannot read as an Inventory repair.
 *
 * The transaction form left this set with INVENTORY-PARITY: it is the stock
 * document editor now, whose form, controls and Save draft are proved by
 * `inventory-documents.spec.ts` and by the journeys below. The count form
 * left it with STOCK-COUNTS for the same reason: it is the stock count editor
 * (`inventory-stock-counts.spec.ts`).
 */
const repairedInventoryForms = [
  'inventory_transaction_line_form',
  'stock_count_line_form',
] as const;

async function expectRenderedRecordForm(
  page: Page,
  heading: string,
): Promise<void> {
  await expect(
    page.locator('[data-diagnostic-code="UNSUPPORTED_COMPONENT"]'),
  ).toHaveCount(0);
  for (const slot of [
    'record:breadcrumb',
    'record:titleStatus',
    'record:commandBar',
    'record:keyFacts',
    'record:sections',
  ]) {
    await expect(page.locator(`[data-platform-slot="${slot}"]`)).toHaveCount(1);
  }
  await expect(
    page.getByRole('heading', { level: 1, name: heading }),
  ).toBeVisible();
  // UX-FORM-QUIET: a new record has no facts yet; the slot is ready and empty.
  await expect(
    page.locator('[data-platform-slot="record:keyFacts"]'),
  ).toHaveAttribute('data-slot-state', 'ready');
  await expect(
    page.locator('[data-platform-slot="record:keyFacts"]'),
  ).toHaveText('');
  // A real create form, not an empty panel: the posting form exists, carries
  // field controls, and has a save control bound to it by id.
  const form = page.locator('form#surface-record-form');
  await expect(form).toHaveCount(1);
  expect(await form.locator('.form-field').count()).toBeGreaterThan(0);
  expect(await form.locator('input, select').count()).toBeGreaterThan(0);
  await expect(
    page
      .locator('[data-platform-slot="record:commandBar"]')
      .getByRole('button', { name: 'Save' }),
  ).toHaveAttribute('form', 'surface-record-form');
  // FORMS-UX-1: Cancel is the way out, beside Save.
  await expect(
    page
      .locator('[data-platform-slot="record:commandBar"]')
      .getByRole('link', { name: 'Cancel', exact: true }),
  ).toBeVisible();
}

async function repairedFormAnatomyJourney(
  page: Page,
  baseUrl: string,
): Promise<void> {
  for (const localSurface of repairedInventoryForms) {
    const url = scopedSurfaceUrl(
      baseUrl,
      localSurface,
      await loadSurfaceScopeParameterId(localSurface),
      browserLegalEntityId,
    );
    await page.goto(url);
    await expectRenderedRecordForm(
      page,
      `New ${inventoryFormHeadings[localSurface]}`,
    );
  }

  // `legal_entity_form` is unscoped and was in the broken set too -- the
  // platform's own legal-entity form could not render, which is its own quiet
  // problem and is closed by the same one-line change.
  await page.goto(surfaceUrl(baseUrl, 'legal_entity_form'));
  await expectRenderedRecordForm(page, 'New Legal entity');
  await page.getByLabel('Code', { exact: true }).fill('LE-ANAT-1');
  await page.getByLabel('Name', { exact: true }).fill('Anatomy Legal Entity');
  await page
    .getByRole('combobox', { exact: true, name: 'Status' })
    .selectOption({ label: 'active' });
  await page
    .getByRole('combobox', { exact: true, name: 'Is default' })
    .selectOption({ label: 'No' });
  await page
    .locator('[data-platform-slot="record:commandBar"]')
    .getByRole('button', { name: 'Save' })
    .click();
  // THE PACKET'S CLAIM, END TO END. A surface that could not render at all now
  // takes an operator's input and persists a record through the real provider.
  // `legal_entity_form` is the specimen because it is the one repaired surface
  // with NO required relation and NO legal-entity system input, so the anatomy
  // is the only thing that ever stood between the operator and the record.
  await expect(page.getByRole('status')).toContainText('Create complete');
  await expect(page.locator('[data-diagnostic-code]')).toHaveCount(0);

  // The untouched twin, through the same helper.
  await page.goto(surfaceUrl(baseUrl, 'party_form'));
  await expectRenderedRecordForm(page, 'New Party');
}

async function scopedFormPersistenceJourney(
  page: Page,
  baseUrl: string,
): Promise<void> {
  const scopeParameterId = await loadSurfaceScopeParameterId(
    'inventory_transaction_form',
  );
  const listScopeParameterId = await loadSurfaceScopeParameterId(
    'inventory_transaction_list',
  );
  // A stock document is entered in the editor under its company and numbered
  // by the server on first save (INVENTORY-PARITY), so each company's number
  // is read back rather than typed.
  const numberA = await createScopedStockDocument(
    page,
    baseUrl,
    scopeParameterId,
    browserLegalEntityId,
  );
  const numberB = await createScopedStockDocument(
    page,
    baseUrl,
    scopeParameterId,
    browserAlternateLegalEntityId,
  );
  expect(numberB).not.toBe(numberA);

  // The read side independently observes the persisted attribution. A
  // hardcoded first UUID can make one create green; it cannot put the second
  // record into the second entity's sealed read scope while keeping the two
  // lists disjoint.
  await expectScopedInventoryTransactions(
    page,
    baseUrl,
    listScopeParameterId,
    browserLegalEntityId,
    numberA,
    numberB,
  );
  await expectScopedInventoryTransactions(
    page,
    baseUrl,
    listScopeParameterId,
    browserAlternateLegalEntityId,
    numberB,
    numberA,
  );

  // A count line names its count through one scoped picker, and no form
  // offers the posting kernel's companion relations (STOCK-COUNTS).
  const countId = await createScopedStockCountLine(page, baseUrl);

  // A scoped generic create refuses anything but exactly one well-formed
  // company. The stock count line form is the specimen now that the stock
  // count form is the count editor, as the transaction form is the stock
  // document editor. Like every Inventory form it carries a workspace entry
  // (its owner is the counts List), so two companies, or one the entry does
  // not offer, are refused there before any operand is read or authorized;
  // with none, entry does not default a form, and the create itself refuses.
  const lineScopeParameterId = await loadSurfaceScopeParameterId(
    'stock_count_line_form',
  );
  const multipleScopeUrl = new URL(
    scopedSurfaceUrl(
      baseUrl,
      'stock_count_line_form',
      lineScopeParameterId,
      browserLegalEntityId,
    ),
  );
  multipleScopeUrl.searchParams.append(
    lineScopeParameterId,
    browserAlternateLegalEntityId,
  );
  await expectScopedStockCountLineCreateRefusal(
    page,
    baseUrl,
    lineScopeParameterId,
    multipleScopeUrl.href,
    countId,
    'WORKSPACE_COMPANY_UNAVAILABLE',
  );
  await expectScopedStockCountLineCreateRefusal(
    page,
    baseUrl,
    lineScopeParameterId,
    surfaceUrl(baseUrl, 'stock_count_line_form'),
    countId,
    'OPERATION_INPUT_INVALID',
  );
  await expectScopedStockCountLineCreateRefusal(
    page,
    baseUrl,
    lineScopeParameterId,
    scopedSurfaceUrl(
      baseUrl,
      'stock_count_line_form',
      lineScopeParameterId,
      'not-a-uuid',
    ),
    countId,
    // A malformed company is not one the entry offers: refused before it can
    // reach authorization or provider input parsing, so it can never inherit
    // the demo role's ALLOW.
    'WORKSPACE_COMPANY_UNAVAILABLE',
  );
}

/**
 * A stock count in one company, saved as a draft in the count editor, and a
 * line created through the generic line form under the same company: its
 * count chosen through the scoped Session picker, and no picker for the
 * kernel's companion line (STOCK-COUNTS). Returns the count's id.
 */
async function createScopedStockCountLine(
  page: Page,
  baseUrl: string,
): Promise<string> {
  const countScopeParameterId =
    await loadSurfaceScopeParameterId('stock_count_form');
  await page.goto(
    scopedSurfaceUrl(
      baseUrl,
      'stock_count_form',
      countScopeParameterId,
      browserLegalEntityId,
    ),
  );
  await expect(
    page.getByRole('heading', { level: 1, name: 'New Stock count' }),
  ).toBeVisible();
  await pickEditorRecord(page, 'Location', 'Calgary', 'Calgary warehouse');
  await page
    .getByLabel('Narrative', { exact: true })
    .fill('Scoped stock count');
  await page
    .getByRole('button', { name: 'Remove line 1', exact: true })
    .click();
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page).toHaveURL(/stock_count_detail/u);
  await expect(
    page.getByRole('heading', { level: 1, name: /^CNT-\d{6}$/u }),
  ).toBeVisible();
  const countId = new URL(page.url()).searchParams.get('record')!;

  const lineScopeParameterId = await loadSurfaceScopeParameterId(
    'stock_count_line_form',
  );
  await page.goto(
    scopedSurfaceUrl(
      baseUrl,
      'stock_count_line_form',
      lineScopeParameterId,
      browserLegalEntityId,
    ),
  );
  const sessionPicker = page.getByRole('combobox', {
    exact: true,
    name: 'Session',
  });
  await expect(sessionPicker).toBeVisible();
  await expect(
    page.getByRole('combobox', { exact: true, name: 'Transaction line' }),
  ).toHaveCount(0);
  await sessionPicker.selectOption(countId);
  await fillStockCountLineForm(page);
  await page
    .locator('[data-platform-slot="record:commandBar"]')
    .getByRole('button', { name: 'Save' })
    .click();
  await expect(page.getByRole('status')).toContainText('Create complete');
  await expect(page.locator('[data-diagnostic-code]')).toHaveCount(0);
  const frozenRelations = page.locator('[data-relation-freeze]');
  await expect(
    frozenRelations.getByRole('heading', { name: 'Locked after creation' }),
  ).toBeVisible();
  await expect(frozenRelations).toContainText('Session');
  await expect(frozenRelations).not.toContainText('Transaction line');
  await expect(frozenRelations).not.toContainText('Stock Count Line Session');
  await expect(frozenRelations).toContainText('cannot be changed later');
  await expect(sessionPicker).toHaveCount(0);
  return countId;
}

/** A count line's generic create form: product, figures and unit. */
async function fillStockCountLineForm(page: Page): Promise<void> {
  await page.getByLabel('Line number', { exact: true }).fill('1');
  await page.getByLabel('Item', { exact: true }).fill(demoItemId);
  await page.getByLabel('Expected quantity', { exact: true }).fill('0');
  await page.getByLabel('Counted quantity', { exact: true }).fill('0');
  await page.getByLabel('Variance quantity', { exact: true }).fill('0');
  await page.getByLabel('Unit', { exact: true }).fill('EA');
}

/**
 * A stock document in one company, entered in the editor and saved as a
 * draft: an opening-stock adjustment of one unit. Returns its number.
 */
async function createScopedStockDocument(
  page: Page,
  baseUrl: string,
  scopeParameterId: string,
  legalEntityId: string,
): Promise<string> {
  await page.goto(
    scopedSurfaceUrl(
      baseUrl,
      'inventory_transaction_form',
      scopeParameterId,
      legalEntityId,
    ),
  );
  await expect(
    page.getByRole('heading', { level: 1, name: 'New Inventory transaction' }),
  ).toBeVisible();
  await expect(page.locator('form#draft-editor-form')).toHaveAttribute(
    'action',
    new RegExp(
      `${encodeURIComponent(scopeParameterId)}=${encodeURIComponent(legalEntityId)}`,
    ),
  );
  await page
    .getByLabel('Reason', { exact: true })
    .selectOption({ label: 'Opening stock' });
  await page
    .getByLabel('Narrative', { exact: true })
    .fill('Scoped stock document');
  await pickEditorRecord(page, 'Line 1 product', 'OFF-100', 'Field notebook');
  await pickEditorRecord(
    page,
    'Line 1 to location',
    'Calgary',
    'Calgary warehouse',
  );
  await page.getByLabel('Line 1 quantity', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page).toHaveURL(/inventory_transaction_detail/u);
  // Saved, not refused. The save opens the document's own page, whose
  // sections render: its line, and Posted movements stating its declared
  // empty state -- a draft has posted nothing. That empty state is the one
  // message on the page; any other (a refusal, a failed section) is not.
  const dataset = (local: string) =>
    page.locator(
      `[data-composition-dataset="${applicationNamespace}:dataset.inventory_transaction_${local}"]`,
    );
  await expect(dataset('inventory_transaction_line')).toHaveAttribute(
    'data-resolution',
    'ready',
  );
  await expect(dataset('inventory_movement')).toHaveAttribute(
    'data-resolution',
    'empty',
  );
  await expect(
    dataset('inventory_movement').locator(
      '[data-diagnostic-code="COMPOSITION_CHILD_EMPTY"]',
    ),
  ).toHaveCount(1);
  await expect(
    page.locator(
      '[data-diagnostic-code]:not([data-diagnostic-code="COMPOSITION_CHILD_EMPTY"])',
    ),
  ).toHaveCount(0);
  await expect(
    page.locator('[data-diagnostic-code="COMPOSITION_CHILD_EMPTY"]'),
  ).toHaveCount(1);
  // Titled by the number the server gave it: a stock document's page
  // declares no header of its own.
  const title = page.getByRole('heading', { level: 1, name: /^STK-\d{6}$/u });
  await expect(title).toBeVisible();
  return (await title.innerText()).trim();
}

/**
 * Types into an editor picker and chooses an offered record -- in place with
 * the owned script, as ordinary submits without it -- then waits for the
 * field to show the selection.
 */
async function pickEditorRecord(
  page: Page,
  name: string,
  term: string,
  option: string,
): Promise<void> {
  const box = page.getByRole('combobox', { name, exact: true });
  await box.fill(term);
  if (!(await page.locator('body[data-reference-enhanced]').count()))
    await page
      .locator('[data-reference-control]')
      .filter({ has: box })
      .getByRole('button', { name: 'Search', exact: true })
      .click();
  await page
    .getByRole('option')
    .filter({ has: page.locator('strong', { hasText: option }) })
    .first()
    .click();
  await expect(
    page.getByRole('combobox', { name, exact: true }),
  ).toHaveAttribute('data-selected-label', option);
}

async function expectScopedInventoryTransactions(
  page: Page,
  baseUrl: string,
  scopeParameterId: string,
  legalEntityId: string,
  visibleNumber: string,
  hiddenNumber: string,
): Promise<void> {
  await page.goto(
    scopedSurfaceUrl(
      baseUrl,
      'inventory_transaction_list',
      scopeParameterId,
      legalEntityId,
    ),
  );
  await expect(
    page.locator('tbody tr', { hasText: visibleNumber }),
  ).toHaveCount(1);
  await expect(page.getByText(hiddenNumber, { exact: true })).toHaveCount(0);
}

async function expectScopedStockCountLineCreateRefusal(
  page: Page,
  baseUrl: string,
  scopeParameterId: string,
  action: string,
  countId: string,
  diagnosticCode: 'OPERATION_INPUT_INVALID' | 'WORKSPACE_COMPANY_UNAVAILABLE',
): Promise<void> {
  await page.goto(
    scopedSurfaceUrl(
      baseUrl,
      'stock_count_line_form',
      scopeParameterId,
      browserLegalEntityId,
    ),
  );
  await page
    .getByRole('combobox', { exact: true, name: 'Session' })
    .selectOption(countId);
  await fillStockCountLineForm(page);
  await page
    .locator('form#surface-record-form')
    .evaluate(
      (form, nextAction) => form.setAttribute('action', nextAction),
      action,
    );
  await page
    .locator('[data-platform-slot="record:commandBar"]')
    .getByRole('button', { name: 'Save' })
    .click();
  await expect(
    page.locator(`[data-diagnostic-code="${diagnosticCode}"]`),
  ).toHaveCount(1);
}

const inventoryFormHeadings = Object.freeze({
  inventory_transaction_line_form: 'Inventory transaction line',
  stock_count_line_form: 'Stock count line',
});

async function expectInventoryRecordRevision(
  page: Page,
  recordId: string,
  revision: string,
): Promise<void> {
  const details = page.locator(
    `.record-technical[data-record-id="${recordId}"]`,
  );
  await expect(details).toBeAttached();
  await expect(
    details
      .locator('dl > div')
      .filter({ has: page.getByText('Activity', { exact: true }) })
      .locator('dd'),
  ).toHaveText('Active');
  await expect(
    details
      .locator('dl > div')
      .filter({ has: page.getByText('Revision', { exact: true }) })
      .locator('dd'),
  ).toHaveText(revision);
}

async function postingRouteDraftJourney(
  page: Page,
  baseUrl: string,
): Promise<void> {
  const scopeParameterId = await loadSurfaceScopeParameterId(
    'inventory_transaction_detail',
  );
  const detailUrl = `${scopedSurfaceUrl(
    baseUrl,
    'inventory_transaction_detail',
    scopeParameterId,
    browserLegalEntityId,
  )}&record=${encodeURIComponent(browserRouteTransactionId)}`;
  await expectRoutePostingEffect(page, baseUrl, 0, '5');
  await page.goto(detailUrl);
  const edit = page.getByRole('link', { name: 'Edit', exact: true });
  await expect(edit).toHaveCount(1);
  const editHref = await edit.getAttribute('href');
  expect(editHref).not.toBeNull();
  await page.goto(new URL(editHref ?? '', baseUrl).href);
  // The staged adjustment opens in the stock document editor
  // (INVENTORY-PARITY): its stored type and line, and no control for the
  // number, state or source, which the server and the first save own.
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Edit Inventory transaction',
    }),
  ).toBeVisible();
  await expect(page.locator('form#draft-editor-form')).toHaveCount(1);
  await expect(page.getByLabel('Type *', { exact: true })).toHaveValue(
    `${applicationNamespace}:option.inventory_transaction_type_adjustment`,
  );
  await expect(page.getByLabel('Line 1 quantity', { exact: true })).toHaveValue(
    '3',
  );
  for (const local of ['number', 'state', 'source_type', 'source_id'])
    await expect(
      page.locator(
        `[name$=":${applicationNamespace}:field.inventory_transaction_${local}"]`,
      ),
    ).toHaveCount(0);
}

async function postingRouteJourney(page: Page, baseUrl: string): Promise<void> {
  const scopeParameterId = await loadSurfaceScopeParameterId(
    'inventory_transaction_detail',
  );
  const detailUrl = `${scopedSurfaceUrl(
    baseUrl,
    'inventory_transaction_detail',
    scopeParameterId,
    browserLegalEntityId,
  )}&record=${encodeURIComponent(browserRouteTransactionId)}`;
  const lineEditUrl = `${scopedSurfaceUrl(
    baseUrl,
    'inventory_transaction_line_form',
    await loadSurfaceScopeParameterId('inventory_transaction_line_form'),
    browserLegalEntityId,
  )}&record=${encodeURIComponent(browserRouteTransactionLineId)}`;
  await page.goto(detailUrl);
  await expectInventoryRecordRevision(page, browserRouteTransactionId, '1');
  const edit = page.getByRole('link', { name: 'Edit', exact: true });
  await expect(edit).toHaveCount(1);
  const editHref = await edit.getAttribute('href');
  expect(editHref).not.toBeNull();
  const editUrl = new URL(editHref ?? '', baseUrl).href;
  // The draft is open in the stock document editor while it is posted
  // elsewhere; that editor must not save over the posted document.
  const editPage = await page.context().newPage();
  let lineUpdateSubmission: Record<string, string>;
  try {
    await editPage.goto(editUrl);
    await expect(
      editPage.getByRole('heading', {
        level: 1,
        name: 'Edit Inventory transaction',
      }),
    ).toBeVisible();
    await expect(editPage.locator('form#draft-editor-form')).toHaveCount(1);
    await expect(
      editPage.getByRole('button', { name: 'Save draft', exact: true }),
    ).toBeVisible();

    // The line's own operation-addressed edit form, captured while the
    // document is a draft: the real submission a caller could replay later.
    const lineEditPage = await page.context().newPage();
    try {
      await lineEditPage.goto(lineEditUrl);
      await expect(
        lineEditPage.locator('form#surface-record-form'),
      ).toHaveCount(1);
      lineUpdateSubmission = await lineEditPage
        .locator('form#surface-record-form')
        .evaluate((form) =>
          Object.fromEntries(
            [...new FormData(form as HTMLFormElement).entries()].map(
              ([name, value]) => [name, String(value)],
            ),
          ),
        );
    } finally {
      await lineEditPage.close();
    }
    expect(lineUpdateSubmission.operationId).toBe(
      `${applicationNamespace}:operation.inventory_transaction_line_update`,
    );

    // The compiled Task owns Post; the issued task token and preparation,
    // rather than a caller-created operation key, preserve this confirmation.
    await page.locator('.composition-record-actions > summary').click();
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const issuedToken = await dialog
      .locator('form.composition-inputs [name="taskToken"]')
      .inputValue();
    await reviewTask(dialog, 'Review Post');
    const prepared = dialog.locator('[data-task-prepared]');
    const confirmation = prepared.locator('form');
    await expect(confirmation.locator('[name="taskToken"]')).toHaveValue(
      issuedToken,
    );
    const impact = prepared.locator('[data-stock-impact="onHand"]').first();
    await expect(impact.locator('[data-impact-before]')).toHaveText('5');
    await expect(impact.locator('[data-impact-after]')).toHaveText('8');
    const preservedSubmission = await confirmation.evaluate((form) =>
      Object.fromEntries(
        [...new FormData(form as HTMLFormElement).entries()].map(
          ([name, value]) => [name, String(value)],
        ),
      ),
    );
    preservedSubmission.taskStage = 'confirm';
    const confirmationUrl = new URL(
      (await confirmation.getAttribute('action'))!,
      baseUrl,
    ).href;

    const beforeConfirmation = await page.context().newPage();
    try {
      await beforeConfirmation.goto(detailUrl);
      await expectInventoryRecordRevision(
        beforeConfirmation,
        browserRouteTransactionId,
        '1',
      );
      await expect(
        beforeConfirmation.getByRole('button', { name: 'Post', exact: true }),
      ).toBeVisible();
      await expectRoutePostingEffect(beforeConfirmation, baseUrl, 0, '5');
    } finally {
      await beforeConfirmation.close();
    }

    await confirmation
      .getByRole('button', { name: 'Confirm Post', exact: true })
      .click();
    await expect(page.locator('[data-task-result]')).toContainText(
      'Post: done',
    );
    await returnToRecord(page);
    await expectInventoryRecordRevision(page, browserRouteTransactionId, '2');
    await expect(
      page.getByRole('button', { name: 'Post', exact: true }),
    ).toHaveCount(0);
    await expect(edit).toHaveCount(0);

    // Replay the exact issued confirmation, including its prepared identity.
    const replay = await page.request.post(confirmationUrl, {
      headers: { 'x-rain-fragment': 'task', origin: new URL(baseUrl).origin },
      form: preservedSubmission,
    });
    expect(replay.status()).toBe(200);
    const replayHtml = await replay.text();
    expect(replayHtml).toContain('Post: done');
    expect(replayHtml).toMatch(/<dt>Revision<\/dt><dd>2<\/dd>/u);

    // The editor opened before posting is a second UI boundary: its Save
    // draft is refused against the posted document rather than applied.
    await editPage
      .getByRole('button', { name: 'Save draft', exact: true })
      .click();
    await expect(
      editPage.locator('[data-diagnostic-code="DRAFT_EDITOR_LOCKED"]'),
    ).toHaveCount(1);
  } finally {
    await editPage.close();
  }

  // The direct URL is a third. Hiding Edit alone leaves a pasted editor URL
  // and its Save draft live.
  const lockedEditor = await page.goto(editUrl);
  expect(lockedEditor?.status()).toBe(422);
  await expect(
    page.locator('[data-diagnostic-code="DRAFT_EDITOR_LOCKED"]'),
  ).toHaveCount(1);
  await expect(page.locator('form#draft-editor-form')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Save/u })).toHaveCount(0);

  // The provider is the authority even when a caller posts around every UI
  // affordance. This is the actual operation-addressed line edit form
  // captured while the transaction was a draft, not a structurally invalid
  // forgery; only its idempotency and quantity change.
  const refusedRewrite = await page.request.post(lineEditUrl, {
    form: {
      ...lineUpdateSubmission,
      idempotencyKey: '74200000-0000-4000-8000-000000000003',
      [`value:${applicationNamespace}:field.inventory_transaction_line_quantity`]:
        '30',
    },
  });
  expect(refusedRewrite.status()).toBe(422);
  const refusedRewriteHtml = await refusedRewrite.text();
  expect(refusedRewriteHtml).toContain('OPERATION_REFUSED');
  expect(refusedRewriteHtml).toContain('MODULE_OPERATION_PRECONDITION_REFUSED');
  expect(refusedRewriteHtml).not.toContain('OPERATION_UNAVAILABLE');

  // One source effect remains one movement and one +3 on-hand delta. A
  // rewritten line posted again would move both.
  await expectRoutePostingEffect(page, baseUrl, 1, '8');
  await page.goto(detailUrl);
  await expectInventoryRecordRevision(page, browserRouteTransactionId, '2');
  await expect(page.locator('form.capability-command')).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Edit', exact: true }),
  ).toHaveCount(0);
}

async function expectRoutePostingEffect(
  page: Page,
  baseUrl: string,
  expectedMovementRows: number,
  expectedOnHand: string,
): Promise<void> {
  const movementUrl = scopedSurfaceUrl(
    baseUrl,
    'inventory_movement_list',
    await loadSurfaceScopeParameterId('inventory_movement_list'),
    browserLegalEntityId,
  );
  await page.goto(movementUrl);
  // A stock document posts as its own source (INVENTORY-PARITY).
  await expect(
    page.locator('tbody tr', { hasText: browserRouteTransactionId }),
  ).toHaveCount(expectedMovementRows);

  const onHand = await loadOnHandLookupProjection();
  const onHandUrl = new URL(surfaceUrl(baseUrl, 'inventory_on_hand_lookup'));
  const horizon = '2099-01-01T00:00:00.000Z';
  const values = [demoItemId, demoLocationId, horizon, horizon];
  onHandUrl.searchParams.set(
    onHand.legalEntityParameterId,
    browserLegalEntityId,
  );
  for (const [index, parameter] of onHand.inputParameters.entries()) {
    onHandUrl.searchParams.set(parameter.parameterId, values[index]!);
  }
  await page.goto(onHandUrl.href);
  await expect(
    page.getByRole('status', { name: 'Lookup result' }),
  ).toHaveAttribute('data-aggregate-value', expectedOnHand);
}

async function partyLifecycleJourney(
  page: Page,
  baseUrl: string,
): Promise<void> {
  await page.goto(surfaceUrl(baseUrl, 'party_list'));
  await page.getByRole('link', { name: 'New', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'New Party' }),
  ).toBeVisible();
  // UX-FORM-QUIET: a new record has no facts yet; the slot is ready and empty.
  await expect(
    page.locator('[data-platform-slot="record:keyFacts"]'),
  ).toHaveAttribute('data-slot-state', 'ready');
  await expect(
    page.locator('[data-platform-slot="record:keyFacts"]'),
  ).toHaveText('');
  await expect(
    page.locator('[data-platform-slot="record:sections"]'),
  ).toBeVisible();
  await page.getByLabel('Number', { exact: true }).fill('P-BROWSER-REAL-001');
  await page
    .getByLabel('Name', { exact: true })
    .fill('Browser-persisted Party');
  await page
    .getByLabel('Contact summary', { exact: true })
    .fill('browser-persisted@example.test');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toContainText('Create complete');
  await expect(
    page.locator('[data-diagnostic-code="UNSUPPORTED_COMPONENT"]'),
  ).toHaveCount(0);

  await page.goto(surfaceUrl(baseUrl, 'party_list'));
  await page.reload();
  await expect(
    page.getByRole('cell', {
      name: 'Browser-persisted Party',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'P-BROWSER-REAL-001', exact: true }),
  ).toBeVisible();
  const createdRow = page.locator('tr', { hasText: 'Browser-persisted Party' });
  const createdRecordId = await createdRow.getAttribute('data-record-id');
  expect(createdRecordId).not.toBeNull();
  await createdRow.getByRole('link').click();
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Browser-persisted Party',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Breadcrumb' }),
  ).toContainText('Customers and suppliers');
  // A party's page is its customer workspace (SALES-PARITY): the number reads
  // under the name, the contact in Details, and the record's identity,
  // activity and revision in its technical details.
  // The record's identity, activity and revision are in its menu (LOOK-1
  // round 3), never on the page by default.
  const keyFactsSlot = page.locator(
    '[data-platform-slot="record:commandBar"] .record-technical',
  );
  const sectionsSlot = page.locator('[data-platform-slot="record:sections"]');
  const technical = (label: string) =>
    keyFactsSlot
      .locator('div')
      .filter({
        has: page.locator('dt', { hasText: new RegExp(`^${label}$`, 'u') }),
      })
      .locator('dd');
  await expect(
    page.locator(
      '[data-platform-slot="record:titleStatus"] .composition-subtitle',
    ),
  ).toHaveText('P-BROWSER-REAL-001');
  await expect(keyFactsSlot).toContainText('Revision');
  await expect(technical('Activity')).toHaveText('Active');
  await expect(technical('Revision')).toHaveText('1');
  await expect(keyFactsSlot.locator('[data-field-id]')).toHaveCount(0);
  await expect(keyFactsSlot).not.toContainText(
    'browser-persisted@example.test',
  );
  await expect(sectionsSlot).toContainText('browser-persisted@example.test');
  const partyUrl = page.url();

  // A location's page is its own workspace (LOCATIONS): its name, code and
  // inventory status in the header, "Change status" beside its Record
  // actions, which keep Edit and the archive overflow. The generic record
  // page's own sections are read in the standalone Location journey.
  await page.goto(surfaceUrl(baseUrl, 'location_list'));
  const locationHref = await page
    .locator('.record-link')
    .first()
    .getAttribute('href');
  expect(locationHref).not.toBeNull();
  await page.goto(new URL(locationHref!, baseUrl).href);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Calgary warehouse' }),
  ).toBeVisible();
  await expect(
    page.locator(
      '[data-platform-slot="record:titleStatus"] .composition-subtitle',
    ),
  ).toHaveText('CAL-WH');
  await expect(
    page.locator(
      '[data-platform-slot="record:titleStatus"] .composition-business-status',
    ),
  ).toHaveText('Usable');
  await expect(keyFactsSlot).toContainText('Revision');
  await expect(technical('Activity')).toHaveText('Active');
  const commandBar = page.locator('[data-platform-slot="record:commandBar"]');
  await expect(
    commandBar.getByRole('link', { name: 'Edit', exact: true }),
  ).toBeVisible();
  const archive = page.getByRole('button', { name: 'Archive' });
  await expect(archive).toBeHidden();
  const more = commandBar.getByLabel('More record actions', { exact: true });
  await more.click();
  await expect(archive).toBeVisible();

  await page.goto(partyUrl);
  await commandBar.getByRole('link', { name: 'Edit', exact: true }).click();
  await expect(
    page.getByRole('heading', {
      level: 1,
      // FORMS-UX-1 round 2: an edit form names the record it edits.
      name: 'Edit Browser-persisted Party',
    }),
  ).toBeVisible();
  await page
    .getByLabel('Contact summary', { exact: true })
    .fill('updated-after-navigation@example.test');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toContainText('Update complete');

  const detailUrl = `${surfaceUrl(baseUrl, 'party_detail')}&record=${encodeURIComponent(createdRecordId ?? '')}`;
  await page.goto(detailUrl);
  await more.click();
  await page.getByRole('button', { name: 'Archive' }).click();
  await expect(
    page.getByRole('heading', { name: 'Confirm Archive' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Confirm Archive' }).click();
  await expect(page.getByRole('status')).toContainText('Archive complete');
  await expect(technical('Activity')).toHaveText('Archived');
  await expect(technical('Revision')).toHaveText('3');

  // Without `archived=yes` the archived record is not found: its sections
  // say so, its tables and technical details do not render, and the frame --
  // breadcrumb, title and New -- still does.
  await page.goto(detailUrl);
  await expect(
    page.locator(
      '[data-platform-slot="record:sections"][data-slot-state="failed"] [data-diagnostic-code="QUERY_NOT_FOUND"]',
    ),
  ).toHaveCount(1);
  await expect(
    page.locator('[data-platform-slot^="record:"][data-slot-state="failed"]'),
  ).toHaveCount(3);
  await expect(
    page.locator(
      '[data-platform-slot="record:breadcrumb"][data-slot-state="ready"]',
    ),
  ).toBeVisible();
  await expect(
    page.locator(
      '[data-platform-slot="record:titleStatus"][data-slot-state="ready"]',
    ),
  ).toContainText('Party');
  await expect(
    page.locator(
      '[data-platform-slot="record:commandBar"][data-slot-state="ready"]',
    ),
  ).toContainText('New');

  await page.goto(
    `${surfaceUrl(baseUrl, 'party_list')}&q=${encodeURIComponent('Browser-persisted Party')}`,
  );
  await expect(
    page.locator('tr', { hasText: 'Browser-persisted Party' }),
  ).toHaveCount(0);
  const showArchived = page.getByRole('link', { name: 'Show archived' });
  await expect(showArchived).toBeVisible();
  await showArchived.click();
  const archivedRow = page.locator('tr', {
    hasText: 'Browser-persisted Party',
  });
  await expect(
    archivedRow.getByText('Archived', { exact: true }),
  ).toBeVisible();
  const hideArchived = page.getByRole('link', { name: 'Hide archived' });
  await expect(hideArchived).toBeVisible();
  await hideArchived.click();
  await expect(
    page.locator('tr', { hasText: 'Browser-persisted Party' }),
  ).toHaveCount(0);
  await expect(showArchived).toBeVisible();
  await showArchived.click();
  await expect(archivedRow).toBeVisible();
  await archivedRow.getByRole('link').click();
  await expect(page).toHaveURL(/(?:\?|&)archived=yes(?:&|$)/);
  await expect(technical('Activity')).toHaveText('Archived');
  await expect(technical('Revision')).toHaveText('3');
  await more.click();
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('status')).toContainText('Restore complete');

  await page.goto(detailUrl);
  await expect(technical('Activity')).toHaveText('Active');
  await expect(technical('Revision')).toHaveText('4');
  await expect(
    page.getByText('updated-after-navigation@example.test', { exact: true }),
  ).toBeVisible();
}

const browserLegalEntityId = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
const browserAlternateLegalEntityId = '74000000-0000-4000-8000-000000000009';
const browserAlternateInventoryScope = Object.freeze({
  ...COMPOSED_APPLICATION_INVENTORY_SCOPE,
  entityCode: 'SECOND',
  entityName: 'Second legal entity',
  legalEntityId: browserAlternateLegalEntityId,
});
const browserTransactionId = '74000000-0000-4000-8000-000000000002';
const browserTransactionLineId = '74000000-0000-4000-8000-000000000003';
const browserPostingIdempotencyKey = '74000000-0000-4000-8000-000000000004';
const rejectedBrowserTransactionId = '74100000-0000-4000-8000-000000000001';
const rejectedBrowserTransactionLineId = '74100000-0000-4000-8000-000000000002';
const rejectedBrowserPostingIdempotencyKey =
  '74100000-0000-4000-8000-000000000003';
const rejectedBrowserPostingSourceId = 'browser-rejected-superuser-adjustment';
const browserRouteTransactionId = '74200000-0000-4000-8000-000000000001';
const browserRouteTransactionLineId = '74200000-0000-4000-8000-000000000002';
const demoItemId = '71000000-0000-4000-8000-000000000011';
const demoLocationId = '71000000-0000-4000-8000-000000000021';
const browserPostingInstant = '2026-07-30T12:00:00.000Z';
const browserRoutePostingInstant = new Date().toISOString();
type StorageEntityTarget = StorageTargetPayloadV1['entities'][number];

async function seedPostedInventory(
  adminPool: pg.Pool,
  databaseUrl: string,
  application: Awaited<ReturnType<typeof startComposedApplication>>,
): Promise<void> {
  const projection = await loadPostingProjection(
    application.runtime.releaseRoot,
  );
  const identity = application.runtime.identity;
  const provisioned = await adminPool.query<{ contract_release_root: string }>(
    `SELECT contract_release_root
       FROM platform.inventory_posting_configurations
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3`,
    [identity.tenantId, identity.environmentId, browserLegalEntityId],
  );
  expect(provisioned.rows).toEqual([
    { contract_release_root: application.runtime.releaseRoot },
  ]);
  await provisionBrowserLegalEntity(adminPool, application);

  await application.runtime.entry.run(
    { headers: { authorization: 'browser-inventory-posting' } },
    async (view) => {
      const context = trustedContextForRequestRuntimeView(view);
      await seedInventoryDraft(adminPool, context, projection.storageTarget);
      const actor = await new TrustedActorEnvelopeIssuer({
        resolve: async () => ({
          approvingHumanId: null,
          delegation: null,
          executionPrincipal: {
            kind: 'HUMAN',
            principalId: context.principalId,
          },
          initiatingHumanId: context.principalId,
          subject: null,
        }),
      }).issue(context);
      const registration = {
        capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
        capabilityVersion: INVENTORY_POSTING_CAPABILITY_VERSION,
        dependencySetRoot: INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
        releaseContentHash: application.runtime.releaseRoot,
        releaseId: application.runtime.activeReleaseId,
        storageTarget: projection.storageTarget,
        storageTargetContentHash: projection.contentHash,
      } as const;
      const command: InventoryAdjustmentPostingCommandV1 = {
        authorization: {
          decision: 'ALLOW',
          evaluatorVersion: 'browser-inventory-fixture/v1',
          policyVersion: 'browser-inventory-fixture/v1',
        },
        channel: 'SYSTEM',
        effectiveAt: browserPostingInstant,
        idempotencyKey: browserPostingIdempotencyKey,
        legalEntityId: browserLegalEntityId,
        lines: [
          {
            itemId: demoItemId,
            locationId: demoLocationId,
            quantityDelta: '5',
            sourceLine: '1',
            transactionLineId: browserTransactionLineId,
            unitId: 'EA',
          },
        ],
        reason: {
          code: 'browser-seed',
          narrative: 'Posted through the admitted Inventory capability',
        },
        sourceId: 'browser-posted-adjustment',
        sourceRevision: 1,
        sourceType: 'browser-checkpoint',
        stockDimensionSetVersion: 'v1',
        transactionId: browserTransactionId,
      };
      const rejectedCommand: InventoryAdjustmentPostingCommandV1 = {
        ...command,
        idempotencyKey: rejectedBrowserPostingIdempotencyKey,
        lines: [
          {
            ...command.lines[0]!,
            transactionLineId: rejectedBrowserTransactionLineId,
          },
        ],
        sourceId: rejectedBrowserPostingSourceId,
        transactionId: rejectedBrowserTransactionId,
      };
      const privilegedPool = new pg.Pool({
        connectionString: databaseUrl,
        max: 1,
      });
      try {
        await expectDatabaseRole(privilegedPool, {
          currentUser: 'postgres',
          rolsuper: true,
          sessionUser: 'postgres',
        });
        const privilegedService = new PostgresInventoryPostingService(
          privilegedPool,
          registration,
          { currentInstant: () => browserPostingInstant },
        );
        await expect(
          privilegedService.postAdjustment(
            context,
            actor,
            rejectedCommand,
            await liveAdmission(privilegedService, context),
          ),
        ).rejects.toMatchObject({
          code: 'INVENTORY_POSTING_STORAGE_INVALID',
          message:
            'INVENTORY_POSTING_STORAGE_INVALID: posting requires the unprivileged trusted runtime login',
          name: 'InventoryPostingError',
        });
      } finally {
        await privilegedPool.end();
      }
      await expectRejectedPostingAbsent(
        adminPool,
        context,
        projection.storageTarget,
      );

      const runtimeConnection = new URL(databaseUrl);
      runtimeConnection.username = 'north_star_runtime';
      runtimeConnection.password = '';
      const runtimePool = new pg.Pool({
        connectionString: runtimeConnection.href,
        max: 2,
      });
      try {
        await expectDatabaseRole(runtimePool, {
          currentUser: 'north_star_runtime',
          rolsuper: false,
          sessionUser: 'north_star_runtime',
        });
        const service = new PostgresInventoryPostingService(
          runtimePool,
          registration,
          { currentInstant: () => browserPostingInstant },
        );
        await service.postAdjustment(
          context,
          actor,
          command,
          await liveAdmission(service, context),
        );
      } finally {
        await runtimePool.end();
      }
    },
  );

  const postedStock = await application.runtime.entry.run(
    { headers: { authorization: 'browser-inventory-balance-read' } },
    (view) =>
      application.runtime.queryGateway.invoke(view, {
        arguments: {
          [`${applicationNamespace}:parameter.posted_stock_balance_list_legal_entity_scope`]:
            browserLegalEntityId,
          includeArchived: false,
          list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 100,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
          },
        },
        queryId: `${applicationNamespace}:query.posted_stock_balance_list`,
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      }),
  );
  assert.equal(postedStock.outcome, 'exact');
  assert.equal(postedStock.records.length, 1);
  assert.match(
    postedStock.records[0]!.recordId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/u,
  );
  assert.equal(
    postedStock.records[0]?.values[
      `${applicationNamespace}:field.posted_stock_balance_posted_quantity`
    ],
    '5.000000000000000000',
  );
}

async function provisionBrowserLegalEntity(
  pool: pg.Pool,
  application: Awaited<ReturnType<typeof startComposedApplication>>,
): Promise<void> {
  const identity = application.runtime.identity;
  const scope = browserAlternateInventoryScope;
  await pool.query(
    `SELECT platform.provision_inventory_scope(
       $1,$2,$3,$4,$5,$6,$7,$8,$9::smallint,$10,$11,
       $12,$13,$14,$15,$16,$17,$18,$19,$20,$21
     )`,
    [
      identity.tenantId,
      identity.environmentId,
      scope.legalEntityId,
      scope.entityCode,
      scope.entityName,
      scope.timeZone,
      scope.businessDayBoundary,
      application.runtime.releaseRoot,
      scope.configurationVersion,
      scope.negativeStock,
      scope.maximumBackdateDays,
      scope.adjustmentReasonRequirement,
      scope.transferReasonRequirement,
      scope.countReasonRequirement,
      scope.correctionReasonRequirement,
      scope.rebaselineReasonRequirement,
      scope.adjustmentApprovalThreshold,
      scope.transferApprovalThreshold,
      scope.countApprovalThreshold,
      scope.correctionApprovalThreshold,
      scope.rebaselineApprovalThreshold,
    ],
  );
}

async function expectDatabaseRole(
  pool: pg.Pool,
  expected: {
    readonly currentUser: string;
    readonly rolsuper: boolean;
    readonly sessionUser: string;
  },
): Promise<void> {
  const result = await pool.query<{
    currentUser: string;
    rolsuper: boolean;
    sessionUser: string;
  }>(`SELECT current_user AS "currentUser",
             session_user AS "sessionUser",
             role.rolsuper
        FROM pg_catalog.pg_roles AS role
       WHERE role.rolname = current_user`);
  expect(result.rows).toEqual([expected]);
}

async function expectRejectedPostingAbsent(
  pool: pg.Pool,
  context: ReturnType<typeof trustedContextForRequestRuntimeView>,
  target: StorageTargetPayloadV1,
): Promise<void> {
  const transaction = storageEntity(target, 'inventory_transaction');
  const transactionLine = storageEntity(target, 'inventory_transaction_line');
  const movement = storageEntity(target, 'inventory_movement');
  const movementSourceIdColumn = movement.columns.find(
    (column) => localField(column) === 'inventory_movement_source_id',
  )?.physicalName;
  if (!movementSourceIdColumn) {
    throw new TypeError('inventory movement source id column is missing');
  }
  const schema = quoted(target.providerAbi.managedSchema);
  const result = await pool.query<{
    movementRows: number;
    receiptRows: number;
    transactionLineRows: number;
    transactionRows: number;
  }>(
    `SELECT
       (SELECT count(*)::integer
          FROM ${schema}.${quoted(transaction.physicalTableName)}
         WHERE tenant_id=$1 AND environment_id=$2
           AND ${quoted(transaction.recordIdentity.column)}=$3) AS "transactionRows",
       (SELECT count(*)::integer
          FROM ${schema}.${quoted(transactionLine.physicalTableName)}
         WHERE tenant_id=$1 AND environment_id=$2
           AND ${quoted(transactionLine.recordIdentity.column)}=$4) AS "transactionLineRows",
       (SELECT count(*)::integer
          FROM ${schema}.${quoted(movement.physicalTableName)}
         WHERE tenant_id=$1 AND environment_id=$2
           AND ${quoted(movementSourceIdColumn)}=$5) AS "movementRows",
       (SELECT count(*)::integer
          FROM platform.semantic_operation_receipts
         WHERE tenant_id=$1 AND environment_id=$2
           AND action_id=$6 AND idempotency_key=$7) AS "receiptRows"`,
    [
      context.tenantId,
      context.environmentId,
      rejectedBrowserTransactionId,
      rejectedBrowserTransactionLineId,
      rejectedBrowserPostingSourceId,
      INVENTORY_POSTING_CAPABILITY_ID,
      rejectedBrowserPostingIdempotencyKey,
    ],
  );
  expect(result.rows).toEqual([
    {
      movementRows: 0,
      receiptRows: 0,
      transactionLineRows: 0,
      transactionRows: 0,
    },
  ]);
}

async function seedInventoryDraft(
  pool: pg.Pool,
  context: ReturnType<typeof trustedContextForRequestRuntimeView>,
  target: StorageTargetPayloadV1,
): Promise<void> {
  const legalEntity = storageEntity(target, 'legal_entity');
  const transaction = storageEntity(target, 'inventory_transaction');
  const transactionLine = storageEntity(target, 'inventory_transaction_line');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id',$1,true),
              set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true),
              set_config('north_star.request_id',$4,true)`,
      [
        context.tenantId,
        context.environmentId,
        context.principalId,
        context.requestId,
      ],
    );
    await client.query('SET LOCAL ROLE north_star_module_runtime');
    await insertStorageEntity(client, target, legalEntity, {
      legalEntityId: null,
      recordId: browserAlternateLegalEntityId,
      relations: {},
      values: {
        legal_entity_code: browserAlternateInventoryScope.entityCode,
        legal_entity_is_default: false,
        legal_entity_lists_only: false,
        legal_entity_name: browserAlternateInventoryScope.entityName,
        // CATALOG-EXTRAS: the company's reorder rule; this company has none.
        legal_entity_reorder_point_percent: null,
        legal_entity_status: enumOption(
          legalEntity,
          'legal_entity_status',
          'active',
        ),
      },
      context,
    });
    await insertStorageEntity(client, target, transaction, {
      legalEntityId: browserLegalEntityId,
      recordId: browserTransactionId,
      relations: {},
      values: {
        inventory_transaction_actor_id: context.principalId,
        inventory_transaction_effective_at: browserPostingInstant,
        inventory_transaction_number: 'ADJ-BROWSER-001',
        inventory_transaction_reason_code: 'browser-seed',
        inventory_transaction_reason_narrative:
          'Posted through the admitted Inventory capability',
        inventory_transaction_recorded_at: browserPostingInstant,
        inventory_transaction_source_id: 'browser-posted-adjustment',
        inventory_transaction_source_type: 'browser-checkpoint',
        inventory_transaction_state: enumOption(
          transaction,
          'inventory_transaction_state',
          'draft',
        ),
        inventory_transaction_type: enumOption(
          transaction,
          'inventory_transaction_type',
          'adjustment',
        ),
      },
      context,
    });
    await insertStorageEntity(client, target, transactionLine, {
      legalEntityId: browserLegalEntityId,
      recordId: browserTransactionLineId,
      relations: {
        'northstar.app:entity.inventory_transaction': browserTransactionId,
      },
      values: {
        inventory_transaction_line_from_location_id: null,
        inventory_transaction_line_item_id: demoItemId,
        inventory_transaction_line_line_number: 1,
        inventory_transaction_line_quantity: '5',
        inventory_transaction_line_to_location_id: demoLocationId,
        inventory_transaction_line_unit_id: 'EA',
      },
      context,
    });
    await insertStorageEntity(client, target, transaction, {
      legalEntityId: browserLegalEntityId,
      recordId: browserRouteTransactionId,
      relations: {},
      values: {
        inventory_transaction_actor_id: context.principalId,
        inventory_transaction_effective_at: browserRoutePostingInstant,
        inventory_transaction_number: 'ADJ-BROWSER-ROUTE-001',
        inventory_transaction_reason_code: 'browser-route',
        inventory_transaction_reason_narrative:
          'Posted through the registered surface command',
        inventory_transaction_recorded_at: browserRoutePostingInstant,
        // Posted through the route, so it names itself as its source.
        inventory_transaction_source_id: browserRouteTransactionId,
        inventory_transaction_source_type: 'inventoryTransaction',
        inventory_transaction_state: enumOption(
          transaction,
          'inventory_transaction_state',
          'draft',
        ),
        inventory_transaction_type: enumOption(
          transaction,
          'inventory_transaction_type',
          'adjustment',
        ),
      },
      context,
    });
    await insertStorageEntity(client, target, transactionLine, {
      legalEntityId: browserLegalEntityId,
      recordId: browserRouteTransactionLineId,
      relations: {
        'northstar.app:entity.inventory_transaction': browserRouteTransactionId,
      },
      values: {
        inventory_transaction_line_from_location_id: null,
        inventory_transaction_line_item_id: demoItemId,
        inventory_transaction_line_line_number: 1,
        inventory_transaction_line_quantity: '3',
        inventory_transaction_line_to_location_id: demoLocationId,
        inventory_transaction_line_unit_id: 'EA',
      },
      context,
    });
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function insertStorageEntity(
  client: pg.PoolClient,
  target: StorageTargetPayloadV1,
  entity: StorageEntityTarget,
  input: {
    readonly context: ReturnType<typeof trustedContextForRequestRuntimeView>;
    readonly legalEntityId: string | null;
    readonly recordId: string;
    readonly relations: Readonly<Record<string, string>>;
    readonly values: Readonly<Record<string, unknown>>;
  },
): Promise<void> {
  const relations = target.relations.filter(
    (relation) =>
      relation.sourceEntityId === entity.entityId &&
      relation.relationColumn.origin !== 'field',
  );
  const columns = [
    'tenant_id',
    'environment_id',
    ...(entity.legalEntity ? [entity.legalEntity.column] : []),
    entity.recordIdentity.column,
    ...entity.columns.map((column) => column.physicalName),
    ...relations.map((relation) => relation.relationColumn.physicalName),
  ];
  const values = [
    input.context.tenantId,
    input.context.environmentId,
    ...(entity.legalEntity ? [input.legalEntityId] : []),
    input.recordId,
    ...entity.columns.map((column) => {
      const local = localField(column);
      if (!Object.hasOwn(input.values, local)) {
        throw new TypeError(`missing browser fixture field ${local}`);
      }
      return input.values[local];
    }),
    ...relations.map((relation) => {
      const value = input.relations[relation.targetEntityId];
      if (!value) {
        throw new TypeError(
          `missing browser fixture relation ${relation.relationId}`,
        );
      }
      return value;
    }),
  ];
  await client.query(
    `INSERT INTO ${quoted(target.providerAbi.managedSchema)}.${quoted(entity.physicalTableName)}
       (${columns.map(quoted).join(',')})
     VALUES (${values.map((_, index) => `$${String(index + 1)}`).join(',')})`,
    values,
  );
}

function storageEntity(
  target: StorageTargetPayloadV1,
  localId: string,
): StorageEntityTarget {
  const entity = target.entities.find((candidate) =>
    candidate.entityId.endsWith(`:entity.${localId}`),
  );
  if (!entity) throw new TypeError(`missing storage entity ${localId}`);
  return entity;
}

function enumOption(
  entity: StorageEntityTarget,
  localId: string,
  suffix: string,
): string {
  const column = entity.columns.find(
    (candidate) => localField(candidate) === localId,
  );
  const options = column?.fieldContract.enumOptionIds.filter((option) =>
    option.endsWith(`_${suffix}`),
  );
  if (options?.length !== 1) {
    throw new TypeError(`missing enum option ${localId}.${suffix}`);
  }
  return options[0]!;
}

function localField(column: StorageEntityTarget['columns'][number]): string {
  return column.canonicalFieldId.split(':field.').at(-1)!;
}

function quoted(identifier: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(identifier)) {
    throw new TypeError(`invalid generated identifier ${identifier}`);
  }
  return `"${identifier}"`;
}

async function loadPostingProjection(releaseRoot: string): Promise<{
  readonly contentHash: string;
  readonly storageTarget: StorageTargetPayloadV1;
}> {
  const compiled = JSON.parse(
    await readFile(
      new URL('../../release/app.compiled.json', import.meta.url),
      'utf8',
    ),
  ) as {
    readonly application?: CompiledApplicationRelease;
    readonly applications: readonly CompiledApplicationRelease[];
  };
  const application = (compiled.applications ?? [compiled.application!]).find(
    (candidate) => candidate.releaseRoot === releaseRoot,
  );
  if (!application)
    throw new TypeError('active application release is not checked in');
  const projection = application.releaseManifest.projections.find(
    (candidate) => candidate.familyId === PROJECTION_FAMILY_IDS.storageTarget,
  );
  if (!projection)
    throw new TypeError('application storage projection is missing');
  const manifestArtifact = application.artifacts.find(
    (candidate) => candidate.contentHash === projection.artifactRoot,
  );
  if (!manifestArtifact)
    throw new TypeError('storage manifest artifact is missing');
  const manifest = JSON.parse(
    Buffer.from(manifestArtifact.canonicalBytesBase64, 'base64').toString(
      'utf8',
    ),
  ) as { readonly chunks: readonly { readonly contentHash: string }[] };
  const contentHash = manifest.chunks[0]?.contentHash;
  const chunk = application.artifacts.find(
    (candidate) => candidate.contentHash === contentHash,
  );
  if (!chunk || !contentHash)
    throw new TypeError('storage chunk artifact is missing');
  return {
    contentHash,
    storageTarget: JSON.parse(
      Buffer.from(chunk.canonicalBytesBase64, 'base64').toString('utf8'),
    ) as StorageTargetPayloadV1,
  };
}

interface CompiledApplicationRelease {
  readonly artifacts: readonly {
    readonly canonicalBytesBase64: string;
    readonly contentHash: string;
  }[];
  readonly releaseManifest: {
    readonly projections: readonly {
      readonly artifactRoot: string;
      readonly familyId: string;
    }[];
  };
  readonly releaseRoot: string;
}

interface CompiledOnHandLookupProjection {
  readonly archetype: 'task';
  readonly inputParameters: readonly {
    readonly orderKey: number;
    readonly parameterId: string;
  }[];
  readonly label: string;
  readonly legalEntityParameterId: string;
  readonly parameterIds: readonly string[];
  readonly statusRoles: readonly string[];
  readonly surfaceId: string;
}

async function loadOnHandLookupProjection(): Promise<CompiledOnHandLookupProjection> {
  const compiled = JSON.parse(
    await readFile(
      new URL('../../release/app.compiled.json', import.meta.url),
      'utf8',
    ),
  ) as {
    readonly application?: CompiledApplicationRelease;
    readonly applications?: readonly CompiledApplicationRelease[];
  };
  const application = compiled.applications?.at(-1) ?? compiled.application;
  if (!application) throw new TypeError('compiled application is missing');
  const surfacePayload = projectionPayload(
    application,
    PROJECTION_FAMILY_IDS.surfaceManifest,
  ) as {
    readonly surfaces: readonly {
      readonly archetype: string;
      readonly dataSourceQueryId: string;
      readonly label: string;
      readonly statusRoles: readonly string[];
      readonly surfaceId: string;
    }[];
  };
  const surface = surfacePayload.surfaces.find(
    (candidate) =>
      candidate.surfaceId ===
      `${applicationNamespace}:surface.inventory_on_hand_lookup`,
  );
  if (!surface || surface.archetype !== 'task') {
    throw new TypeError('compiled on-hand task surface is missing');
  }
  const queryPayload = projectionPayload(
    application,
    PROJECTION_FAMILY_IDS.queryCatalog,
  ) as {
    readonly queries: readonly {
      readonly legalEntityScope?: {
        readonly operand: { readonly parameterId: string };
      };
      readonly parameters?: readonly {
        readonly orderKey: number;
        readonly parameterId: string;
      }[];
      readonly queryId: string;
      readonly queryType: string;
    }[];
  };
  const query = queryPayload.queries.find(
    (candidate) => candidate.queryId === surface.dataSourceQueryId,
  );
  const legalEntityParameterId = query?.legalEntityScope?.operand.parameterId;
  const parameters = [...(query?.parameters ?? [])].sort(
    (left, right) => left.orderKey - right.orderKey,
  );
  if (
    query?.queryType !== 'aggregate' ||
    !legalEntityParameterId ||
    parameters.length !== 5 ||
    !parameters.some(
      (parameter) => parameter.parameterId === legalEntityParameterId,
    )
  ) {
    throw new TypeError('compiled on-hand parameter contract is malformed');
  }
  return Object.freeze({
    archetype: 'task',
    inputParameters: Object.freeze(
      parameters.filter(
        (parameter) => parameter.parameterId !== legalEntityParameterId,
      ),
    ),
    label: surface.label,
    legalEntityParameterId,
    parameterIds: Object.freeze(
      parameters.map((parameter) => parameter.parameterId),
    ),
    statusRoles: Object.freeze([...surface.statusRoles]),
    surfaceId: surface.surfaceId,
  });
}

async function loadSurfaceScopeParameterId(
  localSurface: string,
): Promise<string> {
  const compiled = JSON.parse(
    await readFile(
      new URL('../../release/app.compiled.json', import.meta.url),
      'utf8',
    ),
  ) as {
    readonly application?: CompiledApplicationRelease;
    readonly applications?: readonly CompiledApplicationRelease[];
  };
  const application = compiled.applications?.at(-1) ?? compiled.application;
  if (!application) throw new TypeError('compiled application is missing');
  const surfacePayload = projectionPayload(
    application,
    PROJECTION_FAMILY_IDS.surfaceManifest,
  ) as {
    readonly surfaces: readonly {
      readonly dataSourceQueryId: string;
      readonly surfaceId: string;
    }[];
  };
  const surfaceId = `${applicationNamespace}:surface.${localSurface}`;
  const surface = surfacePayload.surfaces.find(
    (candidate) => candidate.surfaceId === surfaceId,
  );
  if (!surface)
    throw new TypeError(`compiled surface is missing: ${surfaceId}`);
  const queryPayload = projectionPayload(
    application,
    PROJECTION_FAMILY_IDS.queryCatalog,
  ) as {
    readonly queries: readonly {
      readonly legalEntityScope?: {
        readonly operand: { readonly parameterId: string };
      };
      readonly queryId: string;
    }[];
  };
  const query = queryPayload.queries.find(
    (candidate) => candidate.queryId === surface.dataSourceQueryId,
  );
  const parameterId = query?.legalEntityScope?.operand.parameterId;
  if (!parameterId) {
    throw new TypeError(`compiled surface scope is missing: ${surfaceId}`);
  }
  return parameterId;
}

function projectionPayload(
  application: CompiledApplicationRelease,
  familyId: string,
): unknown {
  const projection = application.releaseManifest.projections.find(
    (candidate) => candidate.familyId === familyId,
  );
  if (!projection) throw new TypeError(`projection is missing: ${familyId}`);
  const manifest = application.artifacts.find(
    (candidate) => candidate.contentHash === projection.artifactRoot,
  );
  if (!manifest)
    throw new TypeError(`projection manifest is missing: ${familyId}`);
  const descriptor = (
    JSON.parse(
      Buffer.from(manifest.canonicalBytesBase64, 'base64').toString('utf8'),
    ) as { readonly chunks: readonly { readonly contentHash: string }[] }
  ).chunks[0];
  const chunk = application.artifacts.find(
    (candidate) => candidate.contentHash === descriptor?.contentHash,
  );
  if (!chunk) throw new TypeError(`projection chunk is missing: ${familyId}`);
  return JSON.parse(
    Buffer.from(chunk.canonicalBytesBase64, 'base64').toString('utf8'),
  ) as unknown;
}

function surfaceUrl(baseUrl: string, localSurface: string): string {
  return `${baseUrl}/?surface=${encodeURIComponent(`${applicationNamespace}:surface.${localSurface}`)}`;
}

function scopedSurfaceUrl(
  baseUrl: string,
  localSurface: string,
  scopeParameterId: string,
  legalEntityId: string,
): string {
  const url = new URL(surfaceUrl(baseUrl, localSurface));
  url.searchParams.set(scopeParameterId, legalEntityId);
  return url.href;
}

async function assertSeedTrust(
  pool: pg.Pool,
  application: Awaited<ReturnType<typeof startComposedApplication>>,
): Promise<void> {
  expect(application.seededRecords).toHaveLength(12);
  for (const seed of application.seededRecords) {
    const linked = await pool.query<{ count: string }>(
      `SELECT count(*) AS count
         FROM platform.trust_action_invocations AS invocation
         JOIN platform.trust_business_change_documents AS change
           ON change.tenant_id = invocation.tenant_id
          AND change.environment_id = invocation.environment_id
          AND change.invocation_id = invocation.invocation_id
         JOIN platform.trust_domain_events AS event
           ON event.tenant_id = invocation.tenant_id
          AND event.environment_id = invocation.environment_id
          AND event.invocation_id = invocation.invocation_id
         JOIN platform.trust_outbox AS outbox
           ON outbox.tenant_id = invocation.tenant_id
          AND outbox.environment_id = invocation.environment_id
          AND outbox.invocation_id = invocation.invocation_id
        WHERE invocation.tenant_id = $1
          AND invocation.environment_id = $2
          AND invocation.invocation_id = $3
          AND invocation.change_document_id = $4
          AND invocation.domain_event_id = $5
          AND invocation.outbox_id = $6`,
      [
        application.runtime.identity.tenantId,
        application.runtime.identity.environmentId,
        seed.trust.invocationId,
        seed.trust.changeDocumentId,
        seed.trust.domainEventId,
        seed.trust.outboxId,
      ],
    );
    expect(linked.rows[0]?.count).toBe('1');
  }
}
