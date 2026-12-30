/**
 * CODE-ROOM-1: how a process with logins asks for a run. It sends the program,
 * its input and its limits, and a mark that only counts places; it hears one
 * answer and believes none of it: it is read as text, to a limit, against the
 * closed list of what an isolate can say. Whatever is wrong with the room itself
 * is "no room": nothing ran, and this process never runs the program instead.
 */
import { createHash } from 'node:crypto';
import { connect } from 'node:net';
import { isAbsolute } from 'node:path';

import { z } from 'zod';

import {
  CompanyCodeNoRoom,
  type CompanyCodeRoom,
  type LogicBlockLimits,
  type LogicBlockRun,
  type RoomAsker,
} from './company-code-place.js';
import {
  framed,
  hear,
  KeeperSays,
  MOST_ANSWERED_BYTES,
  ROOM_VERSION,
  type RoomAsk,
  type RoomHealth,
} from './code-room-wire.js';

/** Making a room, beginning, and the way there and back, beside its own time. */
const AROUND_MS = 17_000;
const MAXIMUM_CALL_BYTES = 16 * 1024;

const Said = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('done'), output: z.string() }),
  z.strictObject({
    kind: z.enum([
      'execution-failed',
      'invalid-output',
      'too-large',
      'cpu-limit',
    ]),
  }),
]);

/** A room's words about one program, or that it said nothing of the kind. */
export function saidOfRun(
  outcome: string,
  limits: Pick<LogicBlockLimits, 'outputBytes'>,
): LogicBlockRun {
  try {
    const run = Said.parse(JSON.parse(outcome));
    if (run.kind !== 'done') return run;
    if (Buffer.byteLength(run.output) > limits.outputBytes)
      return { kind: 'too-large' };
    JSON.parse(run.output);
    return run;
  } catch {
    return { kind: 'invalid-output' };
  }
}

type Question = RoomAsk extends infer One
  ? One extends RoomAsk
    ? Omit<One, 'version'>
    : never
  : never;
interface Heard {
  readonly says: KeeperSays;
  readonly text: string;
}

/** One question, one connection; null when no whole answer came. */
function ask(
  socketPath: string,
  question: Question,
  withinMs: number,
): Promise<Heard | null> {
  return new Promise((resolve) => {
    const socket = connect(socketPath);
    let says: KeeperSays | null = null;
    const settle = (answer: Heard | null) => {
      clearTimeout(clock);
      socket.destroy();
      resolve(answer);
    };
    const clock = setTimeout(() => settle(null), withinMs);
    socket.once('error', () => settle(null));
    socket.once('close', () => settle(null));
    hear(
      socket,
      () => MOST_ANSWERED_BYTES,
      (letter, body) => {
        try {
          if (says && letter === 'o')
            return settle({ says, text: body.toString('utf8') });
          if (says || letter !== 'k') return settle(null);
          says = KeeperSays.parse(JSON.parse(body.toString('utf8')));
          if (says.kind !== 'outcome') settle({ says, text: '' });
        } catch {
          settle(null);
        }
      },
      () => settle(null),
    );
    socket.write(
      framed('q', JSON.stringify({ version: ROOM_VERSION, ...question })),
    );
  });
}

/** The keeper's figures, or why there are none. */
export async function askCodeRoomHealth(
  socketPath: string,
): Promise<RoomHealth | 'no answer' | 'another version'> {
  const answer = await ask(socketPath, { kind: 'health' }, 5_000);
  return answer?.says.kind === 'health'
    ? answer.says.health
    : answer?.says.kind === 'other-version'
      ? 'another version'
      : 'no answer';
}

/** Only for counting places: the keeper never learns who it is. */
const mark = (company: string | undefined) =>
  createHash('sha256')
    .update(`code-room ${company ?? 'nobody named'}`)
    .digest('hex');

export function codeRoom(
  socketPath: string,
  report: (what: string) => void = () => undefined,
): CompanyCodeRoom {
  if (!isAbsolute(socketPath))
    throw new Error('CODE_ROOM_SOCKET must be an absolute path');
  const waitOf = ({ patience }: RoomAsker) =>
    Math.max(0, Math.min(30_000, Math.floor(patience.leftMs)));
  /** The answer, with what was waited taken off the asker's patience. */
  const asked = async (
    asker: RoomAsker,
    question: Question,
    wallMs: number,
  ): Promise<
    | { readonly kind: 'outcome'; readonly outcome: string }
    | { readonly kind: 'time-limit' | 'ended' }
    | null
  > => {
    const answer = await ask(
      socketPath,
      question,
      waitOf(asker) + wallMs + AROUND_MS,
    );
    if (!answer) {
      report('CODE_ROOM_NO_ANSWER');
      return null;
    }
    const { says, text } = answer;
    if ('waitedMs' in says) asker.patience.leftMs -= says.waitedMs;
    switch (says.kind) {
      case 'outcome':
        return { kind: 'outcome', outcome: text };
      case 'time-limit':
      case 'ended':
        return { kind: says.kind };
      case 'other-version':
        report('CODE_ROOM_OTHER_VERSION');
        return null;
      default:
        return null;
    }
  };
  const from = (asker: RoomAsker) => ({
    company: mark(asker.company),
    rank: asker.rank,
    waitMs: waitOf(asker),
  });
  return Object.freeze<CompanyCodeRoom>({
    async run(asker, program, input, limits) {
      if (Buffer.byteLength(input) > limits.inputBytes)
        throw new Error('Logic block input exceeds the byte limit');
      const answer = await asked(
        asker,
        {
          kind: 'run',
          ...from(asker),
          executable: program,
          input,
          instructionBudget: limits.instructionBudget,
          wallMs: limits.wallMs,
          heapBytes: limits.heapBytes,
          maximumOutputBytes: limits.outputBytes,
          maximumDepth: limits.depth,
        },
        limits.wallMs,
      );
      if (!answer) return { kind: 'no-room' };
      if (answer.kind === 'outcome') return saidOfRun(answer.outcome, limits);
      // A room that its program ended is the program's fault.
      return {
        kind: answer.kind === 'ended' ? 'execution-failed' : 'time-limit',
      };
    },
    async step(asker, step) {
      const answer = await asked(
        asker,
        {
          kind: 'step',
          ...from(asker),
          executable: step.executable,
          input: step.input,
          cpuMs: step.cpuMs,
          legacyWait: step.legacyWait,
          maximumCallBytes: MAXIMUM_CALL_BYTES,
          ...(step.traceMethods
            ? { traceMethods: [...step.traceMethods] }
            : {}),
        },
        500,
      );
      if (!answer) throw new CompanyCodeNoRoom();
      return answer;
    },
    async compile(asker, compile, wallMs) {
      const answer = await asked(
        asker,
        { kind: 'compile', ...from(asker), ask: compile, wallMs },
        wallMs,
      );
      if (!answer) throw new CompanyCodeNoRoom();
      return answer;
    },
  });
}
