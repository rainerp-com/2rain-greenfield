// Asks billingBindingProblem directly why each billing variant is refused.
import { normalizeApplicationPackage } from '../../../packages/canonical-model/src/index.js';
import { billingBindingProblem } from '../../../packages/compiler/src/billing.js';
import { run, type Json } from './lib.js';
import { rentalEdits, rentalSteps } from './rental.steps.js';

const { authored } = run(rentalSteps, { compileA: false });
for (const step of rentalEdits.filter((s) => s.id.startsWith('B4'))) {
  const a = structuredClone(authored) as Json;
  step.edit!(a);
  try {
    const n = normalizeApplicationPackage({ ...a, package: { ...a.package, provenance: 'firstParty' } });
    const q = (n as Json).queries.find((x: Json) => x.queryId.endsWith('custom_rental_contract_lines_get'));
    console.log(step.id, '->', billingBindingProblem(n as never) ?? 'no billing problem', '| line get scope:', JSON.stringify(q?.legalEntityScope));
  } catch (e) { console.log(step.id, 'normalize threw', String(e).slice(0, 200)); }
}
