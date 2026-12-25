/**
 * SALES-TAX-T5: proofs that a customer is not charged a tax, looked at and
 * confirmed as the page "Sales tax" does it. Every number, name and tax is
 * invented; the program knows no kind of customer (rule 17).
 */
import type { TaxAction } from '../../packages/postgres-provider/src/tax-catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Hires } from './rate-hires.js';
import { TAX_B } from './sales-tax-world.js';

export const CUSTOMER_TYPE = 'northstar.app:entity.party';
const headers = { cookie: 'northstar-demo-actor=manager' };

export function taxProofs({ app }: Pick<Hires, 'app'>) {
  const { taxSettings } = app.runtime;
  const change = (
    action: TaxAction,
    proposal: Readonly<Record<string, unknown>>,
    company: string,
    between?: () => Promise<void>,
  ) =>
    app.runtime.entry.run({ headers }, async (view) => {
      const reviewed = await taxSettings.review(
        view,
        action,
        { companyId: company, ...proposal },
        company,
      );
      await between?.();
      return taxSettings.confirm(view, reviewed, company);
    });
  /** One proof; `until` is the first day that no longer counts. */
  const enter = async (
    customerId: string,
    {
      tax = TAX_B,
      proof = 'Paper 4471',
      from = '2020-01-01',
      until,
      company = COMPANY,
      type = CUSTOMER_TYPE,
    }: {
      tax?: string;
      proof?: string;
      from?: string;
      until?: string;
      company?: string;
      type?: string;
    } = {},
  ) =>
    String(
      (
        await change(
          'putProof',
          {
            customerEntityId: type,
            customerId,
            componentId: tax,
            proof,
            effectiveFrom: from,
            ...(until && { effectiveTo: until }),
          },
          company,
        )
      ).proofId,
    );
  const end = (proofId: string, until: string, company = COMPANY) =>
    change('endProof', { proofId, effectiveTo: until }, company);
  const read = (customers: readonly string[] | null = null) =>
    app.runtime.entry.run({ headers }, (view) =>
      taxSettings.readProofs(view, COMPANY, customers),
    );
  return { change, enter, end, read };
}
