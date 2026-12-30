/**
 * SETUP-CHECK-1: which of the faults on purpose does today's compiler refuse by
 * itself, and which would go live? `node --import tsx` this file.
 */
import { hireRelease } from './company-rule-fixture.js';
import { FAULTS } from './config-faults.js';

for (const { name, people, design } of FAULTS) {
  let said = people ? 'accepted (the people are the fault)' : 'accepted';
  try {
    hireRelease(design());
  } catch (error) {
    const { message, diagnostics } = error as Error & { diagnostics?: unknown };
    const words = /"rule":"([^"]*)"/u.exec(
      message + JSON.stringify(diagnostics ?? ''),
    )?.[1];
    said = `refused: ${(words ?? message).slice(0, 160)}`;
  }
  console.log(`${name} | ${said}`);
}
