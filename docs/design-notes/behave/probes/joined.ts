/** PROOF-READ section 1.7: the inside of an act (BEHAVE-1) stated as an act between blocks (CONFIG-1). Both contracts and both checks as they are. */
import { checkAct, heldBehaviors, type ActContract, type ChosenBehaviors } from '../../../../packages/canonical-model/src/act-behavior.js';
import { OWN, registerConfigBlock, type Need } from '../../../../packages/canonical-model/src/config-contract.js';
import { rows } from '../../../../packages/canonical-model/src/record-fact.js';

export interface JoinedAct {
  /** The action of the design behind which the engine's act stands. */
  readonly actId: string;
  readonly inside: ActContract;
  /** For each own company its answers; what is not answered is a fault. */
  readonly answers: Readonly<Record<string, ChosenBehaviors>>;
  /** Value of the act -> box or link of the record; absent: the act has to ask itself. */
  readonly binds: Readonly<Record<string, string>>;
}
export const joinedBlock = {
  block: 'inside of an act', reads: ['joinedActs'],
  states: (design: unknown) => ({
    needs: (rows(design, 'joinedActs') as unknown as JoinedAct[]).flatMap(({ actId, inside, answers, binds }) =>
      Object.entries(answers).flatMap(([company, chosen]) => {
        const never = (why: string): Need => ({ block: 'inside of an act', says: `“${inside.label}” in ${company}`, where: OWN, want: { kind: 'never', why }, otherwise: 'refuse', cure: 'Choose another answer.' });
        const wrong = checkAct(inside, { chosen }).faults.map((f) => never(f.says));
        if (wrong.length) return wrong.map((need) => ({ actId, need }));
        const held = heldBehaviors(inside, chosen);
        const filled = new Set(held.fills.map((r) => r.value));
        return held.needs.filter((r) => !filled.has(r.value)).map((r) => ({ actId, need: binds[r.value]
          ? { block: 'inside of an act', says: `${inside.values[r.value]!} is needed in ${company} (${r.said.refusal!})`, where: OWN, want: { kind: 'filled' as const, id: binds[r.value]! }, otherwise: 'refuse' as const, cure: 'Mark the box, or let the act ask.' }
          : never(`Nothing of the record is ${inside.values[r.value]!}, and the action does not ask for it.`) }))
          // What an answer refuses has no word between blocks: a filled box is a fault nobody sees.
          .concat(held.refuses.filter((r) => binds[r.value]).map((r) => ({ actId, need: { ...never(`a box gives ${inside.values[r.value]!}, and it is refused`), want: { kind: 'open' as const, why: `Between blocks nothing can say that ${inside.values[r.value]!} is refused in ${company}.` } } })));
      })),
  }),
};
registerConfigBlock(joinedBlock);
