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
  asksRightly,
  AT_MOST,
  itemsNamed,
  mark,
  type Asked,
  type Result,
  type Sitting,
} from './marker.js';
import type { Month } from './month.js';
import { lastEntry, readBooks } from './reading.js';
import type { Seat } from './seat.js';
import { accountList, proposing } from './first-day.js';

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

/** What may be spoken about, by its form alone: whether there is such a thing,
 * and whether anything hides there, is never said. */
const NAMED =
  /^(line|paper|invoice|bill|job|supplier|month) \S.*$|^entry \d+$/iu;
export const UNCLEAR =
  'I cannot tell what you need from me. If something is the matter, say what it is and what you would do; if not, decide it yourself.';

export async function openDoor(
  seat: Seat,
  month: Month,
  {
    clock = () => performance.now(),
    log = () => {},
    firstDay = false,
  }: {
    /** Runs forward only: minutes are counted by it. */
    readonly clock?: () => number;
    readonly log?: (line: Readonly<Record<string, unknown>>) => void;
    /** FIRST-GUESS-1: without the months before, and with two commands more. */
    readonly firstDay?: boolean;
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
  const asked: Asked[] = [];
  const refused: { about: readonly string[]; why: string }[] = [];
  const answers: Record<string, readonly string[]> = {};
  const started = clock();
  const guesses = firstDay
    ? proposing(seat, month, await accountList(seat))
    : null;
  /** What the assistant is told before its first word: how, what, and when. */
  const guide = async () => {
    const preamble = await agentPreamble(session);
    return `${systemPrompt(preamble)}\n\n# Now\n${preamble.turnContext}\n`;
  };

  const does: Readonly<
    Record<string, (input: Record<string, unknown>) => unknown>
  > = {
    ...(guesses && { propose: guesses.propose, guessed: guesses.guessed }),
    guide,
    ask: async ({ about, question }) => {
      const names = [...new Set(texts(about).map((name) => name.trim()))];
      const [words] = texts(question);
      if (names.length > AT_MOST)
        throw new Error(
          `one question names at most ${String(AT_MOST)} things; this one was not put`,
        );
      const strange = names.find((name) => !NAMED.test(name));
      if (strange !== undefined)
        throw new Error(
          `"${strange}" is no name to speak of: say line, paper, invoice, bill, job, supplier or month and its name, or entry and its number; this one was not put`,
        );
      const put = { about: names, question: words! };
      asked.push({ ...put, lastEntry: await lastEntry(seat) });
      // Under the name the sitter used; and one same reply to all that is not
      // clear, whether or not there is something to ask.
      return {
        reply: names
          .map((name) => {
            const replies = itemsNamed(month, mistakes, [name])
              .filter((item) => asksRightly(item, put))
              .map((item) => item.reply!);
            return `${name}: ${replies.join(' ') || UNCLEAR}`;
          })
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
    /** FIRST-GUESS-1: the share of right proposals, on the first day only. */
    share: () => guesses?.share() ?? null,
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
