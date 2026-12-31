import {
  AI_CHATS_SOURCE,
  AI_TALK_SOURCE,
  AI_TASKS_SOURCE,
} from './ai-chats-source.js';

/**
 * CHAT-BLOCK-1: what stands in the place at the right of every page while its
 * company has arranged nothing there. Data alone, as `record-part-defaults.ts`
 * is for a record page: the parts by their source, in the order they stand, and
 * the words of the place. The place itself (`side-place.ts`) names no source.
 */
export interface SidePlaceParts {
  readonly label: string;
  readonly close: string;
  readonly resize: string;
  readonly parts: readonly {
    readonly source: string;
    readonly title: string;
  }[];
  /** With whom, where the door knows several: the list it is asked for. */
  readonly who?: {
    readonly label: string;
    readonly own: string;
    readonly list: string;
    readonly suffix: string;
  };
}
export const DEFAULT_SIDE_PLACE: SidePlaceParts = {
  label: 'Assistant',
  close: 'Close the assistant',
  resize: 'Resize assistant',
  parts: [
    { source: AI_CHATS_SOURCE, title: 'Chats' },
    { source: AI_TALK_SOURCE, title: 'This chat' },
    { source: AI_TASKS_SOURCE, title: 'Tasks' },
  ],
  who: {
    label: 'Who does the work',
    own: 'Assistant (as you)',
    list: 'employees',
    suffix: ' (AI employee)',
  },
};
