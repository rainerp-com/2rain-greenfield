import {
  registerEngineSourceProvider,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { active, recordGetOf, rows } from './record-fact.js';
import { isCompanyEntity } from './role-choices.js';
import {
  STANDING_GROUPS,
  TALK_ENTRIES,
  type SourceForm,
} from './source-forms.js';

/**
 * CHAT-BLOCK-1: the chats of the AI as others may list and show them: what each
 * person's chats do now, what was said in one, and the tasks they share. Rows
 * are the person's OWN (`rows: 'mine'`): whose page or design it is changes
 * nothing about that. They are live, so they are read through their own door
 * (`assistant-endpoint.ts`), which takes the person from the session.
 */
const P = 'northstar.aichats';
export const AI_CHATS_PROVIDER = P;
export const AI_CHATS_SOURCE = `${P}:source.chats`;
export const AI_TALK_SOURCE = `${P}:source.talk`;
export const AI_TASKS_SOURCE = `${P}:source.tasks`;
export const AI_CHATS = {
  name: `${P}:column.name`,
  group: `${P}:column.stands`,
  says: `${P}:column.now`,
  since: `${P}:column.since`,
  chat: `${P}:column.chat`,
  by: `${P}:column.who`,
  when: `${P}:column.when`,
  words: `${P}:column.words`,
  entry: `${P}:column.kind`,
  title: `${P}:column.task`,
  note: `${P}:column.note`,
  state: `${P}:column.state`,
} as const;
/** The forms of the three, for whoever serves them. */
export const AI_CHAT_FORMS: ReadonlyMap<string, SourceForm> = new Map<
  string,
  SourceForm
>([
  [
    AI_CHATS_SOURCE,
    {
      kind: 'standing',
      name: { columnId: AI_CHATS.name },
      group: { columnId: AI_CHATS.group },
      says: { columnId: AI_CHATS.says },
      since: { columnId: AI_CHATS.since },
      opens: AI_TALK_SOURCE,
      called: ['chat', 'chats'],
      takes: ['stop', 'stopAll'],
    },
  ],
  [
    AI_TALK_SOURCE,
    {
      kind: 'talk',
      of: { columnId: AI_CHATS.chat },
      by: { columnId: AI_CHATS.by },
      when: { columnId: AI_CHATS.when },
      words: { columnId: AI_CHATS.words },
      entry: { columnId: AI_CHATS.entry },
      box: {
        label: 'Ask the assistant',
        hint: 'Ask or tell the assistant…',
        empty:
          'Write what you want done. It goes on when you close this, or open another chat beside it.',
      },
      takes: ['say', 'answer', 'undoLast', 'name'],
    },
  ],
  [
    AI_TASKS_SOURCE,
    {
      kind: 'ticks',
      title: { columnId: AI_CHATS.title },
      state: { columnId: AI_CHATS.state },
      note: { columnId: AI_CHATS.note },
      takes: ['add', 'tick', 'drop', 'reorder'],
    },
  ],
]);
const TASK_STATES = [
  ['open', 'Open'],
  ['taken', 'A chat works on it'],
  ['done', 'Done'],
  ['dropped', 'Dropped'],
] as const;

registerEngineSourceProvider({
  provider: P,
  formed: true,
  sources: (revision) => {
    const queryIds = rows(revision, 'entities')
      .filter(active)
      .map(({ entityId }) => String(entityId))
      .filter(isCompanyEntity)
      .flatMap((entityId) => {
        const read = recordGetOf(revision, entityId);
        return read ? [String(read.queryId)] : [];
      });
    if (!queryIds.length) return [];
    const mine = (
      sourceId: string,
      label: string,
    ): Pick<
      EngineSourceDeclaration,
      | 'sourceId'
      | 'label'
      | 'rows'
      | 'judged'
      | 'companies'
      | 'speaksOf'
      | 'parts'
      | 'limits'
      | 'ofOneRecord'
    > => ({
      sourceId,
      label,
      rows: 'mine',
      judged: true,
      // A list takes its company from the query of a list, and a person's own
      // chats have none: they stand in a part of a page and in no list.
      ofOneRecord: true,
      companies: 'one',
      speaksOf: 'now',
      parts: [
        {
          partId: sourceId.replace(':source.', ':part.'),
          label,
          rests: { queryIds, fieldIds: [] },
        },
      ],
      limits: { rows: 200 },
    });
    return [
      {
        ...mine(AI_CHATS_SOURCE, 'My chats with the AI'),
        row: 'One chat of the person who looks, with what it does now.',
        explains:
          'Everybody sees only their own chats, also on a page that others open too. The newest 200 are there.',
        columns: [
          { columnId: AI_CHATS.name, label: 'Chat', value: { kind: 'text' } },
          {
            columnId: AI_CHATS.group,
            label: 'Stands',
            value: {
              kind: 'choice',
              options: STANDING_GROUPS.map(([optionId, label]) => ({
                optionId,
                label,
              })),
            },
          },
          { columnId: AI_CHATS.says, label: 'Now', value: { kind: 'text' } },
          {
            columnId: AI_CHATS.since,
            label: 'Last',
            value: { kind: 'instant' },
          },
        ],
        order: [{ columnId: AI_CHATS.since, direction: 'descending' }],
        form: AI_CHAT_FORMS.get(AI_CHATS_SOURCE)!,
      },
      {
        ...mine(AI_TALK_SOURCE, 'A chat with the AI'),
        row: 'One thing said or done in a chat of the person who looks.',
        explains:
          'Everybody talks in their own chats and sees nobody else’s, also on a page that others open too.',
        columns: [
          { columnId: AI_CHATS.chat, label: 'Chat', value: { kind: 'text' } },
          { columnId: AI_CHATS.by, label: 'Who', value: { kind: 'text' } },
          {
            columnId: AI_CHATS.when,
            label: 'When',
            value: { kind: 'instant' },
          },
          { columnId: AI_CHATS.words, label: 'Words', value: { kind: 'text' } },
          {
            columnId: AI_CHATS.entry,
            label: 'What it is',
            value: {
              kind: 'choice',
              options: TALK_ENTRIES.map((optionId) => ({
                optionId,
                label: optionId,
              })),
            },
          },
        ],
        narrowedBy: [AI_CHATS.chat],
        order: [{ columnId: AI_CHATS.when, direction: 'ascending' }],
        form: AI_CHAT_FORMS.get(AI_TALK_SOURCE)!,
      },
      {
        ...mine(AI_TASKS_SOURCE, 'My tasks with the AI'),
        row: 'One thing that the person who looks and their chats have to do.',
        explains:
          'One list for a person and all their chats in one company. Nobody else sees it.',
        columns: [
          { columnId: AI_CHATS.title, label: 'Task', value: { kind: 'text' } },
          {
            columnId: AI_CHATS.state,
            label: 'State',
            value: {
              kind: 'choice',
              options: TASK_STATES.map(([optionId, label]) => ({
                optionId,
                label,
              })),
            },
          },
          {
            columnId: AI_CHATS.note,
            label: 'Note',
            value: { kind: 'text' },
            empty: true,
          },
        ],
        order: [],
        form: AI_CHAT_FORMS.get(AI_TASKS_SOURCE)!,
      },
    ];
  },
});
