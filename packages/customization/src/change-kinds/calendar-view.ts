import { calendarDigest } from '@north-star/canonical-model';
import { z } from 'zod';
import { addCalendarViewRevision } from '../apply/calendar.js';
import {
  CalendarChoicesSchema,
  calendarTargets,
  draftCalendarRevision,
} from '../calendar-revision.js';
import { defineChangeKind } from './descriptor.js';
import { draftId, draftName } from './draft-ids.js';

/** CHANGE-KIND-SCAFFOLD-1: a calendar view of a list (ADR-0086). */
export const calendarView = defineChangeKind({
  kind: 'addCalendarViewRevision',
  upgrade: true,
  takenOff: {
    holds: 'nothing',
    seal: (patch) => ({ ...patch, resultDigest: calendarDigest(patch.body) }),
  },
  boardRevision: true,
  refusal: {
    code: 'CUSTOMIZE_CALENDAR_CONFLICT',
    repairable: true,
    rules: [
      'Choose a listed date or compatible endpoints, an axis zone and up to three facts.',
    ],
  },
  targets: {
    key: 'calendars',
    offers: (definition) =>
      calendarTargets(
        definition as unknown as Parameters<typeof calendarTargets>[0],
      ),
  },
  apply: (authored, patch, { previous, board }) =>
    addCalendarViewRevision(authored, patch, previous, board),
  drafter: {
    input: z.strictObject({
      kind: z.literal('addCalendarViewRevision'),
      label: draftName,
      surface: draftId.optional(),
      entity: draftId.optional(),
      choices: CalendarChoicesSchema,
    }),
    guidance:
      'Show a record collection by a date or time. Choose its List or a newly created entity, one start field, optionally a compatible end and convention, the axis zone and up to three facts.',
    selection: true,
    toMembers: ({ req, local }) => {
      const t = local().calendars?.find((t) =>
        req.surface
          ? t.frame.listSurfaceId === req.surface
          : t.frame.entityId === req.entity,
      );
      if (!t || typeof req.label !== 'string')
        throw new Error('Choose a Calendar collection and view name.');
      return [
        draftCalendarRevision(
          t,
          req.label,
          CalendarChoicesSchema.parse(req.choices),
        ),
      ];
    },
  },
  builder: { reviewLabel: () => 'Calendar view revision' },
});
