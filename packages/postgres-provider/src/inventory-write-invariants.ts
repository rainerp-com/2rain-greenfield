import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { STOCK_TRACKING_SETTING } from '../../canonical-model/src/stock-tracking.js';
import {
  followedByCompanies,
  followedWord,
  FOLLOWED_QUESTION,
  trackingBox,
  type FollowedMode,
} from './item-followed.js';
import { thingMade } from './part-rows.js';
import type {
  HistoryDependentWriteInvariant,
  ModuleWriteInvariantProvider,
  StateDependentWriteInvariant,
} from './module-write-invariants.js';

const STOCK_COUNT_ENTITY_SUFFIX = ':entity.stock_count';

/**
 * Inventory owns this declaration. Once a stock count is counting, its
 * counting mode is fixed and only a stock count command leaves the state: an
 * ordinary edit cannot reset the header to draft to change the mode. The
 * generic record writer receives it only through product assembly and never
 * names Inventory, the stock count or its fields itself.
 */
export const STOCK_COUNT_COUNTING_INVARIANT = Object.freeze({
  providerId: 'stock-count.counting-mode-fixed',
  bind(storage: StorageTargetPayloadV1) {
    return Object.freeze(
      storage.entities
        .filter((entity) => entity.entityId.endsWith(STOCK_COUNT_ENTITY_SUFFIX))
        .map((entity): StateDependentWriteInvariant => {
          const namespace = entity.entityId.slice(
            0,
            -STOCK_COUNT_ENTITY_SUFFIX.length,
          );
          const state = `${namespace}:field.stock_count_state`;
          const mode = `${namespace}:field.stock_count_counting_mode`;
          return Object.freeze({
            entityId: entity.entityId,
            stateFieldId: state,
            guardedStateId: `${namespace}:option.stock_count_state_counting`,
            // Older count definitions do not have a mode.
            appliesToRecordsWithFieldId: mode,
            frozenFields: Object.freeze([
              Object.freeze({
                fieldId: mode,
                refusal: 'counting mode is fixed after Start counting',
              }),
              Object.freeze({
                fieldId: state,
                refusal: 'use a stock count command to leave counting',
              }),
            ]),
          });
        }),
    );
  },
} satisfies ModuleWriteInvariantProvider);

const ITEM_ENTITY_SUFFIX = ':entity.item';
/** The type of what lies in stock, in the application this type is of. */
export const stockedTypeBeside = (entityId: string): string =>
  `${entityId.split(':')[0]!}${ITEM_ENTITY_SUFFIX}`;
const MOVEMENT_ENTITY_SUFFIX = ':entity.inventory_movement';
const HOLD_ENTITY_SUFFIX = ':entity.reservation';

export const ITEM_TRACKING_SWITCH_OFF_REFUSAL = `Turn on "${STOCK_TRACKING_SETTING.label}" for a company before giving an item a lot or serial tracking mode.`;
export const ITEM_TRACKING_FIXED_REFUSAL =
  'Tracking cannot change once the item has stock movements, a live hold, or a line on a stock document or stock count.';

/** The supplied lines that move or count stock and link their item. */
const STOCK_LINE_ENTITY =
  /:entity\.(?:inventory_transaction_line|stock_count_line)$/u;

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

export interface ItemTrackingStorage {
  readonly item: StorageTargetPayloadV1['entities'][number];
  readonly fieldId: string;
  readonly means: (value: unknown) => FollowedMode;
  /**
   * Whether anything that fixes the item's mode names it: `SELECT ... AS used`
   * over $1, the item's record id. Each part stops at its first row.
   */
  readonly usedSql: string | null;
}

/** LOT-SERIAL-2: one reading of "has stock history", for the guard and the page. */
export function itemTrackingStorage(
  storage: StorageTargetPayloadV1,
): readonly ItemTrackingStorage[] {
  const movement = storage.entities.find((entity) =>
    entity.entityId.endsWith(MOVEMENT_ENTITY_SUFFIX),
  );
  const box = trackingBox(storage);
  // A release from before the tracking member has nothing to guard.
  return (box ? [box] : []).map(
    ({ item, fieldId, means }): ItemTrackingStorage => {
      const namespace = item.entityId.slice(0, -ITEM_ENTITY_SUFFIX.length);
      const column = (
        entity: (typeof storage.entities)[number],
        field: string,
      ) =>
        entity.columns.find((candidate) => candidate.canonicalFieldId === field)
          ?.physicalName;
      const movementItem =
        movement &&
        column(movement, `${namespace}:field.inventory_movement_item_id`);
      // A hold names its item as text, so no declared relation finds it.
      const hold = storage.entities.find((entity) =>
        entity.entityId.endsWith(HOLD_ENTITY_SUFFIX),
      );
      const holdItem =
        hold && column(hold, `${namespace}:field.reservation_item_id`);
      // Only lines that move or count stock: the supplied stock document's and
      // the count's, and each owner-built stock document's own item link. An
      // order, a quote, a bookable unit or a unit conversion that names the
      // item moves nothing, so it fixes nothing.
      const stockLinks = new Set(
        (storage.documentStock?.operations ?? []).flatMap(({ block }) =>
          block.effect === 'issue' || block.effect === 'receive'
            ? [block.roles.item]
            : [],
        ),
      );
      const referrers = storage.relations
        .filter(
          (relation) =>
            relation.targetEntityId === item.entityId &&
            relation.ownership === 'reference' &&
            (stockLinks.has(relation.relationId) ||
              STOCK_LINE_ENTITY.test(relation.sourceEntityId)),
        )
        .flatMap((relation) => {
          const source = storage.entities.find(
            (entity) => entity.entityId === relation.sourceEntityId,
          );
          return source
            ? [
                `SELECT FROM north_star_module.${quoted(source.physicalTableName)}
                  WHERE tenant_id = north_star_internal.trusted_tenant_id()
                    AND environment_id = north_star_internal.trusted_environment_id()
                    AND ${quoted(relation.relationColumn.physicalName)} = $1::uuid
                    AND ${quoted(source.archive.archivedAtColumn)} IS NULL`,
              ]
            : [];
        });
      const history = [
        ...(movement && movementItem
          ? [
              `SELECT FROM north_star_module.${quoted(movement.physicalTableName)}
                WHERE tenant_id = north_star_internal.trusted_tenant_id()
                  AND environment_id = north_star_internal.trusted_environment_id()
                  AND ${quoted(movementItem)} = $1::uuid`,
            ]
          : []),
        ...(hold && holdItem
          ? [
              `SELECT FROM north_star_module.${quoted(hold.physicalTableName)}
                WHERE tenant_id = north_star_internal.trusted_tenant_id()
                  AND environment_id = north_star_internal.trusted_environment_id()
                  AND lower(${quoted(holdItem)}::text) = lower($1::text)
                  AND ${quoted(hold.archive.archivedAtColumn)} IS NULL`,
            ]
          : []),
        ...referrers,
      ];
      return {
        item,
        fieldId,
        means,
        usedSql: history.length
          ? `SELECT ${history.map((query) => `EXISTS (${query})`).join(' OR ')} AS used`
          : null,
      };
    },
  );
}

/**
 * LOT-SERIAL-1 (ADR-0016 v2; review defect 1, orchestrator rulings a and d).
 * Inventory owns this declaration: an item's Tracking mode
 *
 *  - may be set to By batch or By unit only once a company of the environment
 *    has turned on "Track lots and serial numbers" (items are shared by every
 *    company; each company's postings still need their own switch);
 *  - cannot change at all once the item has any stock movement (and so any
 *    balance) in any company, a live hold, or a live line of a stock document or
 *    stock count that names it, the supplied ones and those an owner built. An
 *    order line is NOT checked: it moves nothing, and the slip that
 *    does is asked for the number then. A later packet may add a guarded
 *    conversion ("assign tracking numbers"); until then this refuses.
 *
 * Empty and "Not tracked" are one mode: an edit that spells an older item's
 * empty mode out changes nothing and is not refused.
 *
 * The item row is locked FOR UPDATE before the history is read, so a posting
 * (which takes the same row FOR NO KEY UPDATE) either committed before and is
 * seen, or waits for this edit and then reads the new mode -- and the kernel
 * refuses any posting whose item history and mode disagree.
 */
export const ITEM_TRACKING_FIXED_INVARIANT = Object.freeze({
  providerId: 'item.tracking-fixed-once-stocked',
  bind() {
    return Object.freeze([]);
  },
  bindHistory(storage: StorageTargetPayloadV1) {
    return Object.freeze(
      itemTrackingStorage(storage).map(
        ({ item, fieldId, means, usedSql }): HistoryDependentWriteInvariant =>
          Object.freeze({
            entityId: item.entityId,
            fieldId,
            meaning: means,
            async check(client, write) {
              if (means(write.value) !== 'none') {
                const open = await client.query<{ enabled: boolean }>(
                  'SELECT north_star_internal.stock_tracking_enabled_anywhere() AS enabled',
                );
                if (open.rows[0]?.enabled !== true)
                  return ITEM_TRACKING_SWITCH_OFF_REFUSAL;
              }
              if (write.prior === null) return null;
              // PARTS-2: it began or ended on a day somewhere, by the owner's yes.
              if (
                (
                  await followedByCompanies(client, storage, [write.recordId])
                ).some(({ firstDay }) => firstDay !== null)
              )
                return ITEM_TRACKING_FIXED_REFUSAL;
              if (usedSql === null) return null;
              await client.query(
                `SELECT 1 FROM north_star_module.${quoted(item.physicalTableName)}
                    WHERE tenant_id = north_star_internal.trusted_tenant_id()
                      AND environment_id = north_star_internal.trusted_environment_id()
                      AND ${quoted(item.recordIdentity.column)} = $1::uuid
                    FOR UPDATE`,
                [write.recordId],
              );
              const used = await client.query<{ used: boolean }>(usedSql, [
                write.recordId,
              ]);
              return used.rows[0]?.used === true
                ? ITEM_TRACKING_FIXED_REFUSAL
                : null;
            },
            // PARTS-2: the answer in the box becomes the row of the item in each
            // company that follows this way. An item that is only counted when
            // it is made has none.
            async written(client, write) {
              const mode = means(write.value);
              if (write.prior === null && mode === 'none') return;
              await thingMade(
                client,
                { entityId: item.entityId, recordId: write.recordId },
                FOLLOWED_QUESTION,
                followedWord(mode),
              );
            },
          } satisfies HistoryDependentWriteInvariant),
      ),
    );
  },
} satisfies ModuleWriteInvariantProvider);

export const INVENTORY_WRITE_INVARIANTS: readonly ModuleWriteInvariantProvider[] =
  Object.freeze([
    STOCK_COUNT_COUNTING_INVARIANT,
    ITEM_TRACKING_FIXED_INVARIANT,
  ]);
