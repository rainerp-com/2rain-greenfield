/** SAY-2: an act of stock is switched on for the books, as the page does it. */
import { COMPANY } from '../agent/agent-world.js';
import type { Desk, Values } from './config-taken-world.js';

const SETUP = 'northstar.app:operation.bookkeeping_stock_setup';
/** The page “Choose the accounts of stock”: an act by its words there. */
export async function chooseStock(
  { driver }: Desk,
  act: string,
  { cost = false } = {},
): Promise<string> {
  const typed = {
    ...{ operationId: act, inventoryAccount: '1200' },
    ...{ clearingAccount: '2100', permanent: 'yes' },
    costOfSalesAccount: cost ? '5000' : '',
  };
  const steps = [
    {
      operation: { targetId: SETUP },
      bindings: Object.keys(typed).map((name) => ({
        path: ['arguments', name],
        value: { source: 'input', inputId: name },
      })),
    },
  ];
  const { runtime, world } = driver.at;
  const shown = await driver.owner()((view) =>
    runtime.taskInputReview.review(view, { steps } as never, COMPANY, typed),
  );
  if (shown?.kind !== 'reviewed') return JSON.stringify(shown);
  const { revision } = await world.read('legal_entity', COMPANY);
  return driver.invoke(
    driver.owner(),
    SETUP,
    {
      ...{ recordId: COMPANY, expectedRevision: revision },
      arguments: { ...typed, ...(shown as { inputs: Values }).inputs },
    },
    false,
  );
}
