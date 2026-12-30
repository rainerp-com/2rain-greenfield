/**
 * NARROW-SCREENS-1: what makes a page hard to use on a phone or a small
 * tablet, measured on the rendered page, one line per finding. It knows no
 * record type and no page: every rule is about any control or any box.
 *
 * Runs in the page (Playwright serializes it), so it closes over nothing.
 */
export function measureNarrow() {
    const findings = [];
    const TAP = 44;
    const root = document.documentElement;
    const width = root.clientWidth;
    const text = (value) => (value ?? '').replaceAll(/\s+/gu, ' ').trim();
    const describe = (element) => `${element.tagName.toLowerCase()}${element.getAttribute('name') ? `[name=${element.getAttribute('name')}]` : ''}${typeof element.className === 'string' && element.className ? `.${element.className.split(' ')[0]}` : ''} "${text(element.textContent).slice(0, 32)}"`;
    // An open dialog or menu is all a person can use until it is closed.
    const scope = document.querySelector('dialog:modal') ??
        document.querySelector('.app-shell:has(.shell-menu[open]) .sidebar') ??
        document.querySelector('.shell-account[open] > .shell-account__menu') ??
        document.body;
    /** Kept for a screen reader only: clipped to nothing, or inside such a box. */
    const spoken = (element) => {
        for (let box = element; box && box !== document.body; box = box.parentElement) {
            const style = getComputedStyle(box);
            const size = box.getBoundingClientRect();
            if (style.clipPath === 'inset(50%)' ||
                (style.overflowX === 'hidden' && size.width <= 1 && size.height <= 1))
                return true;
        }
        return false;
    };
    const visible = (element) => {
        const box = element.getBoundingClientRect();
        return (box.width > 1 &&
            box.height > 1 &&
            !spoken(element) &&
            element.checkVisibility({
                visibilityProperty: true,
                opacityProperty: true,
                contentVisibilityAuto: true,
            }));
    };
    /** The nearest box that scrolls sideways inside itself, or hides content. */
    const clipper = (element) => {
        for (let box = element.parentElement; box && box !== document.body; box = box.parentElement)
            if (getComputedStyle(box).overflowX !== 'visible')
                return box;
        return null;
    };
    // 1. The page itself never scrolls sideways.
    if (root.scrollWidth > width)
        findings.push(`sideways: the page is ${String(root.scrollWidth)} wide in ${String(width)}`);
    // 2. Nothing pokes out of the page, past the edge of an open sheet, or is
    // cut off by a box that cannot scroll. Only a box made to scroll sideways
    // (a table's own wrapper, a named region) excuses what it holds; a sheet,
    // which scrolls down, does not, and nothing does on a page that posts.
    const sheet = scope.matches('dialog') ? scope.getBoundingClientRect() : null;
    const left = sheet ? Math.max(sheet.left, 0) : 0;
    const right = sheet ? Math.min(sheet.right, width) : width;
    if (sheet && scope.scrollWidth > scope.clientWidth + 1)
        findings.push(`sideways: the sheet is ${String(scope.scrollWidth)} wide in ${String(scope.clientWidth)}`);
    for (const element of scope.querySelectorAll('*')) {
        if (!visible(element) || element.closest('svg'))
            continue;
        const box = element.getBoundingClientRect();
        const around = clipper(element);
        const scrolls = around?.matches('.data-table-wrap,.print-table,pre,[role=region]') &&
            /auto|scroll/u.test(getComputedStyle(around).overflowX) &&
            !element.closest('[data-confirmation-step]');
        if (scrolls)
            continue;
        if (box.right > right + 1 || box.left < left - 1)
            findings.push(`outside: ${describe(element)} spans ${box.left.toFixed(0)}-${box.right.toFixed(0)} of ${left.toFixed(0)}-${right.toFixed(0)}`);
        const style = getComputedStyle(element);
        if (style.overflowX !== 'visible' &&
            !/auto|scroll/u.test(style.overflowX) &&
            style.textOverflow !== 'ellipsis' &&
            !element.matches('input,select,textarea') &&
            element.scrollWidth > element.clientWidth + 1)
            findings.push(`cut off: ${describe(element)} shows ${String(element.clientWidth)} of ${String(element.scrollWidth)}`);
    }
    const controls = [
        ...scope.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=option],[role=combobox]'),
    ].filter(visible);
    const labelled = (control) => [...(control.labels ?? [])].filter(visible);
    for (const control of controls) {
        // 3. A finger-sized target. A tick box counts with the label that toggles
        // it. A link inside a sentence keeps its line (WCAG 2.5.8, inline).
        const inline = control.matches('a') &&
            getComputedStyle(control).display === 'inline' &&
            text(control.parentElement?.textContent) !== text(control.textContent);
        if (!inline) {
            const boxes = [
                control,
                ...(control.matches('[type=checkbox],[type=radio]')
                    ? labelled(control)
                    : []),
            ].map((target) => target.getBoundingClientRect());
            const high = Math.max(...boxes.map((box) => box.height));
            const wide = Math.max(...boxes.map((box) => box.width));
            if (high < TAP - 0.5 || wide < TAP - 0.5)
                findings.push(`small: ${describe(control)} is ${wide.toFixed(0)}x${high.toFixed(0)}`);
        }
        // The words on it stay on it.
        if (!control.matches('input,select,textarea') && !inline) {
            const range = document.createRange();
            range.selectNodeContents(control);
            const words = range.getBoundingClientRect();
            const box = control.getBoundingClientRect();
            const kept = [control, ...control.querySelectorAll('*')].some((part) => getComputedStyle(part).textOverflow === 'ellipsis');
            if (!kept && (words.right > box.right + 1 || words.left < box.left - 1))
                findings.push(`cut off: the words of ${describe(control)} are ${words.width.toFixed(0)} wide in ${box.width.toFixed(0)}`);
        }
        // A button's word is never broken in the middle.
        if (control.matches('button,.button,.primary-action,.secondary-action')) {
            const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode())
                for (const word of (node.textContent ?? '').matchAll(/[^\s\-/]+/gu)) {
                    const range = document.createRange();
                    range.setStart(node, word.index);
                    range.setEnd(node, word.index + word[0].length);
                    const lines = new Set([...range.getClientRects()].map((part) => Math.round(part.top)));
                    if (lines.size > 1)
                        findings.push(`broken word: "${word[0]}" in ${describe(control)}`);
                }
        }
        // 4. A name a screen reader can say.
        const by = control
            .getAttribute('aria-labelledby')
            ?.split(/\s+/u)
            .map((id) => document.getElementById(id)?.textContent)
            .join(' ');
        const name = text(by) ||
            text(control.getAttribute('aria-label')) ||
            text([...(control.labels ?? [])]
                .map((label) => label.textContent)
                .join(' ')) ||
            (control.matches('input,select,textarea')
                ? ''
                : text(control.textContent)) ||
            text(control.getAttribute('title'));
        if (!name)
            findings.push(`unnamed: ${describe(control)}`);
        // 5. Typing: text a phone does not zoom into, and the right keyboard.
        if (control.matches('input:not([type=checkbox],[type=radio],[type=file],[type=submit],[type=button],[type=range],[type=color]),select,textarea')) {
            const size = parseFloat(getComputedStyle(control).fontSize);
            if (size < 16)
                findings.push(`zooms: ${describe(control)} is set in ${String(size)}px`);
        }
        if (control.matches('input:is([type=number],[data-cell-kind=number] *)') &&
            !/^(?:decimal|numeric)$/u.test(control.getAttribute('inputmode') ?? ''))
            findings.push(`keyboard: ${describe(control)} asks for no number pad`);
    }
    // 6. Reached by keyboard or by a tap, a control is not under a stuck bar.
    // The same step a browser takes on focus: the least scroll that shows it.
    for (const control of controls) {
        if (control.matches(':disabled'))
            continue;
        control.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        const box = control.getBoundingClientRect();
        const x = Math.min(Math.max(box.left + box.width / 2, 1), width - 1);
        // Its middle, and just inside its top and bottom edge.
        const inset = Math.min(6, box.height / 4);
        for (const y of [
            box.top + Math.min(box.height / 2, root.clientHeight / 2),
            box.top + inset,
            box.bottom - inset,
        ]) {
            const top = document.elementFromPoint(x, y);
            if (top &&
                !control.contains(top) &&
                !top.contains(control) &&
                // The open choices of a picker lie over the fields below on purpose.
                !top.closest('[role=listbox],.reference-results') &&
                !labelled(control).some((label) => label.contains(top))) {
                findings.push(`covered: ${describe(control)} by ${describe(top)}`);
                break;
            }
        }
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    return [...new Set(findings)];
}
/** The two widths, as a touch device reports them. */
export const NARROW_DEVICES = [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
].map((viewport) => ({ viewport, hasTouch: true, isMobile: true }));
/** Measure; a page that moves on meanwhile is measured where it arrives. */
async function settled(page, tries = 3) {
    try {
        // tsx keeps function names through a helper the page does not have.
        await page.evaluate('globalThis.__name ??= (value) => value');
        return await page.evaluate(measureNarrow);
    }
    catch (error) {
        if (tries === 0 || !/context was destroyed/u.test(String(error)))
            throw error;
        await page.waitForLoadState('networkidle');
        return settled(page, tries - 1);
    }
}
/**
 * Measure a page once it has settled, collecting `<step> at <width>: <what>`.
 * With NARROW_SCREENS_OUT set, each step's picture is written there.
 */
export function narrowObserver(page, findings) {
    let step = 0;
    return async (name) => {
        const width = page.viewportSize().width;
        await page.waitForLoadState('networkidle');
        if (process.env.NARROW_SCREENS_OUT)
            await page.screenshot({
                path: `${process.env.NARROW_SCREENS_OUT}/${String(width)}-${String(++step).padStart(2, '0')}-${name.replaceAll(/[^a-z]+/giu, '-')}.png`,
                fullPage: true,
            });
        for (const finding of await settled(page))
            findings.push(`${name} at ${String(width)}: ${finding}`);
    };
}
