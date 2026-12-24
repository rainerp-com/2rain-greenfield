import { CustomizationPatchSchema } from '../packages/customization/src/index.js';
import { withCreditRule } from './helpers/credit-limit-world.js';
import { takenOrderChange, NS, ORDER } from './helpers/taken-billing-fixture.js';
import { moveConditionLines } from '../packages/customization/src/guard-move.js';
import { letThroughParts, creditRule } from './helpers/credit-limit-world.js';
for (const p of [...letThroughParts, creditRule()]) { const r = CustomizationPatchSchema.safeParse(p); if(!r.success) console.log((p as any).kind, JSON.stringify(r.error.issues).slice(0,800)); }
const at = withCreditRule([takenOrderChange()]);
console.log(moveConditionLines({entities:[]} as never, at.authored as never).join('\n\n'));
