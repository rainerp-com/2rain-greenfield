/**
 * CLOCK-FIX-1: the job and its tasks of line-host-fixture.ts, with the stages
 * at which a clock may start: on a job only while it is Open; on a task only
 * while the task is To do or Doing and its job is Open.
 */
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  applied,
  JOB,
  JOB_ID,
  lineHostChain,
  patch,
  TASK,
  TASK_ID,
} from './line-host-fixture.js';
import { readApp } from './time-totals-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const stageOf = (type: string, stage: string) =>
  `${NS}:state.${type}_${stage}`;
export const clockStages = (
  entity: string,
  of: string,
  states: readonly string[],
) => patch({ kind: 'declareClockStages', entity, of, states });

/** What a task needs before its own stages can decide: an end of its own. */
export const TASK_DONE = patch({
  kind: 'extendLifecycle',
  entity: TASK_ID,
  states: [{ label: 'Done' }],
  transitions: [
    { label: 'Finish task', from: 'Doing', to: 'Done' },
    { label: 'Skip task', from: 'To do', to: 'Done' },
  ],
});
export const CLOCK_STAGES = [
  TASK_DONE,
  clockStages(JOB_ID, JOB_ID, [stageOf(JOB, 'open')]),
  clockStages(TASK_ID, TASK_ID, [
    stageOf(TASK, 'to_do'),
    stageOf(TASK, 'doing'),
  ]),
  clockStages(TASK_ID, JOB_ID, [stageOf(JOB, 'open')]),
];

export function clockStagesAuthored(base: Row = readApp()): Row {
  const authored = applied(base, [...lineHostChain(base), ...CLOCK_STAGES]);
  authored.package = base.package;
  return authored;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
export function clockStagesRelease() {
  if (!fixture) {
    const authored = clockStagesAuthored();
    fixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled') as Row,
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
