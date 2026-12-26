import type {
  TaxRulesChoice,
  TaxRulesTarget,
} from '../../../packages/customization/src/tax-rules-draft.js';
import { escapeHtml } from './html.js';

/**
 * SALES-TAX-T4A: tax rules on an invoice that has sales tax. It asks where the
 * place of a line comes from and what kind of line each charge drafts, in the
 * owner's own words; no rule is entered here.
 */
export function taxRulesForms(targets: readonly TaxRulesTarget[]): string {
  return targets
    .map(
      (t) =>
        `<form method="post" data-tax-rules-form><fieldset class="panel"><legend>${t.on ? 'Kinds of line on' : 'Tax rules on'} ${escapeHtml(t.label)}</legend><p>${
          t.on
            ? 'Your tax rules name the tax code of each line. These draft lines without saying what kind they are.'
            : 'Your own rules name the tax code of each line, by what kind of line it is and its place. The rules are entered on the Sales tax page. A line without a rule is never guessed: the invoice waits. What is issued already does not change.'
        }</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentTax"><input type="hidden" name="taxRules" value="yes"><input type="hidden" name="taxInvoice" value="${escapeHtml(t.invoice)}">${t.places
          .map(
            (p) =>
              `<label>Place of ${escapeHtml(p.label)} <select name="taxPlace:${escapeHtml(p.entity)}"><option value="">It has none; it is typed on the invoice</option>${p.fields
                .map(
                  (f) =>
                    `<option value="${escapeHtml(f.id)}">${escapeHtml(f.label)}</option>`,
                )
                .join('')}</select></label>`,
          )
          .join('')}${
          t.makers.length
            ? `<p>What kind of line does each of these draft? Use the words of your rules, or leave it blank and type the kind on the draft.</p>${t.makers
                .map(
                  (m, k) =>
                    `<input type="hidden" name="taxMaker${String(k)}" value="${escapeHtml(m.maker)}"><label>${escapeHtml(m.label)}${m.code === undefined ? '' : `, now always ${escapeHtml(m.code)}`} <input name="taxKind${String(k)}" maxlength="120" autocomplete="off"></label>`,
                )
                .join('')}`
            : ''
        }<button type="submit">Preview change</button></fieldset></form>`,
    )
    .join('');
}

export function taxRulesSubmission(
  form: Readonly<Record<string, string | undefined>>,
): TaxRulesChoice {
  const value = (name: string) => String(form[name] ?? '');
  const place = 'taxPlace:';
  return {
    invoice: value('taxInvoice'),
    places: Object.fromEntries(
      Object.keys(form)
        .filter((name) => name.startsWith(place) && form[name])
        .map((name) => [name.slice(place.length), value(name)]),
    ),
    kinds: Object.fromEntries(
      Object.keys(form)
        .filter((name) => /^taxMaker\d+$/u.test(name))
        .map((name) => [
          value(name),
          value('taxKind' + name.slice('taxMaker'.length)),
        ]),
    ),
  };
}
