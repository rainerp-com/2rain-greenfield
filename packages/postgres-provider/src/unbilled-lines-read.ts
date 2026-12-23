import type { Pool } from 'pg';

import {
  DOCGEN_CAPABILITY,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import type { UnbilledLines } from '../../canonical-model/src/bill-stages.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { billKeyPrefix } from './docgen-bill.js';
import {
  cell,
  getOf,
  listOf,
  money,
  readLines,
  readRecord,
} from './record-invoiced-read.js';
import { withTrustedRequestRead } from './request-context.js';

/**
 * BILL-LINES-STAGE-1: what a button that bills a record's lines has not
 * drafted yet, for the confirmation of a move after which it no longer can.
 * The record, its lines and the bill are read under the signed-in person's own
 * rights; anything they may not read, or that this cannot work out, answers
 * `withheld`, never a smaller amount and never 0. It writes nothing. A line
 * source other than whole lines is `withheld` until its own reader joins here.
 */
export function unbilledLinesRead(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>,
) {
  return async (
    view: RequestRuntimeView,
    company: string,
    button: DocumentGenerationDeclaration,
    recordId: string,
  ): Promise<UnbilledLines> => {
    try {
      const { target, sourceEntityId } = button;
      if (target.kind !== 'bill' || target.lines.kind !== 'relation')
        return { status: 'withheld' };
      const { relationId, amountFieldId } = target.lines;
      const lineEntityId = relationId
        .replace(':relation.', ':entity.')
        .replace(/_parent$/u, '');
      for (const queryId of [
        getOf(sourceEntityId),
        listOf(lineEntityId),
        getOf(target.documentEntityId),
      ])
        if (
          (await queries.previewEligibility(view, queryId, company)) !==
          'eligible'
        )
          return { status: 'withheld' };
      const record = await readRecord(queries, view, company, {
        entityId: sourceEntityId,
        recordId,
      });
      if (!record) return { status: 'withheld' };
      const currency =
        'code' in target.currency
          ? target.currency.code
          : cell(record, target.currency.fieldId);
      const lines = await readLines(
        queries,
        view,
        company,
        lineEntityId,
        relationId,
        recordId,
      );
      const billed = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          new Set(
            (
              await client.query<{ line: string }>(
                `SELECT sources->0->>'recordId' AS line
                   FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)
                  WHERE NOT released`,
                [
                  DOCGEN_CAPABILITY,
                  company,
                  billKeyPrefix(button, target, recordId),
                ],
              )
            ).rows.map((row) => row.line),
          ),
      );
      // The press skips a blank or zero line and refuses a negative one.
      const open = lines
        .filter((line) => !billed.has(line.recordId))
        .map((line) => decimalUnits(cell(line, amountFieldId) ?? '0'))
        .filter((units) => units > 0n);
      if (!open.length) return { status: 'none' };
      if (currency === null) return { status: 'withheld' };
      return {
        status: 'open',
        amount: `${currency} ${money(
          open.reduce((sum, units) => sum + units, 0n),
          2,
        )}`,
      };
    } catch {
      return { status: 'withheld' };
    }
  };
}
