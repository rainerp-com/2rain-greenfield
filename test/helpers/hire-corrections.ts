/**
 * HIRE-CORRECT-1: the three buttons that put a hand-over or a return right, on
 * a hire of rate-hires.ts, pressed and read as a person does it.
 */
import assert from 'node:assert/strict';

import { type Hires, words } from './rate-hires.js';

const NS = 'northstar.app:';
type Hire = Awaited<ReturnType<Hires['hire']>>;
const TASK = {
  handOver: 'correct_hand_over',
  back: 'correct_return',
  never: 'never_happened',
} as const;

/** One of the three buttons. */
export async function put(
  on: Pick<Hire, 'post'>,
  task: keyof typeof TASK,
  when?: string,
  /** The record type and its role; the hires of the correction tests. */
  role = 'custom_hires_tools',
): Promise<{ shown: string; press: () => Promise<string> }> {
  const action = {
    compositionAction: `${NS}action.${role}_${TASK[task]}`,
  };
  const form = await on.post(action);
  const taskToken = /name="taskToken" value="([^"]+)"/u.exec(form.html)?.[1];
  assert.ok(taskToken, words(form.html).slice(-900));
  const review = await on.post({
    ...action,
    taskToken,
    taskStage: 'prepare',
    [`${NS}input.${role}_${TASK[task]}_reason`]: 'Recorded wrongly',
    ...(when && { bookingWhen: when }),
  });
  const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
    review.html,
  )?.[1];
  return {
    shown: words(review.html),
    press: async () => {
      assert.ok(preparedId, words(review.html).slice(-1500));
      return words(
        (
          await on.post({
            ...action,
            taskToken,
            preparedId,
            taskStage: 'confirm',
          })
        ).html,
      );
    },
  };
}
export const says = (text: string, ...all: readonly string[]) => {
  for (const one of all) assert.ok(text.includes(one), `${one}\n${text}`);
};
export const done = async (press: Promise<string>) =>
  assert.match(await press, /: done|Recorded|is done/u);
