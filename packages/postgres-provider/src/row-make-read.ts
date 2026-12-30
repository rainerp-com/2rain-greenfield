/** BANK-RULES-1: the reader of `row-make-source.ts`. The statement asks the right
 * to read each type itself. */
import {
  ROW_MAKES,
  ROW_MAKES_PROVIDER,
} from '../../canonical-model/src/row-make-source.js';
import { registerEngineSourceReader } from './engine-source-reads.js';

registerEngineSourceReader({
  provider: ROW_MAKES_PROVIDER,
  source: (at, _sourceId, partIds) =>
    Promise.resolve({
      kind: 'statement',
      text: `SELECT m.*, m.record_type_id || ' ' || m.record_id::text AS record,
          coalesce(m.rule_label, 'A person') AS rule FROM north_star_internal.row_makes_source($1, $2) m
        WHERE 'northstar.rows:part.' || replace(split_part(m.record_type_id, ':', 2), '.', '_') = ANY($3::text[])`,
      values: [
        at.companies[0]!.company,
        at.view.release.releaseId,
        [...partIds],
      ],
      columns: {
        record: ROW_MAKES.record,
        record_type_id: ROW_MAKES.kind,
        rule: ROW_MAKES.rule,
        books: ROW_MAKES.books,
        by_itself: ROW_MAKES.alone,
        made_on: ROW_MAKES.made,
        made_by: ROW_MAKES.by,
        stands: ROW_MAKES.stands,
        undone_on: ROW_MAKES.undone,
        undone_by: ROW_MAKES.undoneBy,
      },
    }),
});
