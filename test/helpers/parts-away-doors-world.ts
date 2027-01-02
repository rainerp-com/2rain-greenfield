/**
 * PARTS-1, slice 2: the kite shop with everything a door needs: its stands and our
 * items take a file, each has a button that makes another one, and a nudge begins a
 * workflow. The parts are of the tests; no line of the program names one.
 */
import assert from 'node:assert/strict';

import type { Pool } from 'pg';

import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  allPopupOptions,
  type PopupOption,
} from '../../packages/canonical-model/src/popup-actions.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { recordCopyOffers } from '../../packages/customization/src/change-kinds/declare-record-copy.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { takesFile } from './file-import-world.js';
import { rentalApplication } from './line-totals-fixture.js';
import {
  box,
  fixed,
  kiteDesign,
  kitePart,
  LINK,
  N,
  STAND,
  without,
} from './parts-away-world.js';

type Json = Record<string, unknown>;
export const ITEM = `${N}entity.item`;
export const NUDGE = `${N}entity.custom_nudge`;
export const item = (name: string) => `${N}field.item_${name}`;

/** The ID of an answer by its words, wherever the design has it. */
export const answerOf = (design: Json, fieldId: string, label: string) =>
  String(
    (
      (design.fields as Json[]).find((one) => one.fieldId === fieldId)
        ?.fieldType as { options?: Json[] } | undefined
    )?.options?.find((one) => one.label === label)?.optionId,
  );

const copyButton = (design: Json, entity: string, noun: string): Json => {
  const offer = recordCopyOffers(design).find(
    ({ entityId }) => entityId === entity,
  )!;
  const declared = applyCustomizationPatches(design as never, [
    CustomizationPatchSchema.parse({
      kind: 'declareRecordCopy',
      entity,
      name: `Another ${noun}`,
      along: offer.parts
        .map(({ value }) => value)
        .filter((value) => !value.includes('item_alias')),
      starts: 'asTheyWere',
      ...(entity === ITEM && { asksField: item('sku') }),
    }),
  ]);
  assert.ok(declared.status === 'applied', JSON.stringify(declared));
  const page = entity.replace('entity.', 'surface.') + '_detail';
  const option = allPopupOptions(
    declared.authored as unknown as LayoutDefinition,
  ).find(
    ({ engine, surface }): boolean =>
      engine?.kind === 'copyRecord' && surface === page,
  ) as PopupOption;
  assert.ok(option, `no copy on ${page}`);
  const button = applyCustomizationPatches(declared.authored, [
    CustomizationPatchSchema.parse(
      popupCommand([option], {
        option: popupOptionId(option),
        label: `Another ${noun}`,
        yes: `Yes, another ${noun}`,
        inputs: option.fields.map(({ id }) =>
          id.endsWith(':ask.copy')
            ? { binding: id, source: 'constant', value: `Another ${noun}` }
            : { binding: id, source: 'entry' },
        ),
      }),
    ),
  ]);
  assert.ok(button.status === 'applied', JSON.stringify(button));
  return button.authored as Json;
};

export const doorsDesign = (): Json => {
  const whole = kiteDesign([
    {
      kind: 'addRecordType',
      label: 'Nudge',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    takesFile(ITEM),
    takesFile(STAND),
  ]);
  return {
    ...copyButton(copyButton(whole, ITEM, 'item'), STAND, 'stand'),
    package: whole.package,
  };
};

/** The unit of an item, with the units of the lines that follow it. */
export const UNITS = kitePart('Units', {
  boxes: () =>
    [
      'item_base_unit',
      'inventory_transaction_line_unit_id',
      'stock_count_line_unit_id',
    ].map((name) => ({ fieldId: `${N}field.${name}`, fill: fixed('piece') })),
});
export const BATCHES = kitePart('Batches', {
  choices: (design) => [
    {
      fieldId: item('tracking'),
      optionId: answerOf(design as Json, item('tracking'), 'By batch'),
    },
  ],
});
/** Of the stand: a box without a filler and one with it, an answer, a link. */
export const TIPS = kitePart('Tips', {
  boxes: () => [
    { fieldId: box('care') },
    { fieldId: box('dry'), fill: fixed(true) },
    { relationId: LINK },
  ],
});
export const GALES = kitePart('Gales', {
  choices: (design) => [
    {
      fieldId: box('wind'),
      optionId: answerOf(design as Json, box('wind'), 'Gale'),
    },
  ],
});
export const ALL = [UNITS, BATCHES, TIPS, GALES] as const;

/** Whole, then with the four parts away, then whole again as our next version. */
export function threeReleases(design: Json) {
  const bindings = customPermissionBindings(design);
  const whole = rentalApplication(design as never, bindings);
  const away = nextPlatformRelease(whole, without(design, ...ALL), bindings);
  const back = nextPlatformRelease(
    away,
    { ...design, package: { ...(design.package as Json), version: '1.0.1' } },
    bindings,
  );
  return { whole, away, back };
}
/** The company whose parts were away from the start. */
export const awayFromTheStart = (design: Json, parts = [TIPS, GALES]) =>
  rentalApplication(
    without(design, ...parts) as never,
    customPermissionBindings(design),
  );

/** As the program goes live with a new release, on the same database. */
export const goLiveOn =
  (
    pool: {
      readonly options: {
        readonly user?: string | undefined;
        readonly host?: string | undefined;
        readonly port?: number | undefined;
        readonly database?: string | undefined;
      };
    },
    tenantSlug = 'order-entry',
  ) =>
  async (release: unknown): Promise<void> => {
    const { user, host, port, database } = pool.options;
    // Twice: the second time it only opens what is stored.
    for (let time = 0; time < 2; time += 1) {
      const next = await openComposedApplicationRuntime({
        compiledApplication: release,
        databaseUrl: `postgresql://${user!}@${host!}:${String(port)}/${database!}`,
        tenantSlug,
      });
      const { customizationUpgrade: why } = next;
      await next.close();
      // A start that cannot go on serves what was there, and says so.
      assert.equal(why, null, JSON.stringify(why));
    }
  };

/**
 * Goes live with parts away though records hold something else under them. The
 * count of slice 3 refuses that switch, which is asserted first. What each door
 * does with such a record is a wall of its own, so for this one switch the count
 * is made to see nothing, and is put back as it was.
 */
export const goLiveOverOlder =
  (pool: Parameters<typeof goLiveOn>[0] & Pick<Pool, 'query'>) =>
  async (release: unknown): Promise<void> => {
    const live = async () =>
      (
        await pool.query<{ release_id: string }>(
          'SELECT release_id::text FROM platform.active_release_pointers',
        )
      ).rows;
    const counts = async () =>
      (
        await pool.query<{ text: string }>(
          `SELECT pg_get_functiondef('north_star_internal.part_boxes_held(uuid,jsonb)'::regprocedure) AS text`,
        )
      ).rows[0]!.text;
    const before = await live();
    await assert.rejects(
      goLiveOn(pool)(release),
      /CUSTOMIZE_UPGRADE_FAILED/u,
      'a part went away over values that differ',
    );
    assert.deepEqual(await live(), before);
    const held = await counts();
    await pool.query(
      `CREATE OR REPLACE FUNCTION north_star_internal.part_boxes_held(released uuid, asked jsonb)
       RETURNS TABLE(box text, many bigint, few uuid[])
       LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
         SELECT one->>'box', 0::bigint, '{}'::uuid[] FROM jsonb_array_elements(asked) one $$`,
    );
    try {
      await goLiveOn(pool)(release);
    } finally {
      await pool.query(held);
    }
    assert.equal(await counts(), held);
    assert.notDeepEqual(await live(), before);
  };
