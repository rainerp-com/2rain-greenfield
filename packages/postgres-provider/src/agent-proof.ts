/**
 * BOOKS-PROOF-1: which proof the act that is done now belongs to. Whoever acts
 * for the assistant names it here; each transaction opened meanwhile says it to
 * the database, where the guard on the receipts ties the two together (0441).
 * No engine knows of it.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { PoolClient } from 'pg';

const underWay = new AsyncLocalStorage<string>();

/** Does the work as the act whose proof was written down under this ID. */
export const duringProvenAct = <T>(
  proofId: string,
  work: () => Promise<T>,
): Promise<T> => underWay.run(proofId, work);

/** Says it in the transaction that was just opened, if there is one. */
export async function nameProof(client: PoolClient): Promise<void> {
  const proofId = underWay.getStore();
  if (proofId !== undefined)
    await client.query("SELECT set_config('north_star.agent_proof',$1,true)", [
      proofId,
    ]);
}
