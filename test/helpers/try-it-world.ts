/**
 * OUTSIDE-1-B1 on PostgreSQL: Zibbets, Vorpals that keep hours, Quillons that
 * nobody books, and Trips that take one, made up here and named by no code; a
 * third question no engine of ours has; and a page that asks them. Every name
 * and figure is invented.
 */
import type {
  EngineQuestionDeclaration,
  EngineSourceProvider,
} from '../../packages/canonical-model/src/engine-sources.js';
import type { EngineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  bookingRuleTargets,
  draftResourceBlock,
} from '../../packages/customization/src/booking-rules.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
} from '../../packages/customization/src/index.js';
import { freeQuestionId } from '../../packages/canonical-model/src/booking-free-question.js';
import { OFFICE, officeRole } from './first-page-fixture.js';
import {
  entity,
  field,
  permission,
  roleReadsRelease,
  TECHNICIAN,
} from './role-reads-fixture.js';

type Row = Record<string, unknown>;
export const ZIBBET = 'custom_zibbets';
export const VORPAL = 'custom_vorpals';
export const QUILLON = 'custom_quillons';
export const TRIP = 'custom_trips';
export const ASKS_PAGE = 'northstar.app:page.custom_counter';

/** One row, and with it the third question there is: whether a glint is warm.
 * What it must not say it says all the same, for a Quillon called Babbler. */
export const GLINT = 'example.glint:question.warm';
export const BABBLES = '4711 of Secret Customer Ltd';
export const glintAsked: unknown[] = [];
export const glint: EngineSourceProvider & EngineSourceReader = {
  provider: 'example.glint',
  questions: (revision): readonly EngineQuestionDeclaration[] =>
    (
      (revision as { entities?: readonly { entityId: string }[] }).entities ??
      []
    ).some(({ entityId }) => entityId === entity(QUILLON))
      ? [
          {
            questionId: GLINT,
            label: 'Is it warm',
            about: 'It is made up.',
            given: {
              once: [
                {
                  id: 'day',
                  label: 'Day',
                  type: 'day',
                  required: true,
                  starts: 'empty',
                },
              ],
              each: {
                id: 'glints',
                label: 'Glints',
                type: 'lines',
                most: 3,
                asks: [
                  {
                    id: 'which',
                    label: 'Quillon',
                    type: 'record',
                    ofType: entity(QUILLON),
                    required: true,
                    starts: 'empty',
                  },
                  {
                    id: 'sunny',
                    label: 'In the sun',
                    type: 'yesNo',
                    required: true,
                    starts: 'empty',
                  },
                ],
              },
            },
            rests: {
              queryIds: [],
              readQueryIds: [`northstar.app:query.${QUILLON}_get`],
              fieldIds: [],
            },
          },
        ]
      : [],
  answer: (_at, _question, asked) => {
    glintAsked.push(asked);
    return Promise.resolve({
      lines: asked.lines.map(({ sunny }) =>
        asked.once.day === '2027-01-01'
          ? (BABBLES as never)
          : sunny === 'yes'
            ? 'yes'
            : 'no',
      ),
    });
  },
};

const set = (patches: readonly unknown[]) => ({ kind: 'changeSet', patches });
const type = (label: string, more: readonly unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const books = (of: string, role: string) => (authored: Row) => {
  const resources = bookableResourceTargets(authored as never);
  const thing = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: entity(of) },
  } as never);
  return set([
    thing,
    draftBookingSlot(
      resources,
      bookingOwnerTargets(authored as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: entity(TRIP),
          resourceEntityId: entity(of),
          role,
          roleLabel: role,
          writePermission: permission(`${TRIP}_update`),
          fulfilment: 'scheduled',
        },
      } as never,
      [thing] as never,
    ),
  ]);
};
/** A Vorpal works from Monday to Friday, 8 to 17. */
const hours = (authored: Row) =>
  draftResourceBlock(bookingRuleTargets(authored as never), {
    kind: 'declareResourceBlock',
    resourceBlock: {
      action: 'declare',
      resourceEntity: entity(VORPAL),
      plan: { calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '17:00' } },
    },
  } as never);

export const SAID = {
  yes: 'Yes, it is yours',
  no: 'Sorry, not then',
  unsure: 'Ring the counter',
};
export const TYPES: readonly unknown[] = [
  set([type('Zibbets'), type('Vorpals'), type('Quillons'), type('Trips')]),
  books(ZIBBET, 'zibbet'),
  books(VORPAL, 'vorpal'),
  hours,
  officeRole,
];
export const asksPage = (more: Row = {}) => ({
  kind: 'declareFirstPage',
  title: 'Counter',
  roles: [OFFICE, TECHNICIAN],
  menu: 'top',
  asks: [
    {
      question: freeQuestionId(entity(ZIBBET)),
      title: 'Is a Zibbet free?',
      ...SAID,
      most: 2,
    },
    { question: freeQuestionId(entity(VORPAL)), ...SAID, most: 1 },
    { question: GLINT, ...SAID, most: 1 },
  ],
  parts: ['question 1', 'question 2', 'question 3'],
  ...more,
});
export const tryItRelease = (...more: readonly unknown[]) =>
  roleReadsRelease(...TYPES, asksPage(), ...more);
/** What a visitor may see one day, so that there are pages to open. */
export const forEveryone = {
  kind: 'declareOutsideView',
  entity: entity(ZIBBET),
  audience: 'everyone',
  title: 'Our Zibbets',
  onlyWhen: field(`${ZIBBET}_on_the_site`),
  fields: [field(`${ZIBBET}_name`)],
};
export const onTheSite = {
  kind: 'addField',
  entity: entity(ZIBBET),
  field: { label: 'On the site', type: 'yesNo' },
};
export { OFFICE, TECHNICIAN };
