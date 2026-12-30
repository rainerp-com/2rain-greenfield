import { z } from 'zod';
import { planPostingSetup, } from '../../customization/src/published-posting-requirements.js';
import { interpretStockBooksFacts, readPublishedStockBooksFacts, } from './published-stock-books-facts.js';
const ENROLMENT_NOT_CHECKED = Object.freeze([
    'booksStart',
    'periodLock',
    'noStockMovements',
    'releasedStockAccountingRoute',
]);
export const STOCK_BOOKS_CATALOG_SQL = `
SELECT north_star_internal.ledger_release_projection($1::uuid,
  'northstar.compiler:projection-family.operation-catalog')->'operations' AS operations`;
/** Active accounts of this company with exactly the asked roles. */
export const STOCK_BOOKS_CANDIDATES_SQL = `
WITH scope AS MATERIALIZED (
  SELECT north_star_internal.trusted_tenant_id() AS t,
         north_star_internal.trusted_environment_id() AS e
)
SELECT a.account_id AS "accountId", a.company_id AS "companyId", a.kind_role_id AS "roleId",
  a.account_code AS "accountCode", a.label,
  EXISTS (SELECT FROM platform.ledger_origin_accounts o
    WHERE (o.tenant_id,o.environment_id,o.company_id,o.account_id)=(a.tenant_id,a.environment_id,a.company_id,a.account_id)) AS origin,
  EXISTS (SELECT FROM platform.ledger_balances b
    WHERE (b.tenant_id,b.environment_id,b.company_id,b.account_id)=(a.tenant_id,a.environment_id,a.company_id,a.account_id)
    GROUP BY b.currency_code HAVING sum(b.debit_total)<>sum(b.credit_total)) AS unbalanced,
  EXISTS (SELECT FROM platform.ledger_lines l
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.account_id)=(a.tenant_id,a.environment_id,a.company_id,a.account_id)
      AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions i JOIN platform.open_item_post_dispositions v
        USING(tenant_id,environment_id,company_id,entity_id,record_id,currency_code)
        WHERE (i.tenant_id,i.environment_id,i.company_id)=(a.tenant_id,a.environment_id,a.company_id)
          AND i.reason_code='openItem.issue' AND v.reason_code='openItem.void'
          AND i.entry_id IS NOT NULL AND v.entry_id IS NOT NULL AND l.entry_id IN (i.entry_id,v.entry_id))) AS live
  FROM platform.ledger_accounts a, scope
 WHERE (a.tenant_id,a.environment_id,a.company_id)=(scope.t,scope.e,$1::uuid)
   AND a.active AND a.kind_role_id=ANY($2::text[])
 ORDER BY a.kind_role_id, a.account_id`;
const candidateRow = z.strictObject({
    accountId: z.uuid(),
    companyId: z.uuid(),
    roleId: z.string().min(1),
    accountCode: z.string(),
    label: z.string(),
    origin: z.boolean(),
    unbalanced: z.boolean(),
    live: z.boolean(),
});
const NEXT = 'an authorized trusted books-setup read for this company and release; the caller supplies the transaction, scope and authorization';
const refused = (error) => {
    if (error.code !== '42501')
        throw error;
    return {
        kind: 'unavailable',
        reason: 'restricted',
        restriction: String(error.message ?? ''),
        nextConnection: NEXT,
    };
};
const chosenRow = z.strictObject({
    accountId: z.uuid(),
    roleId: z.string().min(1),
    accountCode: z.string(),
    label: z.string(),
});
const directSource = (client) => ({
    facts: (ask) => readPublishedStockBooksFacts(client, ask),
    operations: async (releaseId) => (await client.query(STOCK_BOOKS_CATALOG_SQL, [releaseId])).rows[0]
        ?.operations,
    candidates: async (companyId, roles) => (await client.query(STOCK_BOOKS_CANDIDATES_SQL, [companyId, [...roles]]))
        .rows,
});
/**
 * The authorised source for one company and one verified release, inside
 * the caller's trusted transaction under the runtime role. One read answers
 * every question; any other company or release reads nothing.
 */
export function authorisedStockBooksSource(client, fence, companyId, releaseId) {
    let row;
    const read = () => (row ??= client
        .query('SELECT platform.ledger_stock_setup_read($1,$2,$3) AS read', [releaseId, fence, companyId])
        .then((result) => result.rows[0]?.read ?? undefined));
    const ours = (company, release = releaseId) => company.toLowerCase() === companyId && release.toLowerCase() === releaseId;
    return {
        facts: async (ask) => {
            if (!ours(ask.companyId, ask.releaseId))
                return interpretStockBooksFacts([], ask.companyId, ask.releaseId);
            const found = await read();
            if (!found)
                return interpretStockBooksFacts([], companyId, releaseId);
            const { operations, candidates, chosen, documents, ...facts } = found;
            void operations;
            void candidates;
            void chosen;
            void documents;
            return interpretStockBooksFacts([facts], companyId, releaseId);
        },
        operations: async (release) => release.toLowerCase() === releaseId
            ? (await read())?.operations
            : undefined,
        candidates: async (company, roles) => {
            if (!ours(company))
                return undefined;
            const all = (await read())?.candidates;
            return Array.isArray(all)
                ? all.filter((c) => !!c &&
                    typeof c === 'object' &&
                    roles.includes(String(c.roleId)))
                : all;
        },
        chosen: async () => {
            const parsed = z.array(chosenRow).safeParse((await read())?.chosen);
            return parsed.success ? parsed.data : [];
        },
        documents: async () => {
            const parsed = z
                .record(z.string(), z.string())
                .safeParse((await read())?.documents);
            return parsed.success ? parsed.data : {};
        },
    };
}
/** The preview for one company and one verified release. Never writes. */
export async function previewStockBooksChoices(client, ask, source = directSource(client)) {
    const facts = await source.facts(ask);
    if (facts.kind === 'unavailable')
        return facts;
    const { companyId, releaseId } = facts.facts;
    let operations;
    try {
        operations = await source.operations(releaseId);
    }
    catch (error) {
        return refused(error);
    }
    if (!Array.isArray(operations))
        return {
            kind: 'unavailable',
            reason: 'catalogUnavailable',
            nextConnection: 'the verified release must have a stored operation catalog projection',
        };
    const plan = planPostingSetup({ releaseId, operations }, facts.facts, {
        companyId,
        operationId: ask.operationId,
        ...(ask.currency === undefined ? {} : { currency: ask.currency }),
    });
    if (plan.kind === 'unsupported')
        return {
            kind: 'unsupported',
            operationId: plan.operationId,
            reason: plan.reason,
        };
    if (plan.kind === 'unavailable')
        return {
            kind: 'unavailable',
            reason: plan.reason,
            nextConnection: plan.nextConnection,
        };
    const missing = plan.requirements.filter((r) => r.status === 'missing');
    let rows = [];
    if (missing.length > 0) {
        let raw;
        try {
            raw = await source.candidates(companyId, [
                ...new Set(missing.map((r) => r.roleId)),
            ]);
        }
        catch (error) {
            return refused(error);
        }
        const parsed = z.array(candidateRow).safeParse(raw);
        if (!parsed.success ||
            parsed.data.some((c) => c.companyId !== companyId ||
                !missing.some((r) => r.roleId === c.roleId)))
            return { kind: 'unavailable', reason: 'malformed', nextConnection: NEXT };
        rows = parsed.data;
    }
    const assigned = new Set(plan.requirements
        .map((r) => r.accountId)
        .filter((id) => id !== null));
    const enrolment = facts.facts.enrolment;
    const enrolled = new Set(enrolment ? [enrolment.assetAccountId, enrolment.clearingAccountId] : []);
    const slots = plan.requirements.map((r) => {
        const enrolSlot = r.establishedBy === 'stock_enrol_company';
        const base = {
            slot: r.slot,
            roleId: r.roleId,
            establishedBy: r.establishedBy,
            accountId: r.accountId,
            problems: r.problems,
            waitsFor: !enrolSlot && enrolment === null
                ? 'stock_enrol_company'
                : null,
        };
        if (r.status !== 'missing')
            return {
                ...base,
                state: r.status === 'ready'
                    ? 'fixed'
                    : r.status === 'stale'
                        ? 'stale'
                        : 'fixedIncompatible',
                eligible: [],
                blocked: [],
                notChecked: [],
            };
        const eligible = [];
        const blocked = [];
        for (const row of rows.filter((c) => c.roleId === r.roleId)) {
            const { origin, unbalanced, live, ...candidate } = row;
            const reasons = [];
            if (assigned.has(row.accountId))
                reasons.push('assignedElsewhere');
            if (enrolSlot) {
                if (origin)
                    reasons.push('originAccount');
                if (unbalanced)
                    reasons.push('unbalanced');
                if (live)
                    reasons.push('liveEntry');
            }
            else if (enrolled.has(row.accountId))
                reasons.push('enrolledAccount');
            if (reasons.length)
                blocked.push({ candidate, reasons });
            else
                eligible.push(candidate);
        }
        return {
            ...base,
            state: eligible.length ? 'choose' : 'noEligibleAccount',
            eligible,
            blocked,
            notChecked: enrolSlot ? ENROLMENT_NOT_CHECKED : [],
        };
    });
    return {
        kind: 'preview',
        operationId: ask.operationId,
        releaseId,
        companyId,
        findings: plan.findings,
        slots,
    };
}
