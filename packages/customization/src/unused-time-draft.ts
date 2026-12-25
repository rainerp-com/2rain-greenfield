import type { BindRatePlan } from './billing-binding.js';
import type { RatePlanBindingTargets } from './billing-binding-draft.js';
import {
  DeclareDocumentGenerationSchema,
  type DeclareDocumentGeneration,
} from './document-generation.js';

/**
 * CREDIT-AHEAD-1: a price rule that bills time ahead and gives back what was
 * not used always comes with the button that drafts the credit, on the record
 * it bills. The Customize form and the assistant share this one function, so
 * neither can promise money that nobody can give back.
 */
export const UNUSED_TIME_LABEL = 'Draft a credit for time not used';

/** What the button does, the same to the author, the approver and the page. */
export const UNUSED_TIME_SENTENCE =
  'Once the time has ended, it works out what the time costs by the same calculation as Generate charges and drafts one credit note per invoice concerned, for what was billed above that. Credits already issued for those invoice lines count, and an invoice line never gives back more than it billed. A person reads the draft and issues it, dated on the day of the press or later; if somebody credited the same time meanwhile, it is refused. Nothing is issued, refunded or used by itself. If the dates change afterwards, the draft can no longer be issued, and a time that turns out longer is billed again by Generate charges.';

/** The bind member and, when it gives time back, its button. */
export function withUnusedTimeCredit(
  targets: RatePlanBindingTargets,
  bind: BindRatePlan,
): readonly (BindRatePlan | DeclareDocumentGeneration)[] {
  const givesBack =
    // RHYTHM-CUSTOMER-1: so does one that may be billed ahead for somebody.
    bind.rhythm?.ahead === true ||
    Object.values(bind.timing ?? {}).some(
      (timing) => timing.earlyEnd === 'prorateAndRefund',
    );
  if (!givesBack) return [bind];
  if (!bind.drafts)
    throw new Error(
      'Giving back time that was not used needs an invoice to give it back on: choose an invoice to generate charges onto.',
    );
  const invoice = targets.invoices.find(
    (i) => i.entityId === bind.drafts!.documentType,
  );
  if (!invoice?.credit)
    throw new Error(
      `Add a credit note for ${invoice?.label ?? 'this invoice'} first: a new credit note with “The invoice’s own account, line by line”. Then choose this rule again.`,
    );
  const { credit } = invoice;
  if (credit.unusedFor.includes(bind.billedType)) return [bind];
  return [
    bind,
    DeclareDocumentGenerationSchema.parse({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: UNUSED_TIME_LABEL,
      source: bind.billedType,
      target: {
        kind: 'unusedTime',
        document: credit.entityId,
        ...(credit.describe && { describe: credit.describe }),
      },
    }),
  ];
}
