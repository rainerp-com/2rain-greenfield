/**
 * CODE-ROOM-1 (design read, 1): the check of what a company wrote, by a process
 * that may hold a login. The compiler runs in a room where nothing of the
 * company runs, and its program is the one that is stored. Every example and
 * every replay then goes through the ordinary run and the ordinary step, each in
 * a room of its own, with that very program. The caller works out the verdict,
 * the journal and the coverage: no room is ever asked whether it passed.
 *
 * A process without logins (the local demo) keeps its forked child.
 */
import { z } from 'zod';

import type {
  LogicBlockDefinition,
  LogicBlockExample,
} from '@north-star/canonical-model';

import { SandboxFailure } from '../../customization/src/sandbox.js';
import {
  CompanyCodeNoRoom,
  type CompanyCodeCompile,
  type CompanyCodePlace,
  type RoomAsker,
} from './company-code-place.js';
import {
  evaluateCompiledLogicBlock,
  type LogicBlockEvaluation,
} from './logic-block-runtime.js';

/** One check may wait this long for all its places together. */
const PATIENCE_MS = 20_000;
export const checkAsker = (company: string | undefined): RoomAsker => ({
  ...(company === undefined ? {} : { company }),
  rank: 'background',
  patience: { leftMs: PATIENCE_MS },
});

const Refused = z.strictObject({
  refused: z.string().max(8192),
  /** A rule of ours that the code breaks; else the compiler itself failed. */
  byRule: z.boolean(),
  removedAction: z.boolean(),
});
export type RefusedCompile = z.infer<typeof Refused>;

export async function compileInRoom<T>(
  place: Exclude<CompanyCodePlace, 'here'>,
  asker: RoomAsker,
  ask: CompanyCodeCompile,
  wallMs: number,
  answer: z.ZodType<T>,
): Promise<T | RefusedCompile> {
  if (place === 'nowhere') throw new CompanyCodeNoRoom();
  const said = await place.compile(asker, ask, wallMs);
  const it = ask.what === 'workflow' ? 'The workflow draft' : 'The calculation';
  if (said.kind !== 'outcome')
    throw said.kind === 'time-limit'
      ? new SandboxFailure(
          'SANDBOX_TIMED_OUT',
          ask.what === 'workflow'
            ? 'The workflow draft took too long to verify.'
            : 'The calculation took too long to check.',
        )
      : new SandboxFailure(
          'SANDBOX_CRASHED',
          `${it} could not be read by the compiler.`,
        );
  try {
    return z.union([answer, Refused]).parse(JSON.parse(said.outcome));
  } catch (error) {
    throw new SandboxFailure(
      'SANDBOX_PROTOCOL_INVALID',
      `${it} could not be checked: ${error instanceof Error ? error.name : 'no answer'}.`,
    );
  }
}

/** What one example gave, or that no room was free, which is no verdict. */
export async function runExample(
  block: LogicBlockDefinition,
  executable: string,
  example: LogicBlockExample,
  asker: RoomAsker,
): Promise<LogicBlockEvaluation> {
  const evaluation = await evaluateCompiledLogicBlock(
    block,
    executable,
    example.input,
    asker,
  );
  if (
    evaluation.status === 'refused' &&
    evaluation.code === 'LOGIC_BLOCK_NO_ROOM'
  )
    throw new CompanyCodeNoRoom();
  return evaluation;
}
