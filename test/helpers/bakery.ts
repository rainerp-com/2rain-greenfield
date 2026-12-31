import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { layoutCommand } from '../../packages/customization/src/layout-revision.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import type { UpgradeAnswer } from '../../packages/customization/src/upgrade-answers.js';
import type { UpgradeQuestions } from '../../packages/postgres-provider/src/customization-service.js';
import {
  shippedVersion,
  withOurs,
  ITEM,
  oursOnItem,
} from './shipped-version.js';

/**
 * UPGRADE-REPAIR-1: a company with a field of ours, "Shelf life", put in a part
 * of the page of its own, with a rule on it, a field "Crate count" of its own
 * with saved values, a type "Oven" with stages, and an act kept from a role.
 * Our next version takes "Shelf life" away and brings a "Crate count" and a
 * "Tray count" of its own.
 */
export type Opened = Awaited<ReturnType<typeof openCustomizeService>>;
export const CRATES = 'northstar.app:field.custom_item_crate_count';
export const SHELF_LIFE = oursOnItem('shelf_life');
export const RULE_SAYS = 'Bread keeps at least one day.';

const life = { label: 'Shelf life', type: 'decimal' } as const;
export const bakeryVersions = () => {
  const first = shippedVersion(withOurs([life], '1.0.0'));
  const next = shippedVersion(
    withOurs(
      [
        { ...life, gone: true },
        { label: 'Crate count' },
        { label: 'Tray count' },
      ],
      '1.1.0',
    ),
    first,
  );
  return { first, next };
};
export const text = (label: string) => ({
  kind: 'addField',
  entity: ITEM,
  screens: 'record',
  field: { type: 'text', label },
});

export async function publish({ service }: Opened, change: unknown) {
  const drafted = await service.draft(change, 'visualBuilder');
  assert.ok(
    drafted.status === 'drafted',
    JSON.stringify(drafted).slice(0, 1_500),
  );
  await service.approve(drafted.patchId);
  await service.activate(drafted.patchId);
  return drafted.patchId;
}

/** The part of the item's page the bakery made, with our field in it. */
export async function ownPart(opened: Opened) {
  const page = async () =>
    (await opened.service.targets()).layouts!.find(
      ({ body }) =>
        body.surfaceId === 'northstar.app:surface.item_detail' &&
        body.mode === 'detail',
    )!;
  const section = await publish(
    opened,
    layoutCommand(await page(), { action: 'create', label: 'Baking' }),
  );
  const target = await page();
  const own = target.body.sections.find(
    ({ label }) => label.text === 'Baking',
  )!;
  const moved = await publish(
    opened,
    layoutCommand(target, {
      action: 'move',
      member: SHELF_LIFE,
      destination: own.id,
    }),
  );
  return { section, moved };
}

export async function ruleOnShelfLife(opened: Opened) {
  const target = (await opened.service.targets()).validationTargets!.find(
    ({ entityId }) => entityId === ITEM,
  )!;
  return publish(
    opened,
    literalValidationDraft(target, {
      fieldId: SHELF_LIFE,
      check: 'minimum',
      limit: '1',
      message: RULE_SAYS,
    }),
  );
}

/** An answer to one question: leave it out as it was asked and read. */
export function leftOut(
  questions: UpgradeQuestions,
  ask: UpgradeQuestions['asks'][number],
): UpgradeAnswer {
  assert.ok(!('cannot' in ask.leaveOut), ask.title);
  return {
    ...ask.place,
    findings: ask.findings.map(({ code, subject }) => ({ code, subject })),
    from: questions.baseReleaseRoot,
    answer: {
      do: 'leaveOut',
      with: ask.leaveOut.with.map(({ place }) => place),
    },
  };
}
export function changedToFit(
  questions: UpgradeQuestions,
  ask: UpgradeQuestions['asks'][number],
  to: Record<string, unknown>,
): UpgradeAnswer {
  return {
    ...ask.place,
    findings: ask.findings.map(({ code, subject }) => ({ code, subject })),
    from: questions.baseReleaseRoot,
    answer: { do: 'change', to },
  };
}
export const answersOf = (
  questions: UpgradeQuestions,
  answers: readonly UpgradeAnswer[],
) => ({
  sourceReleaseId: questions.sourceReleaseId,
  baseReleaseRoot: questions.baseReleaseRoot,
  answers,
  read: questions.asks.flatMap(({ leaveOut }) =>
    'said' in leaveOut && leaveOut.said ? [leaveOut.said] : [],
  ),
});

/** The form as a browser sends it, with what a person chose. */
export const sent = (
  html: string,
  choices: Readonly<Record<string, string>>,
) => ({
  ...Object.fromEntries(
    [
      ...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/gu),
    ].map(([, name, value]) => [
      name!,
      value!
        .replaceAll('&quot;', '"')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&amp;', '&'),
    ]),
  ),
  ...choices,
});

/** An item, with what else is saved in it. */
export const newItem = (sku: string, values: Record<string, string> = {}) => ({
  recordId: randomUUID(),
  relations: {},
  values: {
    'northstar.app:field.item_name': `Item ${sku}`,
    'northstar.app:field.item_sku': sku,
    'northstar.app:field.item_base_unit': 'EA',
    ...values,
  },
});
