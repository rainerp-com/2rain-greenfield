import type { Pool } from 'pg';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import { SUPPLIER_RETURN_CAPABILITY_ID } from './goods-receipt.js';
import {
  unstatedByReturn,
  type ProposedReturn,
  type UnstatedReturn,
} from './inventory-valuation-read-model.js';
import type {
  TaskInputReview,
  TaskReviewContext,
} from './stock-setup-review.js';

/** The sentence for one item the return leaves without a value. */
export function unstatedReturnSentence(
  name: string,
  { currency, leaving, held }: UnstatedReturn,
): string {
  const figures = currency
    ? `these goods leave at ${currency} ${leaving}, the cost they were received at, while the stock on hand is valued at ${currency} ${held}`
    : `${leaving} received without a cost go back, while only ${held} on hand are without a cost`;
  return `${name}: ${figures}. After this return the value of this item can no longer be stated: it reads "Unstated", and later stock slips of it get no cost.`;
}

/**
 * SUPPLIER-RETURN-1: the review before goods go back to the supplier. The
 * person types how many go back; the line is written as a minus, as a
 * correction or reversal is, so no list or total counts it as goods in. And
 * a return that would leave an item without a value says so, with both
 * figures, before it is confirmed. It never refuses for that.
 */
export function supplierReturnReview(
  pool: Pool,
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
) {
  const returns = (view: RequestRuntimeView, operationId: string) => {
    const payload = view.projections.operation.payload as {
      operations?: readonly {
        operationId?: unknown;
        effect?: { capability?: { targetId?: unknown } };
      }[];
    } | null;
    return (
      payload?.operations?.find((op) => op.operationId === operationId)?.effect
        ?.capability?.targetId === SUPPLIER_RETURN_CAPABILITY_ID
    );
  };
  const nameOf = async (
    view: RequestRuntimeView,
    ns: string,
    item: string,
  ): Promise<string> => {
    const read = await gateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${ns}:query.item_get`,
        arguments: { recordId: item, includeArchived: false },
      })
      .catch(() => null);
    const name = read?.records[0]?.values[`${ns}:field.item_name`];
    return typeof name === 'string' ? name : 'This product';
  };
  const notice = async (
    view: RequestRuntimeView,
    ns: string,
    company: string,
    lines: readonly ProposedReturn[],
  ): Promise<string | undefined> => {
    try {
      const found = await unstatedByReturn(
        pool,
        view,
        gateway as SemanticQueryGateway,
        ns,
        company,
        lines,
      );
      const sentences: string[] = [];
      for (const each of found)
        sentences.push(
          unstatedReturnSentence(await nameOf(view, ns, each.item), each),
        );
      return sentences.join(' ') || undefined;
    } catch (error) {
      return error instanceof SemanticQueryPolicyDeniedError
        ? 'You may not read stock values, so this page cannot say whether this return leaves a product without a value.'
        : 'Whether this return leaves a product without a value could not be checked just now.';
    }
  };
  return {
    suggestions: () => Promise.resolve(null),
    async review(
      view: RequestRuntimeView,
      action: {
        readonly steps: readonly {
          readonly operation: { readonly targetId: string };
          readonly bindings: readonly {
            readonly path: readonly string[];
            readonly value: {
              readonly source: string;
              readonly inputId?: string;
              readonly field?: string;
            };
          }[];
        }[];
      },
      _recordId: string,
      _inputs: Readonly<Record<string, string>>,
      context?: TaskReviewContext,
    ): Promise<TaskInputReview | null> {
      const post = action.steps.find((step) =>
        returns(view, step.operation.targetId),
      );
      if (!post) return null;
      const ns = post.operation.targetId.split(':')[0]!;
      const line = action.steps.find(
        (step) =>
          step.operation.targetId ===
          `${ns}:operation.goods_receipt_line_create`,
      );
      const bound = (local: string) =>
        line?.bindings.find(
          (binding) =>
            binding.path[0] === 'values' &&
            binding.path[1] === `${ns}:field.goods_receipt_line_${local}`,
        )?.value;
      const input = bound('quantity')?.inputId;
      if (!context?.company || !context.rows.length || !input)
        return {
          kind: 'refused',
          message: 'The lines to send back could not be reviewed. Try again.',
        };
      const rowInputs: Record<string, Record<string, string>> = {};
      const lines: ProposedReturn[] = [];
      for (const row of context.rows) {
        const value = (local: string) => {
          const field = bound(local)?.field;
          return field === undefined ? '' : String(row.values[field] ?? '');
        };
        const quantity = row.inputs[input] ?? '';
        rowInputs[row.rowId] = { [input]: `-${quantity}` };
        lines.push({
          item: value('item_id'),
          unit: value('unit_id'),
          movement: value('reversal_of_movement_id'),
          quantity,
        });
      }
      const said = await notice(view, ns, context.company, lines);
      return {
        kind: 'reviewed',
        inputs: {},
        shown: {},
        rowInputs,
        ...(said ? { notice: said } : {}),
      };
    },
    /** The same notice for a drafted return posted from its own page. */
    async operationNotice(
      view: RequestRuntimeView,
      operationId: string,
      recordId: string,
      company: string,
    ): Promise<string | undefined> {
      if (!returns(view, operationId)) return undefined;
      const ns = operationId.split(':')[0]!;
      const query = registeredSemanticQueryFromPinnedView(
        view,
        `${ns}:query.goods_receipt_line_list`,
      );
      const records: SemanticRecordDto[] = [];
      try {
        if (!query?.legalEntityScope) throw new Error('No receipt line list');
        let cursor: string | null = null;
        do {
          const page: ReturnType<
            typeof requireSharedListResult<SemanticRecordDto>
          > = requireSharedListResult(
            await gateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: query.queryId,
              arguments: {
                includeArchived: false,
                [query.legalEntityScope.operand.parameterId]: company,
                list: {
                  schemaVersion: SHARED_LIST_QUERY_VERSION,
                  cursor,
                  matchMode: 'substring',
                  pageSize: 100,
                  search: '',
                  sort: [],
                  relationLabels: [],
                  parentScope: {
                    relationId: `${ns}:relation.goods_receipt_line_receipt`,
                    recordId,
                  },
                },
              },
            }),
          );
          records.push(...page.records);
          cursor = page.listCoverage.nextCursor;
        } while (cursor !== null);
      } catch {
        return 'Whether this return leaves a product without a value could not be checked just now.';
      }
      const lines = records.flatMap(({ values }): ProposedReturn[] => {
        const value = (local: string) =>
          String(values[`${ns}:field.goods_receipt_line_${local}`] ?? '');
        const quantity = value('quantity');
        // Anything but a minus naming its movement is refused at the post.
        return quantity.startsWith('-') && value('reversal_of_movement_id')
          ? [
              {
                item: value('item_id'),
                unit: value('unit_id'),
                movement: value('reversal_of_movement_id'),
                quantity: quantity.slice(1),
              },
            ]
          : [];
      });
      return lines.length ? notice(view, ns, company, lines) : undefined;
    },
  };
}
