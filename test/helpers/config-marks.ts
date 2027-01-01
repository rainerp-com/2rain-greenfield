/**
 * KIND-2: bills for lantern oil whose lines say for which lighthouse they are, and
 * which pier of the company bears them. No code names these types.
 */
import type { Row } from './company-rule-fixture.js';
import { designOf, entity, link, relation, type } from './config-made-up.js';
import { kindOfAccount, oilPapers, withRightsOnly } from './config-papers.js';

/** `sure`: every line names a lighthouse; `kinds`: what a line may be booked as,
 * where it says so itself. */
export const markedPapers = ({
  sure = false,
  kinds,
}: { sure?: boolean; kinds?: readonly string[] } = {}): readonly unknown[] => [
  type('Lighthouse'),
  type('Pier'),
  { kind: 'declareJournalCostObject', entityId: entity('lighthouse') },
  ...oilPapers().flatMap((one) => {
    const patch = one as Row;
    if (
      patch.kind !== 'declareOpenItemPosting' ||
      patch.entity !== entity('oil_bills')
    )
      return [patch];
    return [
      link('oil_bills_lines', 'Lighthouse', 'lighthouse', sure),
      link('oil_bills_lines', 'Pier', 'pier'),
      link('oil_bills', 'Pier', 'pier'),
      {
        ...patch,
        ...(kinds
          ? {
              defaultRoleId: kindOfAccount(kinds[0]!),
              allowedRoleIds: kinds.map(kindOfAccount),
              lineChoosesAccount: true,
            }
          : {}),
        costObjectLink: relation('oil_bills_lines_lighthouse'),
      },
      {
        ...{ kind: 'declareResultMark', entity: entity('pier'), name: 'Pier' },
        sources: [relation('oil_bills_lines_pier'), relation('oil_bills_pier')],
      },
    ];
  }),
];
/** Somebody who may issue these bills with what the check says it takes, and one who
 * may not read the lighthouse. */
export const markedClerks = (rights: readonly string[]): Row =>
  designOf([
    ...markedPapers({ sure: true }),
    withRightsOnly('clerk', 'clerk', rights),
    withRightsOnly(
      'nohouse',
      'no house',
      rights.filter((one) => !one.endsWith('lighthouse_read')),
    ),
  ]);
export const marked = (more: Parameters<typeof markedPapers>[0] = {}): Row =>
  designOf(markedPapers(more));
