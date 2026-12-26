/** LOST-UNIT-1B: the design, compiled as an application's next release. */
import {
  linkableAction,
  stepTargetOf,
} from '../../packages/canonical-model/src/linked-step.js';
import { composeLost } from './lost-unit-design.js';
import { edgesRelease } from './booking-edges-release.js';

type Row = Record<string, unknown>;
export function compileLost() {
  const company = composeLost();
  const release = edgesRelease([], undefined, undefined, company);
  const lists: Record<string, (string | null | undefined)[]> = {};
  for (const machine of company.authored.stateMachines as Row[])
    for (const t of machine.transitions as Row[]) {
      const steps = (t.linkedSteps ?? []) as Row[];
      if (steps.length)
        lists[String(t.label)] = steps.map(
          (step) =>
            linkableAction(
              company.authored as never,
              String(step.operationId),
              String(
                stepTargetOf(
                  company.authored,
                  String((machine.entity as Row).targetId),
                  step,
                  steps as never,
                ),
              ),
              step,
            )?.kind,
        );
    }
  return { company, release, lists };
}
