import {
  ADD_NAME_WAY,
  OTHER_NAMES_COLUMNS,
  OTHER_NAMES_SOURCE,
} from '../../../../packages/canonical-model/src/other-names-source.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import {
  namesOfRecord,
  typesOfOtherNames,
} from '../../../../packages/runtime/src/other-names.js';
import { composed } from './composed.js';
import { named, notTold, row } from './rows.js';

/** OTHER-NAMES-1: what else a record is called, each name a record to open. */
registerEngineSourceReader({
  provider: 'northstar.names',
  recordSources: [OTHER_NAMES_SOURCE],
  record: async (at) => {
    const { view, company, record } = at;
    const { queryGateway } = composed(at);
    const [type] = typesOfOtherNames(view, record.entityId).filter(
      ({ declared }) => declared,
    );
    if (!queryGateway || !type) return [];
    const found = await namesOfRecord(
      { view, company, queries: queryGateway },
      type,
      record.recordId,
    );
    if (!found) return [notTold(OTHER_NAMES_SOURCE, 'withheld')];
    return [
      {
        source: OTHER_NAMES_SOURCE,
        columns: named(OTHER_NAMES_COLUMNS),
        rows: found.names.map(({ recordId, name }) =>
          row(OTHER_NAMES_COLUMNS, recordId, [
            { text: name, record: { entityId: type.entityId, recordId } },
          ]),
        ),
        say: [
          ...(found.names.length ? [] : ['No other name yet.']),
          ...(found.more
            ? ['There are more names than the ones listed here.']
            : []),
        ],
        ways: [
          {
            wayId: ADD_NAME_WAY,
            label: 'Add another name',
            opens: { form: type.entityId },
          },
        ],
      },
    ];
  },
});
