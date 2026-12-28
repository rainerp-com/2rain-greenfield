/**
 * SCAN-1: the reader of a handheld scanner, on every page. A scanner types a
 * code as fast as a machine and ends with Enter or Tab. Such a burst never
 * sends a form, never presses the button that has the focus and never stays in
 * a box that does not take it: the old value comes back, and the code goes its
 * way. The server says which records it names (`scanned`); the page knows which
 * of its boxes take a record of that type (`data-takes`, `data-scan-lines`).
 * Nothing here names a record type, a form or an engine.
 *
 * Typed by hand it is none of this: there are longer waits between the keys.
 *
 * It is a part of the one script of a page (`surface-client.ts`), whose hash
 * the pages pin; a page that has none, such as a bare confirm page, gets it
 * from the server (`withPageScript`): there the focus stands on the yes.
 */
export const SCAN_CLIENT_SCRIPT = String.raw`
(() => {
  // Milliseconds between two keys of a scanner at most, and the fewest signs.
  const GAP = 50;
  const LEAST = 3;
  const isInput = (node) => node instanceof HTMLInputElement;
  const counts = (node) => isInput(node) && (node.type === 'number' || node.inputMode === 'decimal' || node.inputMode === 'numeric');
  const writes = (node) => node instanceof HTMLTextAreaElement || (isInput(node) && ['text', 'search', 'email', 'tel', 'url', 'password'].includes(node.type) && !counts(node));
  const presses = (node) => node instanceof HTMLButtonElement || node instanceof HTMLAnchorElement || (node instanceof Element && node.tagName === 'SUMMARY') || (isInput(node) && ['checkbox', 'radio', 'submit', 'button'].includes(node.type));
  // A box that asks for a code or searches by it: the scan is what it wants.
  const asks = (node) => isInput(node) && (node.hasAttribute('data-scan-input') || node.type === 'search' || !!node.closest('form[role="search"], form[method="get"]'));
  const placeOf = (node) => node instanceof Element ? node.closest('[data-takes]') : null;
  const keep = (node) => node instanceof HTMLSelectElement || isInput(node) || node instanceof HTMLTextAreaElement ? node.value : null;
  const giveBack = ({ target, before }) => {
    if (before === null || !target.isConnected || target.value === before) return;
    target.value = before;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
  };

  let burst = null;
  window.addEventListener('keydown', (event) => {
    const { target, key } = event;
    if (!(target instanceof Element) || event.isComposing) return;
    if (['Shift', 'AltGraph', 'CapsLock'].includes(key)) return;
    const quick = burst !== null && burst.target === target && event.timeStamp - burst.at <= GAP;
    if (key.length === 1 && !event.ctrlKey && !event.metaKey) {
      if (quick) {
        burst.text += key;
        burst.at = event.timeStamp;
        // A space inside a code would press the button that has the focus.
        if (key === ' ' && presses(target)) event.preventDefault();
      } else burst = { target, text: key, at: event.timeStamp, before: keep(target) };
      return;
    }
    const read = quick ? burst : null;
    burst = null;
    if ((key !== 'Enter' && key !== 'Tab') || !read) return;
    if (read.text.trim().length < LEAST) {
      // Too short to tell a hand from a scanner: a number is not sent by it.
      if (key === 'Enter' && counts(target)) event.preventDefault();
      return;
    }
    if (asks(target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!writes(target)) giveBack(read);
    take(read);
  }, true);

  let region = null;
  const say = (words, actions = []) => {
    if (!region) {
      region = document.createElement('div');
      region.className = 'scan-said';
      region.setAttribute('role', 'status');
      region.setAttribute('data-scan-said', '');
      document.body.append(region);
    }
    const text = document.createElement('p');
    text.textContent = words;
    region.replaceChildren(text, ...actions);
    region.hidden = false;
  };
  const button = (label, press) => {
    const made = document.createElement('button');
    made.type = 'button';
    made.className = 'secondary-action';
    made.textContent = label;
    made.addEventListener('click', press);
    return made;
  };
  const quiet = () => { if (region) region.hidden = true; };
  // One question at a time, in the order of the scans.
  const choose = (words, options) => new Promise((resolve) => {
    say(words, [...options.map((one) => button(one.label, () => { quiet(); resolve(one); })), button('None of these', () => { quiet(); resolve(null); })]);
  });

  const editor = () => document.querySelector('form[data-document-editor]');
  const filling = () => editor() || document.querySelector('#surface-record-form, form[data-step-ask], dialog[open] form');
  const selectsFor = (type) => [...document.querySelectorAll('select[data-takes]')].filter((one) => one.dataset.takes === type && !one.disabled);
  const nameOf = (place) => place.getAttribute('data-takes-label') || 'this box';
  /** Every place on this page for a record of the type, the selected box first. */
  const placesFor = (type, focused) => {
    if (focused && focused.isConnected && focused.dataset.takes === type) return [{ label: nameOf(focused), box: focused }];
    const lines = [...document.querySelectorAll('[data-scan-lines]')].flatMap((table) => JSON.parse(table.getAttribute('data-scan-lines')).filter((one) => one.takes === type).map((one) => ({ label: one.label, line: one.field })));
    // A box of a line is that line's; a scan with no box selected adds a line.
    const boxes = [...document.querySelectorAll('[data-reference-field][data-takes]')].filter((one) => one.dataset.takes === type && !one.closest('[data-draft-line]'));
    return [...boxes, ...selectsFor(type)].map((box) => ({ label: nameOf(box), box })).concat(lines);
  };

  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const csrf = () => document.querySelector('meta[name=erp-csrf]')?.content;
  const parsed = async (response) => new DOMParser().parseFromString(await response.text(), 'text/html');

  /** A box of the draft takes the record through the draft's own field answer. */
  const fillField = async (box, record) => {
    for (let turn = 0; box.getAttribute('aria-busy') === 'true' && turn < 60; turn += 1) await pause(50);
    const field = document.getElementById(box.id);
    if (!field) throw new Error('gone');
    await new Promise((resolve) => {
      field.dispatchEvent(new CustomEvent('northstar-scan-take', { bubbles: true, detail: { recordId: record.recordId, done: resolve } }));
    });
  };
  /** The draft counts the record in its lines; the page keeps what was typed
   * meanwhile and shows the lines as the server has them now. */
  const countLine = async (line, record) => {
    const form = editor();
    const sent = new FormData(form);
    const at = new Map([...form.elements].filter((one) => one.name).map((one) => [one.name, one.value]));
    sent.set('draftAction', 'scan:' + line + ':' + record.recordId);
    const token = csrf();
    const response = await fetch(form.action, { method: 'POST', credentials: 'same-origin', redirect: 'error', headers: { ...(token ? { 'x-erp-csrf': token } : {}), 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams([...sent].filter(([, value]) => typeof value === 'string')) });
    const page = await parsed(response);
    const next = page.querySelector('form[data-document-editor]');
    const rows = page.querySelector('.draft-lines-panel');
    const here = document.querySelector('.draft-lines-panel');
    if (!next || !rows || !here) throw new Error('no draft');
    const typed = [...form.elements].filter((one) => one.name && one.type !== 'hidden' && at.has(one.name) && at.get(one.name) !== one.value).map((one) => [one.name, one.value]);
    const focus = document.activeElement?.id;
    for (const name of ['draftVersion', 'draftSession']) form.elements.namedItem(name).value = next.elements.namedItem(name).value;
    here.replaceChildren(...[...rows.childNodes].map((one) => document.importNode(one, true)));
    const told = page.getElementById('draft-editor-live');
    const live = document.getElementById('draft-editor-live');
    if (told && live) live.replaceChildren(...[...told.childNodes].map((one) => document.importNode(one, true)));
    for (const [name, value] of typed) {
      const control = form.elements.namedItem(name);
      if (control instanceof Element && 'value' in control) control.value = value;
    }
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
    form.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const fillSelect = (box, record) => {
    const option = [...box.options].find((one) => one.value === record.recordId);
    if (!option) return say(record.label + ' is not offered for ' + nameOf(box) + '.');
    const before = box.value;
    const set = (value) => {
      box.value = value;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
    };
    set(record.recordId);
    say(nameOf(box) + ': ' + option.textContent + '.', [button('Undo', () => { set(before); say(nameOf(box) + ' is as it was before the scan.'); })]);
  };

  const run = async ({ target, text, before }) => {
    const code = text.trim();
    const at = document.querySelector('meta[name=scan-company]');
    if (!at) return say('“' + code + '” was scanned. This page takes no scans.');
    const query = new URLSearchParams({ scanned: code, ...(at.content ? { scannedFor: at.content } : {}) });
    const response = await fetch('/?' + query, { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    const list = (await parsed(response)).querySelector('[data-scanned]');
    if (!response.ok || !list) throw new Error('no answer');
    const records = [...list.querySelectorAll('a')].map((one) => ({ entityId: one.dataset.entity, recordId: one.dataset.record, label: one.textContent, href: one.getAttribute('href') }));
    const focused = placeOf(target);
    const plain = writes(target) && !focused;
    // Its own search answers what no code or number is: a name typed fast.
    if (focused && writes(target) && !records.length) {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      return;
    }
    // The selected box takes one of them, or one of them has a place here: the
    // others are not meant.
    const fits = focused ? records.filter((one) => one.entityId === focused.dataset.takes) : [];
    const placed = fits.length ? fits : records.filter((one) => placesFor(one.entityId, null).length);
    const meant = placed.length ? placed : records;
    // A text keeps what it was given, unless the code names what has a place.
    if (plain && !placed.length) return;
    if (!meant.length) return say(list.hasAttribute('data-name-only') ? '“' + code + '” is only a part of a name or number. Nothing was changed.' : '“' + code + '” is not on any record you can open.');
    const record = meant.length === 1 ? meant[0] : await choose('“' + code + '” is on several records. Which one?', meant);
    if (!record) return;
    if (focused && writes(target)) giveBack({ target, before });
    const places = placesFor(record.entityId, focused);
    if (!places.length) {
      if (!filling()) return location.assign(record.href);
      const link = document.createElement('a');
      link.href = record.href;
      link.textContent = 'Open it';
      return say(record.label + ' has no place on this form.', [link]);
    }
    const place = places.length === 1 ? places[0] : await choose('Where does ' + record.label + ' go?', places);
    if (!place) return;
    if (writes(target)) giveBack({ target, before });
    quiet();
    if (place.line) return countLine(place.line, record);
    if (place.box.matches('select')) return fillSelect(place.box, record);
    return fillField(place.box, record);
  };
  // One after the other: each scan has one result, and none is lost while the
  // one before is answered. A scan that failed says so; it is never sent again.
  let waiting = Promise.resolve();
  const take = (read) => {
    waiting = waiting.then(() => run(read)).catch(() => {
      say('The scan of “' + read.text.trim() + '” got no answer. Look whether it was taken, then scan again.');
    });
  };
})();`;
