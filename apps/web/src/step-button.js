import { escapeHtml as h } from './html.js';
const ANSWER = 'ask:';
const SEARCH = 'find:';
const hidden = (name, value) => `<input type="hidden" name="${h(name)}" value="${h(value)}">`;
/** The button, wherever it stands; `rowId` is the row it stands beside. */
export function stepButton(url, { actionId, label, count, window }, beside = {}) {
    // The page's own script opens it, so that what it reads comes back here.
    if (window)
        return `<a class="secondary-action" href="${h(window)}" target="_blank" data-opens-window data-action-id="${h(actionId)}">${h(label)}</a>`;
    return `<form method="post" class="step-button" action="${h(url)}">${hidden('stepButton', actionId)}${beside.rowId ? hidden('stepRow', beside.rowId) : ''}<button class="secondary-action" data-action-id="${h(actionId)}"${beside.described ? ` aria-label="${h(`${label}: ${beside.described}`)}"` : ''}>${h(label)}${count === undefined ? '' : ` (${String(count)})`}</button></form>`;
}
/** What the page's own form sent; null for anything else. */
export function readStepSubmission(submission) {
    const { stepButton: actionId, stepRow, stepStage = 'open', stepDigest = '', stepProof, stepKey = '', stepCarry, } = submission;
    const steps = ['open', 'review', 'edit', 'confirm'];
    const step = steps.find((one) => one === stepStage);
    if (!actionId || !step || (step === 'confirm' && (!stepDigest || !stepKey)))
        return null;
    const named = (prefix) => Object.fromEntries(Object.entries(submission).flatMap(([name, value]) => name.startsWith(prefix) ? [[name.slice(prefix.length), value]] : []));
    return {
        actionId,
        rowId: stepRow || null,
        step,
        answers: named(ANSWER),
        search: named(SEARCH),
        yes: {
            digest: stepDigest,
            proof: stepProof || null,
            requestKey: stepKey,
            carry: stepCarry || null,
        },
    };
}
const statusOf = (answer) => answer.kind === 'ask'
    ? answer.problem
        ? 422
        : 200
    : answer.kind !== 'refused'
        ? answer.kind === 'unknown'
            ? 409
            : 200
        : answer.reason === 'notAllowed'
            ? 403
            : answer.reason === 'notFound' || answer.reason === 'unavailable'
                ? 404
                : answer.reason === 'changed' || answer.reason === 'busy'
                    ? 409
                    : 422;
const sentence = (one, said) => typeof one === 'string' ? h(one) : one.map(said).join('');
/** One part of what is read, by its kind. */
function drawn(part, said, words) {
    switch (part.kind) {
        case 'facts':
            return `<dl class="record-fields">${part.rows.map(({ label, value }) => `<div><dt>${h(label)}</dt><dd${typeof value === 'string' && value.includes('\n') ? ' class="work-log-body"' : ''}>${said(value)}</dd></div>`).join('')}</dl>`;
        case 'changes':
            return `<table data-step-changes><thead><tr><th scope="col"></th><th scope="col">Now</th><th scope="col">Becomes</th></tr></thead><tbody>${part.rows.map((one) => `<tr><th scope="row">${h(one.label)}</th><td>${said(one.now)}</td><td>${said(one.becomes)}</td></tr>`).join('')}</tbody></table>`;
        case 'table':
            return `<table data-step-table>${part.title ? `<caption>${h(part.title)}</caption>` : ''}<thead><tr>${part.columns.map(({ label }) => `<th scope="col">${h(label)}</th>`).join('')}</tr></thead><tbody>${part.rows.map((row) => `<tr>${row.map((value, at) => `<td${part.columns[at]?.figures ? ' class="numeric"' : ''}>${said(value)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        case 'totals':
            return `<dl class="record-fields" data-step-totals>${part.rows.map(({ label, amount, currency }) => `<div><dt>${h(label)}</dt><dd>${h(`${currency} ${amount}`)}</dd></div>`).join('')}</dl>`;
        case 'follows':
            return `<h2>${h(part.title ?? 'What happens')}</h2><ul data-step-follows>${part.sentences.map((one) => `<li>${sentence(one, said)}</li>`).join('')}</ul>`;
        case 'recordChanges': {
            const rows = words(part);
            return rows.length
                ? `<h2>${h(part.title ?? 'What changes')}</h2><div class="data-table-wrap"><table class="review-pairs" data-step-record-changes><thead><tr>${['What', 'Now', 'After'].map((head) => `<th scope="col">${head}</th>`).join('')}</tr></thead><tbody>${rows.map(([what, from, to]) => `<tr><td data-column-label="What">${h(what)}</td><td data-column-label="Now">${h(from)}</td><td data-column-label="After">${h(to)}</td></tr>`).join('')}</tbody></table></div>`
                : '';
        }
        case 'sides': {
            const [first, second] = part.records;
            const rows = words({ changes: part.fields, zone: part.zone });
            return `<div class="data-table-wrap"><table class="review-pairs" data-step-sides><thead><tr><th scope="col"></th>${part.heads.map((head) => `<th scope="col">${h(head)}</th>`).join('')}</tr></thead><tbody><tr><th scope="row"></th><td data-column-label="${h(part.heads[0])}">${said(first)}</td><td data-column-label="${h(part.heads[1])}">${said(second)}</td></tr>${rows.map(([what, one, other]) => `<tr><th scope="row">${h(what)}</th><td data-column-label="${h(part.heads[0])}">${h(one)}</td><td data-column-label="${h(part.heads[1])}">${h(other)}</td></tr>`).join('')}</tbody></table></div>`;
        }
        case 'withheld':
            return `<p data-step-withheld>${h(part.says)}</p>`;
    }
}
function control(ask, search, called = '') {
    const aria = called || (ask.type === 'record' ? ask.label : '');
    const name = `name="${h(ANSWER + ask.id)}"${aria ? ` aria-label="${h(aria)}"` : ''}${ask.required && !ask.id.includes('.') && ask.type !== 'record' ? ' required' : ''}`;
    const options = (choices) => choices
        .map((one) => `<option value="${h(one.id)}"${one.id === ask.value ? ' selected' : ''}>${h(one.detail ? `${one.label} · ${one.detail}` : one.label)}</option>`)
        .join('');
    const plain = (type, more = '') => `<input ${type ? `type="${type}" ` : ''}${more}${name} value="${h(ask.value)}">`;
    switch (ask.type) {
        case 'record':
            return `<input type="search" name="${h(SEARCH + ask.id)}" value="${h(search)}" aria-label="${h(`Search ${called || ask.label}`)}"><button class="secondary-action" name="stepStage" value="edit" formnovalidate>Search</button><select ${name}><option value="">Choose</option>${options(ask.choices ?? [])}</select>`;
        case 'choice':
        case 'company':
            return `<select ${name}><option value="">Choose</option>${options(ask.choices ?? [])}</select>`;
        case 'yesNo':
            return `<select ${name}><option value="">Choose</option>${options([
                { id: 'yes', label: 'Yes' },
                { id: 'no', label: 'No' },
            ])}</select>`;
        case 'minute':
            return plain('datetime-local', 'step="60" ');
        case 'day':
            return plain('date');
        case 'quantity':
        case 'amount':
            return plain('', 'inputmode="decimal" ');
        case 'text': {
            // A longer text is written on several lines.
            if ((ask.maximumLength ?? 0) > 240)
                return `<textarea ${name} rows="8" maxlength="${String(ask.maximumLength)}">\n${h(ask.value)}</textarea>`;
            return plain('', `${ask.maximumLength ? `maxlength="${String(ask.maximumLength)}" ` : ''}${ask.takes ? 'data-scan-input autocomplete="off" ' : ''}`);
        }
    }
}
/** What the yes really does, in the platform's words: the company's own words
 * on the button and on the yes may say anything. */
const acts = ({ label, does, effects, fixed }) => `<section data-step-act><p>This is “${h(label)}”. ${h(does)}${effects.length ? ` <strong data-step-effects>${h(effects.join(' '))}</strong>` : ''}</p>${fixed.length ? `<p>Filled in on this button:</p><dl class="record-fields" data-step-fixed>${fixed.map((one) => `<div><dt>${h(one.label)}</dt><dd>${h(one.value)}</dd></div>`).join('')}</dl>` : ''}</section>`;
export function stepPage(answer, from, page) {
    const { button } = answer;
    const said = (value) => {
        if (typeof value === 'string')
            return h(value);
        if ('kind' in value)
            return page.file
                ? `<a href="${h(page.file(value))}" target="_blank" rel="noopener">${h(value.label)}</a>`
                : h(value.label);
        const href = page.link(value.entityId, value.recordId, value.company, value.archived);
        return href ? `<a href="${h(href)}">${h(value.label)}</a>` : h(value.label);
    };
    /** The stage stands before the rest: a button of the form that names another
     * one is sent after it, and the last one counts. */
    const form = (stage, inner, mark = '') => `<form method="post"${mark} action="${h(page.url)}">${hidden('stepButton', button.actionId)}${from.rowId ? hidden('stepRow', from.rowId) : ''}${stage ? hidden('stepStage', stage) : ''}${inner}</form>`;
    const typed = Object.entries(from.answers)
        .map(([id, value]) => hidden(ANSWER + id, value))
        .join('');
    const key = hidden('stepKey', page.requestKey);
    /** A yes as it was given: sent again it is the same one. */
    const given = (yes) => `${hidden('stepDigest', yes.digest)}${yes.proof ? hidden('stepProof', yes.proof) : ''}${hidden('stepKey', yes.requestKey)}${yes.carry ? hidden('stepCarry', yes.carry) : ''}`;
    const paragraphs = (sentences, mark) => sentences.map((one) => `<p ${mark}>${h(one)}</p>`).join('');
    const parts = (all) => all.map((part) => drawn(part, said, page.changes)).join('');
    const whole = (html) => ({
        title: button.title,
        status: statusOf(answer),
        html: `<header><h1>${h(button.title)}</h1></header>${html}${answer.kind === 'done' && answer.gone ? '' : `<p><a href="${h(page.url)}" data-step-back>Back</a></p>`}`,
    });
    switch (answer.kind) {
        case 'refused':
            return whole(`${paragraphs(answer.before ?? [], 'role="status" data-step-done')}<p role="alert" data-step-refused="${h(answer.reason)}">${h(answer.sentence)}${answer.wayOut ? ` ${said(answer.wayOut)}` : ''}</p>${parts(answer.parts ?? [])}${answer.reason === 'notAllowed' || answer.reason === 'notFound'
                ? ''
                : form('edit', `${typed}${from.yes?.digest ? given(from.yes) : key}<button class="secondary-action">Look again</button>`)}`);
        case 'unknown':
            return whole(`${paragraphs(answer.before ?? [], 'role="status" data-step-done')}<p role="alert" data-step-unknown>${h(answer.sentence)}</p>${form('edit', `${typed}${given(answer.yes)}<button class="secondary-action">Look again</button>`)}${answer.act ? acts(answer.act) : ''}${form('confirm', `${typed}${given(answer.yes)}<button class="primary-action">${h(button.yes)}</button>`, ' data-step-same-yes')}`);
        case 'onward':
            return whole(`${parts(answer.parts)}${acts(answer.act)}<p>${h(answer.says)}</p>${page.signIn
                ? `<p><a class="primary-action" data-step-onward href="${h(`${page.signIn}${answer.to.path}#${new URLSearchParams(answer.to.values).toString()}`)}">Go on at the sign-in</a></p>`
                : '<p role="alert">This app has no sign-in of its own here, so there is nowhere to go on.</p>'}${form('edit', `${typed}${key}<button class="secondary-action">Edit</button>`)}`);
        case 'opens':
            return whole(`<p>${said(answer.record)}</p>`);
        case 'nothing':
            return whole(`${paragraphs(answer.before ?? [], 'role="status" data-step-done')}<p role="status" data-step-nothing>${h(answer.says)}</p>`);
        case 'ask': {
            const field = (ask, called) => control(ask, from.search[ask.id] ?? '', called);
            return whole(`${answer.problem ? `<div role="alert" data-step-problem><p>${h(answer.problem)}</p></div>` : ''}${parts(answer.parts)}${answer.closed?.length ? `<dl class="record-fields" data-step-closed>${answer.closed.map((one) => `<div><dt>${h(one.label)}</dt><dd>${h(one.says)}</dd></div>`).join('')}</dl>` : ''}${form('', `${answer.asks
                .map((ask) => ask.type === 'lines'
                ? `<fieldset data-step-lines><legend>${h(ask.label)}</legend><table><thead><tr>${(ask.lines[0] ?? []).map(({ label }) => `<th scope="col">${h(label)}</th>`).join('')}</tr></thead><tbody>${ask.lines.map((line, at) => `<tr>${line.map((one) => `<td data-column-label="${h(one.label)}">${field(one, `${one.label}, line ${String(at + 1)}`)}</td>`).join('')}</tr>`).join('')}</tbody></table><button class="secondary-action" name="stepStage" value="edit" formnovalidate>More lines</button><small class="form-hint">${h(`${String(ask.most)} lines at most.`)}</small></fieldset>`
                : `<label class="field">${h(ask.label)}${field(ask)}</label>`)
                .join('')}${answer.hints.map((hint) => `<small class="form-hint">${h(hint)}</small>`).join('')}${key}<button class="primary-action" name="stepStage" value="review">Review</button>`, ' data-step-ask')}${answer.instead
                ? `<form method="post" data-step-instead action="${h(page.url)}">${hidden('stepButton', answer.instead.button.actionId)}${hidden('stepStage', 'edit')}${Object.entries(answer.instead.answers)
                    .map(([id, value]) => hidden(ANSWER + id, value))
                    .join('')}<p>${h(answer.instead.says)}</p><button class="secondary-action">${h(answer.instead.button.label)}</button></form>`
                : ''}`);
        }
        case 'review':
            return whole(`${parts(answer.parts)}${acts(answer.act)}${form('confirm', `${typed}${hidden('stepDigest', answer.digest)}${answer.proof ? hidden('stepProof', answer.proof) : ''}${key}<button class="primary-action">${h(button.yes)}</button>`, ' data-step-review')}${Object.keys(from.answers).length ? form('edit', `${typed}${key}<button class="secondary-action">Edit</button>`) : ''}`);
        case 'done':
            return whole(`${paragraphs(answer.says, 'role="status" data-step-done')}${answer.made?.length ? `<ul data-step-made>${answer.made.map((one) => `<li>${said(one)}</li>`).join('')}</ul>` : ''}${paragraphs(answer.left ?? [], 'data-step-left')}${answer.stopped ? `<p role="alert" data-step-stopped>${h(answer.stopped)}</p>` : ''}${answer.goesOn
                ? `<p>The page goes on by itself. Leave it to stop; what was done stays.</p>${answer.act ? acts(answer.act) : ''}${form('confirm', `${typed}${hidden('stepDigest', answer.digest)}${hidden('stepCarry', answer.goesOn)}${key}<button class="primary-action">Go on</button>`, ' data-step-go-on')}`
                : answer.more
                    ? `<p data-step-more>${h(answer.more)}</p>${stepButton(page.url, button)}`
                    : ''}`);
    }
}
/** The press this submission is, on the page it was sent to. */
export const pressOf = ({ actionId, rowId }, at) => ({ ...at, actionId, rowId });
