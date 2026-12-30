/** Runs in the page: every misalignment found, as one line each. */
export function measureAlignment() {
    const failures = [];
    const near = (a, b) => Math.abs(a - b) <= 1;
    // A closed disclosure's content is skipped -- except the List's filter,
    // whose content is painted on a wide screen (measured by its box).
    const skipped = (element) => {
        const closed = element.closest('details:not([open]):not([data-list-filter])');
        return (!!closed && !closed.querySelector(':scope > summary')?.contains(element));
    };
    const visible = (element) => {
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return (
        // A visually hidden heading (1px, clipped) is for assistive tech only.
        box.width > 1 &&
            box.height > 1 &&
            style.visibility !== 'hidden' &&
            !element.closest('[hidden]') &&
            !skipped(element));
    };
    const describe = (element) => `${element.tagName.toLowerCase()}${element.getAttribute('name') ? `[name=${element.getAttribute('name')}]` : ''}${element.className && typeof element.className === 'string' ? `.${element.className.split(' ')[0]}` : ''} "${(element.textContent ?? '').trim().slice(0, 24)}"`;
    const ink = (element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getBoundingClientRect();
    };
    /** Where an element's own words end, without what only a reader hears and
     * without a rule's word beside the figure. */
    const wordsEnd = (element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const ends = [];
        while (walker.nextNode()) {
            const text = walker.currentNode;
            if (!text.textContent?.trim() ||
                text.parentElement?.closest('.sr-only, .status-pill'))
                continue;
            const range = document.createRange();
            range.selectNodeContents(text);
            ends.push(range.getBoundingClientRect().right);
        }
        return Math.max(...ends);
    };
    /** Controls that overlap vertically are on one line: same top and bottom. */
    const sameLine = (where, controls) => {
        const shown = controls.filter(visible);
        for (let i = 0; i < shown.length; i++)
            for (let j = i + 1; j < shown.length; j++) {
                const a = shown[i].getBoundingClientRect();
                const b = shown[j].getBoundingClientRect();
                const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                if (overlap <= 0)
                    continue;
                if (!near(a.top, b.top) || !near(a.bottom, b.bottom))
                    failures.push(`${where}: ${describe(shown[i])} [${a.top.toFixed(1)}-${a.bottom.toFixed(1)}] and ${describe(shown[j])} [${b.top.toFixed(1)}-${b.bottom.toFixed(1)}] share a line but not a top and bottom`);
            }
    };
    // 1. Filter rows: search, filters, sort, Apply, Clear and Export.
    // The List's row holds Export beside the form (`.list-bar`); the map's
    // filter row is a `.list-controls` of its own.
    for (const row of document.querySelectorAll('.list-bar, .list-controls'))
        sameLine('filter row', [
            ...row.querySelectorAll('input:not([type=hidden]), select, button, a'),
        ]);
    // Button rows: a heading's actions, a command bar, a form's save row.
    for (const row of document.querySelectorAll('.surface-heading__actions, .list-controls__actions, [data-save-boundary], .customize-actions, form[data-customize-form] > div'))
        sameLine('button row', [
            ...row.querySelectorAll(':scope > :is(a, button), :scope > form > button'),
        ]);
    // 2. Numeric columns: the header's text ends where the figures end; the
    // figures use tabular digits.
    for (const table of document.querySelectorAll('main table')) {
        if (!visible(table))
            continue;
        const head = table.querySelector('thead');
        if (!head || getComputedStyle(head).position === 'absolute')
            continue;
        const headers = [...head.querySelectorAll('th')];
        headers.forEach((th, index) => {
            if (th.getAttribute('data-cell-kind') !== 'number')
                return;
            const cells = [...table.querySelectorAll('tbody tr')]
                .map((row) => row.children[index])
                .filter((cell) => !!cell && visible(cell) && (cell.textContent ?? '').trim() !== '');
            for (const cell of cells) {
                if (!near(wordsEnd(cell), wordsEnd(th)))
                    failures.push(`numeric column "${th.textContent?.trim()}": header ends at ${wordsEnd(th).toFixed(1)}, figure "${cell.textContent?.trim()}" at ${wordsEnd(cell).toFixed(1)}`);
                if (!getComputedStyle(cell).fontVariantNumeric.includes('tabular-nums'))
                    failures.push(`numeric column "${th.textContent?.trim()}" does not use tabular figures`);
            }
        });
    }
    // 3. Status pills sit on their row's centre line.
    for (const pill of document.querySelectorAll('main td .status-pill')) {
        if (!visible(pill))
            continue;
        const row = pill.closest('tr');
        if (getComputedStyle(row).display !== 'table-row')
            continue;
        const a = pill.getBoundingClientRect();
        const b = row.getBoundingClientRect();
        if (Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) > 1)
            failures.push(`status pill "${pill.textContent?.trim()}" is ${((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2).toFixed(1)}px off its row's centre`);
    }
    // 4. Field grids: labels start together per column; a grid row's labels
    // and values share their tops.
    for (const grid of document.querySelectorAll('main :is(dl.record-fields, dl.composition-header-facts, dl.key-fact-grid, .form-fields:not(table))')) {
        if (!visible(grid) || getComputedStyle(grid).display !== 'grid')
            continue;
        const items = [...grid.children].filter(visible);
        const label = (item) => item.matches('div')
            ? item.querySelector(':scope > dt')
            : item.querySelector(':scope label, :scope .form-field__label');
        const value = (item) => item.matches('div')
            ? item.querySelector(':scope > dd')
            : item.querySelector(':scope input:not([type=hidden]), :scope select');
        const columns = new Map();
        const rows = new Map();
        for (const item of items) {
            const box = item.getBoundingClientRect();
            const key = Math.round(box.left);
            const labelElement = label(item);
            if (!labelElement || !visible(labelElement))
                continue;
            columns.set(key, [
                ...(columns.get(key) ?? []),
                labelElement.getBoundingClientRect().left,
            ]);
            const top = Math.round(box.top);
            rows.set(top, [...(rows.get(top) ?? []), item]);
        }
        for (const [left, lefts] of columns)
            if (lefts.some((x) => !near(x, lefts[0])))
                failures.push(`field grid column at ${left}: label lefts ${lefts.map((x) => x.toFixed(1)).join(', ')}`);
        for (const [top, row] of rows) {
            const labels = row.map(label).filter((e) => !!e);
            const values = row
                .map(value)
                .filter((e) => !!e && visible(e));
            for (const set of [labels, values])
                if (set.some((e) => !near(e.getBoundingClientRect().top, set[0].getBoundingClientRect().top)))
                    failures.push(`field grid row at ${top}: ${set.map(describe).join(', ')} do not share a top`);
        }
    }
    // A required mark stays on its label's line.
    for (const mark of document.querySelectorAll('main label abbr[title], main [data-required-mark]')) {
        if (!visible(mark))
            continue;
        const labelBox = mark.closest('label, .form-field__label');
        const lines = labelBox.getClientRects();
        if (mark.getBoundingClientRect().top >
            (lines[0]?.top ?? 0) + parseFloat(getComputedStyle(labelBox).lineHeight))
            failures.push(`required mark of ${describe(labelBox)} wraps below it`);
    }
    // 5. Cards: a card's heading starts the same distance inside its edge in
    // every card (a card that nests its padding, such as the linked-documents
    // rail, is measured at its own heading).
    const insets = new Map();
    for (const panel of document.querySelectorAll('main section.panel')) {
        if (!visible(panel) || panel.parentElement?.closest('section.panel'))
            continue;
        const heading = [
            ...panel.querySelectorAll(':scope > :is(h2, h3, header, .panel__heading, .composition-collection-heading) , :scope > :is(header, .panel__heading, .composition-collection-heading) :is(h2, h3)'),
        ].find((element) => visible(element) && getComputedStyle(element).position !== 'absolute');
        if (!heading)
            continue;
        const inset = Math.round(ink(heading).left - panel.getBoundingClientRect().left);
        insets.set(inset, describe(heading));
    }
    if (insets.size > 1)
        failures.push(`cards start their headings at different insets: ${[...insets].map(([inset, where]) => `${inset} (${where})`).join(', ')}`);
    // 6. Small words take no line of their own: a title's state is level with
    // the title's last line; Clear, a unit and a rule's word with their field.
    const middle = (box) => (box.top + box.bottom) / 2;
    for (const pill of document.querySelectorAll('main .surface-heading--slot .status-pill')) {
        const title = pill.closest('.surface-heading--slot').querySelector('h1');
        if (!title || !visible(pill) || !visible(title))
            continue;
        const lines = document.createRange();
        lines.selectNodeContents(title);
        const last = [...lines.getClientRects()].at(-1);
        const box = pill.getBoundingClientRect();
        // On a narrow screen the state may wrap below a long title.
        if (box.top < last.bottom && Math.abs(middle(box) - middle(last)) > 4)
            failures.push(`state "${pill.textContent?.trim()}" is ${(middle(box) - middle(last)).toFixed(1)}px off its title's line`);
    }
    for (const [small, of] of [
        ['.form-empty-intent > summary', 'label > span, .form-field__label'],
        ['.field-unit', 'input'],
    ])
        for (const word of document.querySelectorAll(`main .form-field ${small}`)) {
            const about = word.closest('.form-field').querySelector(of);
            if (!about || !visible(word) || !visible(about))
                continue;
            const off = middle(word.getBoundingClientRect()) -
                middle(about.getBoundingClientRect());
            for (const control of word
                .closest('.form-field')
                .querySelectorAll('input:not([type=hidden]), select, textarea')) {
                const box = control.getBoundingClientRect();
                // A phone's tap area may reach past the word itself.
                const text = ink(word);
                if (visible(control) &&
                    Math.min(text.right, box.right) - Math.max(text.left, box.left) > 1 &&
                    Math.min(text.bottom, box.bottom) - Math.max(text.top, box.top) > 1)
                    failures.push(`${describe(word)} stands on ${describe(control)}`);
            }
            if (Math.abs(off) > 4)
                failures.push(`${describe(word)} is ${off.toFixed(1)}px off the line of ${describe(about)}`);
        }
    // 7. A field with nothing in it waits until all fields are asked for.
    for (const field of document.querySelectorAll('main [data-field-quiet]')) {
        const all = field
            .closest('.composition-facts, [data-composition-fields], [data-show-fields-scope]')
            ?.querySelector('details.show-all-fields');
        if (all && !all.hasAttribute('open') && visible(field))
            failures.push(`empty field ${describe(field)} shows before it is asked`);
    }
    // 8. The joined parts of a record's sheet close it: a top edge on the first
    // and round corners at both ends.
    const parts = [
        ...document.querySelectorAll('main :is(.composition-facts, .composition-collection:not([data-composition-rail]), [data-composition-fields])'),
    ].filter(visible);
    const corner = getComputedStyle(document.documentElement)
        .getPropertyValue('--r-lg')
        .trim();
    if (parts.length > 0 && corner !== '0px') {
        const first = getComputedStyle(parts[0]);
        const last = getComputedStyle(parts.at(-1));
        if (first.borderTopWidth === '0px' ||
            first.borderTopLeftRadius === '0px' ||
            last.borderBottomLeftRadius === '0px')
            failures.push(`the sheet from ${describe(parts[0])} to ${describe(parts.at(-1))} is open at an end`);
    }
    return failures;
}
