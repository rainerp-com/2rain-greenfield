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
  // Some scanners end with two keys: the second one comes within this time.
  const ENDS = 150;
  const isInput = (node) => node instanceof HTMLInputElement;
  const counts = (node) => isInput(node) && (node.type === 'number' || node.inputMode === 'decimal' || node.inputMode === 'numeric');
  const writes = (node) => node instanceof HTMLTextAreaElement || (isInput(node) && ['text', 'search', 'email', 'tel', 'url', 'password'].includes(node.type) && !counts(node));
  const presses = (node) => node instanceof HTMLButtonElement || node instanceof HTMLAnchorElement || (node instanceof Element && node.tagName === 'SUMMARY') || (isInput(node) && ['checkbox', 'radio', 'submit', 'button'].includes(node.type));
  // A box that asks for a code or searches by it: the scan is what it wants.
  const asks = (node) => isInput(node) && (node.hasAttribute('data-scan-input') || node.type === 'search' || !!node.closest('form[role="search"], form[method="get"]'));
  const placeOf = (node) => node instanceof Element ? node.closest('[data-takes]') : null;
  const keep = (node) => node instanceof HTMLSelectElement || isInput(node) || node instanceof HTMLTextAreaElement ? node.value : null;
  // A half date reads as empty, before and after: a whole one in between clears it.
  const WHOLE = { date: '2000-01-01', month: '2000-01', week: '2000-W01', time: '00:00', 'datetime-local': '2000-01-01T00:00' };
  const giveBack = ({ target, before }) => {
    if (before === null || !target.isConnected) return;
    if (before === '' && target.value === '' && WHOLE[target.type]) {
      target.value = WHOLE[target.type];
      target.value = '';
      return;
    }
    if (target.value === before) return;
    target.value = before;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
  };

  // An address is a code only when it is our own: what stands behind it is.
  const codeIn = (text) => {
    const said = text.trim();
    if (!said.toLowerCase().startsWith(location.origin + '/?code=')) return said;
    try { return new URL(said).searchParams.get('code') || said; } catch { return said; }
  };

  /** Whether a box holds something else than the server put in it. */
  const changed = (one) => {
    if (one instanceof HTMLSelectElement) {
      const options = [...one.options];
      const first = options.some((option) => option.defaultSelected) ? null : one.multiple ? -1 : options.findIndex((option) => !option.disabled);
      return options.some((option, at) => option.selected !== (first === null ? option.defaultSelected : at === first));
    }
    if (isInput(one) && ['checkbox', 'radio'].includes(one.type)) return one.checked !== one.defaultChecked;
    if (isInput(one) && one.type === 'file') return one.files.length > 0;
    return (isInput(one) || one instanceof HTMLTextAreaElement) && one.type !== 'hidden' && one.value !== one.defaultValue;
  };

  let burst = null;
  let endedAt = -Infinity;
  window.addEventListener('keydown', (event) => {
    const { target, key } = event;
    if (!(target instanceof Element) || event.isComposing || !event.isTrusted) return;
    if (['Shift', 'AltGraph', 'CapsLock'].includes(key)) return;
    if (burst === null && (key === 'Enter' || key === 'Tab') && event.timeStamp - endedAt <= ENDS) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    // The box may be replaced while it is typed in: the answer of the scan before.
    if (burst !== null && burst.target !== target && !burst.target.isConnected) Object.assign(burst, { target, before: keep(target) });
    const quick = burst !== null && burst.target === target && event.timeStamp - burst.at <= GAP;
    if (key.length === 1 && !event.ctrlKey && !event.metaKey) {
      if (quick) {
        burst.text += key;
        burst.at = event.timeStamp;
        // A space inside a code would press the button that has the focus, or
        // open the calendar of a day.
        if (key === ' ' && (presses(target) || WHOLE[target.type])) event.preventDefault();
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
    if (asks(target)) {
      // It asks for a code, and a QR code of ours says it behind our address.
      if (codeIn(read.text) !== read.text.trim() && target.value.includes(read.text.trim())) target.value = target.value.replace(read.text.trim(), codeIn(read.text));
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    endedAt = event.timeStamp;
    if (!writes(target)) giveBack(read);
    take(read);
  }, true);

  // What it says and asks with is the page's own markup; nothing is made here.
  const parts = document.querySelector('template[data-scan-parts]');
  let region = null;
  const say = (words, actions = []) => {
    if (!parts) return;
    if (!region) {
      region = parts.content.querySelector('[data-scan-said]').cloneNode(true);
      document.body.append(region);
    }
    const text = document.createElement('p');
    text.textContent = words;
    region.replaceChildren(text, ...actions);
    region.hidden = false;
  };
  const button = (label, press) => {
    const made = parts.content.querySelector('[data-scan-choice]').cloneNode(true);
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
  // While a pop-up stands open only that is looked in: what is behind it waits,
  // with everything that was typed there.
  const popup = () => [...document.querySelectorAll('dialog[open]')].at(-1) || null;
  // Never away from a form somebody is filling: one that is only for that, or
  // any other one with a box that was changed.
  const filling = () => popup() || editor() || document.querySelector('#surface-record-form, form[data-step-ask], form [aria-invalid="true"]') ||
    [...document.querySelectorAll('input, select, textarea')].some((one) => !asks(one) && changed(one));
  const selectsFor = (type) => [...(popup() || document).querySelectorAll('select[data-takes]')].filter((one) => one.dataset.takes === type && !one.disabled);
  const nameOf = (place) => place.getAttribute('data-takes-label') || 'this box';
  /** Every place on this page for a record of the type, the selected box first. */
  const placesFor = (type, focused) => {
    if (focused && focused.isConnected && focused.dataset.takes === type) return [{ label: nameOf(focused), box: focused }];
    const where = popup() || document;
    const lines = [...where.querySelectorAll('[data-scan-lines]')].flatMap((table) => JSON.parse(table.getAttribute('data-scan-lines')).filter((one) => one.takes === type).map((one) => ({ label: one.label, line: one.field })));
    // A box of a line is that line's; a scan with no box selected adds a line.
    const boxes = [...where.querySelectorAll('[data-reference-field][data-takes]')].filter((one) => one.dataset.takes === type && !one.closest('[data-draft-line]'));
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
  /** The draft counts the record in its lines, and the page shows them as the
   * server has them now. It does so only when the answer is a draft that can be
   * filled in; any other answer leaves the page as it is and says why. What was
   * typed and not taken stays: all of it, where the server refused or knew
   * another draft (an answer before was lost); else what was typed meanwhile. */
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
    const own = (name) => form.elements.namedItem(name);
    if (!next || !rows || !here || next.elements.namedItem('draftSession').value !== own('draftSession').value) throw new Error('no draft');
    const version = next.elements.namedItem('draftVersion').value;
    if (!rows.hasAttribute('data-scan-lines')) {
      // Held back or waiting for something else. Where it answered this very
      // page it took nothing, and only counts its answers.
      if (Number(version) === Number(own('draftVersion').value) + 1) own('draftVersion').value = version;
      const why = page.querySelector('[data-editor-paused] p, #draft-editor-live p')?.textContent;
      return say(record.label + ' was not counted, and nothing was changed. ' + (why || 'This page cannot be filled in now.'));
    }
    const typed = [...form.elements].filter((one) => one.name && one.type !== 'hidden' && (response.ok ? at.has(one.name) && at.get(one.name) !== one.value : here.contains(one) && changed(one))).map((one) => [one.name, one.value]);
    const focus = document.activeElement?.id;
    own('draftVersion').value = version;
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
    const code = codeIn(text);
    if (!parts) return;
    const query = new URLSearchParams({ scanned: code, scannedOn: location.search, ...(parts.dataset.company ? { scannedFor: parts.dataset.company } : {}) });
    const response = await fetch('/?' + query, { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    const list = (await parsed(response)).querySelector('[data-scanned]');
    if (!response.ok || !list) throw new Error('no answer');
    const records = [...list.querySelectorAll('a')].map((one) => ({ entityId: one.dataset.entity, recordId: one.dataset.record, label: one.textContent, href: one.getAttribute('href'), starts: JSON.parse(one.dataset.starts || '[]') }));
    const focused = placeOf(target);
    const plain = writes(target) && !focused;
    const partly = list.hasAttribute('data-name-only');
    // Its own search shows what is like it. None of them is taken: that is for
    // the person to do.
    if (focused && writes(target) && !records.length) return say(partly ? '“' + code + '” is only a part of a name or number. Choose the one you mean.' : '“' + code + '” is not on any record you can open. Nothing was chosen.');
    // The selected box takes one of them, or one of them has a place here: the
    // others are not meant.
    const fits = focused ? records.filter((one) => one.entityId === focused.dataset.takes) : [];
    const placed = fits.length ? fits : records.filter((one) => placesFor(one.entityId, null).length || (one.starts.length && !filling()));
    const meant = placed.length ? placed : records;
    // A text keeps what it was given, unless the code names what has a place.
    if (plain && !placed.length) return;
    if (!meant.length) return say(partly ? '“' + code + '” is only a part of a name or number. Nothing was changed.' : '“' + code + '” is not on any record you can open.');
    const record = meant.length === 1 ? meant[0] : await choose('“' + code + '” is on several records. Which one?', meant);
    if (!record) return;
    if (focused && writes(target)) giveBack({ target, before });
    // What the company lets a scan start comes before a place on the page, but
    // never takes a person away from what they are filling in.
    if (record.starts.length && !fits.length && !filling()) {
      const start = record.starts.length === 1 ? record.starts[0] : await choose('What about ' + record.label + '?', record.starts);
      if (!start) return;
      if (writes(target)) giveBack({ target, before });
      return location.assign(start.href);
    }
    const places = placesFor(record.entityId, focused);
    if (!places.length) {
      if (!filling()) return location.assign(record.href);
      const link = document.createElement('a');
      link.href = record.href;
      link.textContent = 'Open it';
      // Beside this page, which keeps what is typed in it.
      link.target = '_blank';
      link.rel = 'noopener';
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
  // The camera has a window of its own, the only one that may use it. It says the
  // code it read and nothing else, and this page takes it as any other scan.
  const camera = document.querySelector('[data-scan-camera]');
  if (camera && parts && 'BroadcastChannel' in window && window.isSecureContext) {
    camera.hidden = false;
    // The box that was selected stays so: it is what the scan is for.
    camera.addEventListener('mousedown', (event) => event.preventDefault());
    let channel = null;
    camera.addEventListener('click', () => {
      const at = document.activeElement || document.body;
      const id = crypto.randomUUID();
      if (channel) channel.close();
      channel = new BroadcastChannel('northstar-scan-' + id);
      channel.onmessage = ({ data }) => {
        const text = data && typeof data.code === 'string' ? data.code.slice(0, 2000) : '';
        if (text.trim().length < LEAST) return;
        const target = at.isConnected ? at : document.body;
        if (asks(target)) {
          target.value = codeIn(text);
          target.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        take({ target, text, before: keep(target) });
      };
      window.open('/scan-camera#' + id, '_blank');
    });
  }
  // One after the other: each scan has one result, and none is lost while the
  // one before is answered. A scan that failed says so; it is never sent again.
  let waiting = Promise.resolve();
  const take = (read) => {
    waiting = waiting.then(() => run(read)).catch(() => {
      say('“' + read.text.trim() + '” could not be looked up, or its answer got lost. Look whether it was taken, then scan again.');
    });
  };
})();`;
