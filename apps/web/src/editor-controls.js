import { SavedDateTimeSchema } from '@north-star/canonical-model';
import { renderFormControl } from './component-registry.js';
import { DECIMAL_KINDS, admitsChoice, canonicalDecimal, renderChoice, } from './control-semantics.js';
export { DECIMAL_KINDS, admitsChoice, canonicalDecimal, declaredDefault, decimalProblem, renderChoice, sameValue, } from './control-semantics.js';
import { escapeHtml as h } from './html.js';
export const referenceKey = (rowId, fieldId) => `${rowId}|${fieldId}`;
export const controlId = (rowId, fieldId) => `editor-${rowId}-${fieldId.replace(/[^a-z0-9]/giu, '-')}`;
export const draftInputName = (rowId, fieldId) => `draft:${rowId}:${fieldId}`;
const text = (value) => value === null || value === undefined ? '' : String(value);
/** Label and detail text for one record, from the declared label fields only. */
export function referenceText(field, record, 
/** What the choice calls it, where that is more than its label. */
names) {
    const pick = (ids) => ids
        .map((id) => record.values[id])
        .filter((value) => typeof value === 'string' && value.trim())
        .join(' · ');
    return {
        label: names?.get(record.recordId) ??
            (pick(field.reference.labelFieldIds) || 'Without a name'),
        detail: [
            pick(field.reference.detailFieldIds ?? []),
            ...(field.reference.details?.values ?? []).map(({ fieldId, label }) => {
                const value = record.values[fieldId];
                return `${label}: ${typeof value === 'string' ? (canonicalDecimal(value) ?? value) : '—'}`;
            }),
        ]
            .filter(Boolean)
            .join(' · '),
    };
}
export function choiceAdmits(field, row, submitted) {
    return admitsChoice(field, submitted, row.record?.values[field.fieldId]);
}
const errorFor = (id, error) => error
    ? {
        attributes: ` aria-invalid="true" aria-describedby="${h(id)}-error"`,
        html: `<small class="field-error" id="${h(id)}-error">${h(error)}</small>`,
    }
    : { attributes: '', html: '' };
/** A non-reference field, routed through the platform's typed controls. */
export function renderValueControl(context) {
    const { row, field, compiled, input, frozen, index } = context;
    const name = draftInputName(row.id, field.fieldId);
    const id = controlId(row.id, field.fieldId);
    const value = row.values[field.fieldId];
    const named = context.accessibleName
        ? ` aria-label="${h(context.accessibleName)}"`
        : '';
    const focused = context.focus === id && !frozen ? ' autofocus' : '';
    const error = errorFor(id, context.error);
    const shared = ` id="${h(id)}" form="draft-editor-form"${named}${input.required ? ' required' : ''}${frozen ? ' disabled' : ''}${focused}${error.attributes}${context.lineSource ? ' data-line-source' : ''}${context.resolvedInput ? ' data-resolved-input' : ''}`;
    const presentation = field.presentation;
    if (presentation?.kind === 'multiline')
        // The newline after the start tag keeps a leading blank line; the
        // field's own bound is the text area's maxlength.
        return `<textarea${shared} name="${h(name)}" rows="3"${maxLength(input)}>\n${h(text(value))}</textarea>${error.html}`;
    if (presentation?.kind === 'choice')
        // A stored value outside the offered set is shown and kept, never replaced
        // by the first option during an unrelated edit.
        return `${renderChoice(presentation, `${shared} name="${h(name)}"`, text(value), { required: input.required, keepCurrent: true, label: field.label })}${error.html}`;
    if (presentation?.kind === 'derived') {
        // Read-only: the server sets this from the selected record and never takes
        // it from the submission, so it cannot drift from the product it describes.
        // A decimal (a list price) reads in canonical spelling.
        const raw = text(value);
        const shown = context.display ??
            (DECIMAL_KINDS.includes(input.kind)
                ? (canonicalDecimal(raw) ?? raw)
                : raw);
        return `<output id="${h(id)}" class="derived-value" data-derived-from="${h(presentation.referenceFieldId)}"${named}>${shown ? h(shown) : row.values[presentation.referenceFieldId] ? '<span class="derived-empty">—</span>' : '<span class="derived-empty">—</span>'}</output>`;
    }
    if (context.logicalDateTime) {
        // The civil value the server resolves in the company calendar's zone;
        // a saved capture shows its own civil time and zone.
        const saved = SavedDateTimeSchema.safeParse(value);
        const current = saved.success
            ? saved.data.civil.slice(0, 16)
            : text(value).slice(0, 16);
        const zone = saved.success ? saved.data.zone : 'company time';
        return `<input type="datetime-local" step="60"${shared} name="${h(name)}" value="${h(current)}"><span class="field-unit" data-field-unit>${h(zone)}</span>${error.html}`;
    }
    if (input.kind === 'dateTimeFieldType' && field.dateOnly) {
        // A calendar day (LOOK-1 round 2): stored as that day's midnight UTC,
        // which the save plan restores from the bare date.
        const current = (typeof context.civilDate === 'string' ? context.civilDate : text(value)).slice(0, 10);
        return `<input type="date"${shared} name="${h(name)}" value="${h(current)}">${error.html}`;
    }
    if (input.kind === 'dateTimeFieldType') {
        // Kept deliberately: an explicit-UTC native picker with second precision,
        // whose value regains its `Z` when the save is planned. The shared carrier
        // for this kind is a text box, which is what this editor is replacing.
        const utc = input.temporal?.timezoneSemantics === 'utcInstant';
        let current = text(value);
        if (utc && current.endsWith('Z'))
            current = current.slice(0, 19);
        return `<input type="datetime-local" step="1"${shared} name="${h(name)}" value="${h(current)}">${error.html}`;
    }
    const decimal = DECIMAL_KINDS.includes(input.kind);
    // A stored decimal is shown in canonical spelling -- `3`, not
    // `3.000000000000000000` -- which is the same exact value.
    const shown = decimal && typeof value === 'string'
        ? (canonicalDecimal(value) ?? value)
        : value;
    const control = renderFormControl(compiled, input, field.fieldId, index, shown, {
        name,
        attributes: shared,
        currencyRecord: row,
        ...(context.header ? { currencyHeader: context.header } : {}),
    });
    const intent = context.resolvedInput && !frozen
        ? `<input type="hidden" form="draft-editor-form" name="entered:${h(name)}" value="">`
        : '';
    // Keep a value the typed control cannot display losslessly.
    const visible = control.storedValueUnavailable
        ? `<input type="text"${shared} name="${h(name)}" value="${h(text(value))}"><small class="form-unavailable-value">Stored value kept exactly as saved.</small>`
        : control.html;
    return context.resolvedInput
        ? `<span id="${h(id)}-value">${visible}${intent}</span>${error.html}`
        : visible + error.html;
}
/**
 * The reusable reference control: a combobox over the declared list query.
 *
 * Without JavaScript it is a complete search, select and create path made of
 * ordinary submit buttons, each of which first captures the whole draft. With
 * the owned script it becomes an in-place popup: the same server renders only
 * this field's lookup region or this field's control, never the document. The
 * hidden carrier holds the selected record id, so text typed into the box can
 * never replace a selection by itself; the box shows the selected label.
 */
export function renderReferenceControl(context) {
    const { row, field, frozen, selected } = context;
    const name = draftInputName(row.id, field.fieldId);
    const id = controlId(row.id, field.fieldId);
    const value = text(row.values[field.fieldId]);
    const hidden = `<input type="hidden" form="draft-editor-form" name="${h(name)}" value="${h(value)}" data-reference-value>`;
    const label = context.accessibleName ?? field.label;
    const shown = value && selected
        ? referenceText(field, selected, context.selectedNames)
        : null;
    if (frozen)
        return `<div class="reference-field" id="${h(id)}-field">${hidden}<div class="reference-selected" id="${h(id)}">${shown ? `<strong>${h(shown.label)}</strong>${shown.detail ? `<small>${h(shown.detail)}</small>` : ''}` : '<span>Not selected</span>'}</div></div>`;
    const action = referenceAction(row.id, field.fieldId);
    const error = errorFor(id, context.error);
    const searchName = `draftSearch:${row.id}:${field.fieldId}`;
    // After a search, focus lands on the first result; with none, back on the box.
    const resultsId = `${id}-results`;
    const toResults = context.focus === resultsId && (context.lookup?.records.length ?? 0) > 0;
    const searchFocus = context.focus === id || (context.focus === resultsId && !toResults)
        ? ' autofocus'
        : '';
    const describedBy = [
        ...(context.error ? [`${id}-error`] : []),
        `${id}-status`,
    ];
    // The box shows what it searches for; with a selection and no open search,
    // it shows the selected label so the field reads like a filled field.
    const term = context.lookup?.term ?? shown?.label ?? '';
    const clear = shown
        ? `<button class="link-action reference-clear" ${action('clear')} data-reference-clear aria-label="${h(`Clear ${label.toLowerCase()}`)}">Clear</button>`
        : '';
    const dependents = context.dependents?.length
        ? ` data-reference-dependents="${h(context.dependents.join(' '))}"`
        : '';
    return `<div class="reference-field" id="${h(id)}-field" data-reference-field data-reference-row="${h(row.id)}" data-reference-generation="${context.generation}"${context.takes ? ` data-takes="${h(context.takes)}" data-takes-label="${h(label)}"` : ''}${dependents}>${hidden}<div class="reference-control" id="${h(id)}" data-reference-control data-reference-results="${h(resultsId)}"><div class="reference-search"><input type="text" role="combobox" id="${h(id)}-input" form="draft-editor-form" name="${h(searchName)}" value="${h(term)}" placeholder="${h(`Search ${context.noun.toLowerCase()} by name or number`)}" aria-label="${h(label)}" aria-autocomplete="list" aria-expanded="${context.lookup ? 'true' : 'false'}" aria-controls="${h(resultsId)}" autocomplete="off" enterkeyhint="search" data-reference-search${shown ? ` data-selected-label="${h(shown.label)}"` : ''}${searchFocus}${context.error ? ' aria-invalid="true"' : ''} aria-describedby="${h(describedBy.join(' '))}"><button class="secondary-action" ${action('search')} data-reference-submit>Search</button>${clear}${renderReferenceLookup({ ...context, focusResults: toResults })}</div>${shown?.detail ? `<small class="reference-selected-detail">${h(shown.detail)}</small>` : ''}${error.html}</div></div>`;
}
const referenceAction = (rowId, fieldId) => (verb, extra = '') => `form="draft-editor-form" name="draftAction" value="${h(`${verb}:${rowId}:${fieldId}${extra}`)}" formnovalidate`;
/**
 * The part of a reference control that one lookup changes: its status line
 * and its popup. The owned script replaces exactly this element when a search
 * answers, so what the user is typing is never re-rendered under them.
 *
 * Three truthful endings: the query is exhausted (nothing more is shown), it
 * continues below the display limit (More), or it continues past it (a refine
 * message beside the box, and no More that cannot move). "+ New" is the last
 * row of the popup, and exists only when the create may start.
 */
export function renderReferenceLookup(context) {
    const { row, field, lookup, noun } = context;
    const id = controlId(row.id, field.fieldId);
    const resultsId = `${id}-results`;
    const action = referenceAction(row.id, field.fieldId);
    const continues = lookup?.queryContinues === true;
    const limited = continues && lookup.displayLimitReached;
    const status = context.notice
        ? context.notice
        : limited
            ? `<p class="reference-empty reference-limit" id="${h(resultsId)}-limit">More matches exist. Refine your search.</p>`
            : lookup && lookup.records.length === 0
                ? `<p class="reference-empty">No ${h(noun.toLowerCase())} matches “${h(lookup.term)}”.</p>`
                : '';
    const options = (lookup?.records ?? [])
        .map((record, position) => {
        const shown = referenceText(field, record, lookup?.names);
        const first = context.focusResults && position === 0 ? ' autofocus' : '';
        return `<li role="presentation"><button class="reference-option" role="option" id="${h(id)}-option-${position}" aria-selected="false" ${action('select', `:${record.recordId}`)}${first}><strong>${h(shown.label)}</strong>${shown.detail ? `<small>${h(shown.detail)}</small>` : ''}</button></li>`;
    })
        .join('');
    const more = continues && !limited
        ? `<li role="presentation"><button class="link-action reference-more" role="option" id="${h(id)}-option-more" aria-selected="false" ${action('more')} data-reference-more>More results</button></li>`
        : '';
    const create = context.createOffered && field.reference?.create
        ? `<li role="presentation"><button class="reference-create" role="option" id="${h(id)}-option-create" aria-selected="false" ${action('create')} data-reference-create>+ ${h(field.reference.create.label)}</button></li>`
        : '';
    const popup = options || more || create
        ? `<div class="reference-popup" id="${h(id)}-popup" data-reference-popup><ul class="reference-results" id="${h(resultsId)}" role="listbox" aria-label="${h(`${noun} results`)}">${options}${more}${create}</ul></div>`
        : '';
    return `<div class="reference-lookup" id="${h(id)}-lookup" data-reference-lookup data-reference-seq="${context.seq}" data-reference-shown="${lookup ? 'true' : 'false'}"><div class="reference-status" id="${h(id)}-status" role="status">${status}</div>${popup}</div>`;
}
/**
 * The quick-create form. It is its own form, never nested in the draft form,
 * and it carries the draft session and version so it is bound to the same
 * principal, release, company and document buffer as the order it returns to.
 * The primary submit is the form's first submit button, so the browser's own
 * Enter submission creates (after required-field validation) and never cancels;
 * Cancel is explicit and is the only control that skips validation.
 */
export function renderCreatePanel(context) {
    const { task, create } = context;
    const fragment = context.mode === 'fragment';
    const frozen = task.attempted;
    // Focus starts on the first field with a problem, else on the first field.
    const focusIndex = Math.max(0, create.fields.findIndex((collected) => task.errors.has(collected.fieldId)));
    const fields = create.fields
        .map((collected, index) => {
        const name = `create:${collected.fieldId}`;
        const input = context.fieldInputs.get(collected.fieldId);
        const required = input?.required ? ' required' : '';
        const disabled = frozen ? ' disabled' : '';
        const value = text(task.values[collected.fieldId]);
        // The same field is marked for the script and autofocused natively.
        const autofocus = index === focusIndex ? ' data-task-initial-focus autofocus' : '';
        const error = errorFor(`editor-create-${index}`, task.errors.get(collected.fieldId) ?? null);
        const attributes = `${required}${disabled}${autofocus}${error.attributes}`;
        const presentation = collected.presentation;
        const control = presentation?.kind === 'multiline'
            ? `<textarea name="${h(name)}" rows="2"${attributes}${maxLength(input)}>\n${h(value)}</textarea>`
            : presentation?.kind === 'choice'
                ? renderChoice(presentation, ` name="${h(name)}"${attributes}`, value, {
                    required: input?.required ?? false,
                    keepCurrent: false,
                    label: collected.label,
                })
                : `<input name="${h(name)}" value="${h(value)}" autocomplete="off"${attributes}>`;
        // A frozen retry must resend exactly what was attempted, so the frozen
        // values ride along as hidden inputs rather than disappearing.
        const kept = frozen
            ? `<input type="hidden" name="${h(name)}" value="${h(value)}">`
            : '';
        // The problem describes the control (aria-describedby); it is not part of
        // its accessible name, so it sits after the label.
        return `<div class="form-field"><label class="field">${h(collected.label)}${input?.required ? ' *' : ''}${control}</label>${error.html}</div>${kept}`;
    })
        .join('');
    const pending = task.steps.some((step) => !step.done);
    // A refusal by current policy cannot be retried into success: offer Cancel
    // only, which reports anything already created, rather than a Retry loop.
    const primary = task.denied
        ? ''
        : `<button type="submit" name="draftCreate" value="submit">${frozen && pending ? 'Retry' : `Create and use`}</button>`;
    const denied = task.denied
        ? `<p class="draft-note" data-editor-create-denied>You cannot create this record with your current access. Cancel returns to the order${pending && task.steps.some((step) => step.done) ? '; what was already created is kept' : ''}.</p>`
        : '';
    const hide = fragment
        ? ''
        : `<button type="button" class="link-action" data-task-close hidden aria-label="Hide ${h(create.label.toLowerCase())}">Hide</button>`;
    const resume = fragment
        ? ''
        : `<p class="draft-create-resume" data-task-resume data-task-resume-closed-only hidden><button type="button" class="secondary-action" data-task-open>Show ${h(create.label.toLowerCase())}</button></p>`;
    return `<dialog class="editor-create"${fragment ? ' data-editor-create-fragment' : ' open data-composition-task'} aria-labelledby="editor-create-heading"><form method="post" action="${h(context.action)}" class="editor-create__form" data-editor-create>
  <input type="hidden" name="draftSession" value="${h(context.session)}"><input type="hidden" name="draftVersion" value="${context.version}"><input type="hidden" name="draftCreateTask" value="${h(task.id)}">
  <header class="editor-create__header"><h2 id="editor-create-heading" data-task-heading tabindex="-1">${h(create.label)}</h2>${hide}</header>
  <p class="editor-create__explanation">${h(create.explanation)}</p>
  ${task.notice}${denied}${renderPossibleDuplicates(context.duplicates ?? null)}
  <div class="form-fields editor-create__fields">${fields}</div>
  <footer class="editor-create__footer">${primary}<button type="submit" name="draftCreate" value="cancel" formnovalidate class="secondary-action">Cancel</button></footer>
</form></dialog>${resume}`;
}
/**
 * A warning before a quick create, never a block: creating always makes a new,
 * separate record, so matching records are named first. A record this field
 * already offers can be chosen instead; one it does not offer (for example a
 * party without the role this field requires) is named so a second copy is not
 * made by accident.
 */
function renderPossibleDuplicates(duplicates) {
    if (!duplicates)
        return '';
    const unchecked = duplicates.unchecked
        ? '<p class="muted" data-same-name="notMade">Whether a record is there already whose name is only spelled another way could not be checked.</p>'
        : '';
    if (!duplicates.records.length)
        return unchecked;
    const items = duplicates.records
        .map((record) => `<li><strong>${h(record.label)}</strong>${record.detail ? ` <span class="muted">${h(record.detail)}</span>` : ''} — ${record.offered ? 'already offered in this field; cancel and choose it instead' : 'exists, but is not offered in this field'}</li>`)
        .join('');
    return `<section class="editor-create__duplicates" data-editor-create-duplicates aria-labelledby="editor-create-duplicates-heading"><p id="editor-create-duplicates-heading"><strong>Existing records match “${h(duplicates.term)}”</strong></p><ul>${items}</ul>${duplicates.more ? '<p class="muted">More records match; refine the name to see them.</p>' : ''}${unchecked}<p class="muted">Create and use makes a new, separate record.</p></section>`;
}
/** A text area's maxlength: its field's declared maximum length, if any. */
function maxLength(input) {
    const length = input?.bounds?.maximumLength;
    return typeof length === 'number' ? ` maxlength="${String(length)}"` : '';
}
