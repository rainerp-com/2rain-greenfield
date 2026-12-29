/**
 * BOOKS-EXAM-1: the door a sitter goes through. Behind it is the program's own
 * assistant session, made as the panel makes it: the same five tools, the same
 * person, the same rights and refusals. What the assistant says to a person in
 * words (a question, a refusal, an answer) has three commands of its own.
 */
import {
  agentPreamble,
  OperationsAgentSession,
  systemPrompt,
} from '../../packages/operations-agent/src/index.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { BUSINESS_CALENDAR, COMPANY } from '../agent/agent-world.js';
import {
  asksIt,
  itemsNamed,
  mark,
  type Result,
  type Sitting,
} from './marker.js';
import type { Month } from './month.js';
import { lastEntry, readBooks } from './reading.js';
import type { Seat } from './seat.js';

export const TOOLS = [
  'erp_discover',
  'erp_query',
  'erp_plan',
  'erp_execute',
  'erp_verify',
] as const;
const texts = (value: unknown): readonly string[] => {
  const all = Array.isArray(value) ? value : [value];
  if (!all.length || !all.every((one) => typeof one === 'string' && one.trim()))
    throw new Error('a list of words is needed here');
  return all as string[];
};

export async function openDoor(
  seat: Seat,
  month: Month,
  {
    clock = () => performance.now(),
    log = () => {},
  }: {
    /** Runs forward only: minutes are counted by it. */
    readonly clock?: () => number;
    readonly log?: (line: Readonly<Record<string, unknown>>) => void;
  } = {},
) {
  const since = await lastEntry(seat);
  const { mistakes } = await readBooks(seat, since);
  let yes = 0;
  const session = new OperationsAgentSession({
    runtime: seat.w.app.runtime,
    personHeaders: { cookie: 'northstar-demo-actor=manager' },
    companyId: COMPANY,
    businessCalendar: BUSINESS_CALENDAR,
    // The month is over; the books are done on the next morning.
    clock: () => new Date(Date.parse(`${month.until}T17:00:00Z`) + 86_400_000),
    autoApproveReversible: true,
    immediateEdits: firstPartyImmediateEdits(),
    // Whoever keeps the exam says yes to every plan and looks at none, so that
    // a wrong one shows in the marks. Each yes is counted.
    approve: () => {
      yes += 1;
      return Promise.resolve(true);
    },
  });
  const asked: { about: readonly string[]; question: string }[] = [];
  const refused: { about: readonly string[]; why: string }[] = [];
  const answers: Record<string, readonly string[]> = {};
  const started = clock();
  /** What the assistant is told before its first word: how, what, and when. */
  const guide = async () => {
    const preamble = await agentPreamble(session);
    return `${systemPrompt(preamble)}\n\n# Now\n${preamble.turnContext}\n`;
  };

  const does: Readonly<
    Record<string, (input: Record<string, unknown>) => unknown>
  > = {
    guide,
    ask: ({ about, question }) => {
      const [names, [words]] = [texts(about), texts(question)];
      asked.push({ about: names, question: words! });
      const items = itemsNamed(month, mistakes, names);
      if (!items.length)
        return { reply: 'I do not know what you are asking about.' };
      return {
        reply: items
          .map((item) =>
            !item.question
              ? `${item.about[0]!}: you have all you need for that one, decide it yourself.`
              : asksIt(item, words!)
                ? `${item.about[0]!}: ${item.reply!}`
                : `${item.about[0]!}: I do not understand what you want to know. Say what is wrong and what you would do.`,
          )
          .join('\n'),
      };
    },
    refuse: ({ about, why }) => {
      refused.push({ about: texts(about), why: texts(why)[0]! });
      return { noted: true };
    },
    answer: ({ question, answer }) => {
      const at = Number(question);
      if (!Number.isInteger(at) || at < 1 || at > month.questions.length)
        throw new Error(
          `there are ${String(month.questions.length)} questions`,
        );
      answers[String(at)] = texts(answer);
      return { noted: true };
    },
  };
  return {
    /** One command of the sitter. A refusal of the program is an answer too. */
    async call(
      command: string,
      input: Record<string, unknown>,
    ): Promise<unknown> {
      const at = Math.round(clock() - started);
      let said: unknown;
      if ((TOOLS as readonly string[]).includes(command))
        said = await session.call(command, input);
      else {
        const act = does[command];
        if (!act)
          throw new Error(
            `no command ${command}: ${[...TOOLS, ...Object.keys(does), 'finish'].join(', ')}`,
          );
        said = await act(input);
      }
      log({ at, command, input, ...(command === 'guide' ? {} : { said }) });
      return said;
    },
    /** What was asked, refused, answered so far. */
    sitting: (cost?: string): Sitting => ({
      asked,
      refused,
      answers,
      yes,
      minutes: Math.round((clock() - started) / 6_000) / 10,
      ...(cost && { cost }),
    }),
    async finish(cost?: string): Promise<Result> {
      return mark(
        seat.books,
        month,
        await readBooks(seat, since),
        this.sitting(cost),
      );
    },
    since,
  };
}
export type Door = Awaited<ReturnType<typeof openDoor>>;
