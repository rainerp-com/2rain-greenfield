/**
 * BILL-FIRST-1: the goods that a list of steps moves in stock, read before
 * anything is written: of a document the list makes, from the lines its goods
 * were copied from (`goodsSourceOf`); of one that is there, as its own button
 * reads it. The list takes their stock keys first, then locks whoever waits for
 * them or holds them with its other records, and plans their items.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { goodsSourceOf } from '../../canonical-model/src/goods-source.js';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredCapabilityOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { documentStockBinding, readDocumentStock } from './document-stock.js';
import {
  fulfillmentQuantity,
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import {
  generationsOf,
  type ListedStep,
  type StepLockRecord,
} from './step-locks.js';
import type { ScopedStockIdentityV1 } from './stock-serializer.js';
import { givingHosts, waitingHosts } from './waiting-stock.js';

export interface GoodsAt {
  readonly client: PoolClient;
  readonly storage: StorageTargetPayloadV1;
  readonly view: RequestRuntimeView;
  readonly context: TrustedRequestContext;
  readonly company: string;
  /** Reads as the module's own role. */
  readonly under: <T>(run: () => Promise<T>) => Promise<T>;
}
export interface MovedGoods {
  readonly item: string;
  readonly location: string;
  readonly quantity: bigint;
  /** They leave: back to who sent them. */
  readonly leaves: boolean;
}
/** Where the paper does not say how much: whoever waits is locked. */
const ALL_OF_THEM = fulfillmentQuantity('1000000000');

export async function goodsMoved(
  { client, storage, view, context, company, under }: GoodsAt,
  steps: readonly ListedStep[],
): Promise<readonly MovedGoods[]> {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const moved: MovedGoods[] = [];
  for (const { compiled, reviewed } of steps) {
    if (compiled.acts !== 'moveGoods') continue;
    const operation = catalog.find(
      ({ operationId }) => operationId === compiled.operationId,
    );
    if (operation?.effect.kind !== 'registeredCapabilityEffect') continue;
    const effect = (
      operation as { readonly documentPosting?: { readonly effect?: string } }
    ).documentPosting?.effect;
    const leaves = effect === 'sendBack';
    if (compiled.madeBy === undefined) {
      // What refuses it is said by its own step, in its own words.
      const image = await under(() =>
        readDocumentStock(
          client,
          context,
          documentStockBinding(
            storage,
            operation as RegisteredCapabilityOperationDefinition,
          ),
          company,
          reviewed.targetRecordId,
          false,
        ),
      ).catch((error: unknown) => {
        if (error instanceof InventoryPostingError) return null;
        throw error;
      });
      moved.push(
        ...(image?.lines ?? []).map((line) => ({
          item: line.itemId,
          location: line.locationId,
          quantity: fulfillmentQuantity(line.quantity),
          leaves,
        })),
      );
      continue;
    }
    const source = goodsSourceOf(
      {
        operations: catalog,
        documentGenerations: generationsOf(view),
        sourceOf: (id) =>
          storage.relations.find(({ relationId }) => relationId === id)
            ?.sourceEntityId,
      },
      steps.map((one) => one.compiled),
      compiled,
    );
    const from = steps.find(
      (one) => one.compiled.stepId === source?.makerStepId,
    )?.reviewed.targetRecordId;
    const parent = storage.relations.find(
      ({ relationId }) => relationId === source?.linesRelationId,
    );
    const lines = storage.entities.find(
      ({ entityId }) => entityId === parent?.sourceEntityId,
    );
    const header = storage.entities.find(
      ({ entityId }) => entityId === parent?.targetEntityId,
    );
    if (!source || !from || !parent || !lines || !header)
      throw new Error('The goods of this list come from nowhere');
    const column = ({ relationId, on }: typeof source.item) =>
      `${on === 'line' ? 'l' : 'h'}.${identifier(
        storage.relations.find((one) => one.relationId === relationId)!
          .relationColumn.physicalName,
      )}::text`;
    const quantity = lines.columns.find(
      ({ canonicalFieldId }) => canonicalFieldId === source.quantityFieldId,
    )?.physicalName;
    const { rows } = await under(() =>
      client.query<{
        item: string | null;
        location: string | null;
        quantity: string | null;
      }>(
        `SELECT ${column(source.item)} AS item, ${column(source.place)} AS location,
                ${quantity ? `l.${identifier(quantity)}::text` : 'NULL'} AS quantity
           FROM ${fulfillmentTable(lines)} l JOIN ${fulfillmentTable(header)} h
             ON (h.tenant_id,h.environment_id,h.record_id)=(l.tenant_id,l.environment_id,l.${identifier(parent.relationColumn.physicalName)})
          WHERE l.tenant_id=$1 AND l.environment_id=$2 AND h.record_id=$3 AND l.archived_at IS NULL`,
        [context.tenantId, context.environmentId, from],
      ),
    );
    for (const row of rows)
      if (row.item && row.location)
        moved.push({
          item: row.item,
          location: row.location,
          quantity: row.quantity
            ? fulfillmentQuantity(row.quantity)
            : ALL_OF_THEM,
          leaves,
        });
  }
  return moved;
}

export const goodsIdentities = (
  { tenantId, environmentId }: TrustedRequestContext,
  company: string,
  goods: readonly MovedGoods[],
): readonly ScopedStockIdentityV1[] =>
  goods.map(({ item, location }) => ({
    tenantId,
    environmentId,
    legalEntityId: company,
    itemId: item,
    locationId: location,
  }));

/** Whose lines wait for what comes in, and whose holds give way to what goes:
 * the posting locks them behind the books, so the list does before the plan. */
export async function goodsHosts(
  { client, storage, view, context, company }: GoodsAt,
  goods: readonly MovedGoods[],
): Promise<readonly StepLockRecord[]> {
  const comes = goods.filter(({ leaves }) => !leaves);
  const goes = goods.filter(({ leaves }) => leaves);
  return [
    ...(comes.length
      ? await waitingHosts(
          { client, target: storage, view, scope: context, company },
          comes,
        )
      : []),
    ...(goes.length
      ? await givingHosts(
          {
            client,
            target: storage,
            catalog: view.projections.operation.payload,
            scope: context,
            company,
          },
          goes,
        )
      : []),
  ];
}
