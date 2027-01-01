/**
 * KIND-2: bills for lantern oil whose lines say for which lighthouse they are, and
 * which pier of the company bears them. No code names these types.
 */
import type { Row } from './company-rule-fixture.js';
import { designOf, entity, link, relation, type } from './config-made-up.js';
import {
  kindOfAccount,
  oilPapers,
  wickPapers,
  withRightsOnly,
} from './config-papers.js';

/** `sure`: every line names a lighthouse; `kinds`: what a line may be booked as,
 * where it says so itself. */
export const markedPapers = ({
  sure = false,
  kinds,
  invoice = false,
}: {
  sure?: boolean;
  kinds?: readonly string[];
  invoice?: boolean;
} = {}): readonly unknown[] => [
  type('Lighthouse'),
  type('Pier'),
  { kind: 'declareJournalCostObject', entityId: entity('lighthouse') },
  ...(invoice ? wickPapers() : oilPapers()).flatMap((one) => {
    const paper = invoice ? 'wick_bills' : 'oil_bills';
    const patch = one as Row;
    if (
      patch.kind !== 'declareOpenItemPosting' ||
      patch.entity !== entity(paper)
    )
      return [patch];
    return [
      link(`${paper}_lines`, 'Lighthouse', 'lighthouse', sure),
      link(`${paper}_lines`, 'Pier', 'pier'),
      link(paper, 'Pier', 'pier'),
      {
        ...patch,
        ...(kinds
          ? {
              defaultRoleId: kindOfAccount(kinds[0]!),
              allowedRoleIds: kinds.map(kindOfAccount),
              lineChoosesAccount: true,
            }
          : {}),
        costObjectLink: relation(`${paper}_lines_lighthouse`),
      },
      {
        ...{ kind: 'declareResultMark', entity: entity('pier'), name: 'Pier' },
        sources: [relation(`${paper}_lines_pier`), relation(`${paper}_pier`)],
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
