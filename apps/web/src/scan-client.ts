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
 * No scan is lost without a word. One that opens another page keeps those after
 * it in this tab, for this person and this company; the next page takes them in
 * their order, or names them as not taken.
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
    if (asks(target) && !leaving) {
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

  // PARTNER-CODES-1: a code typed by hand beside a list to choose from: it is
  // looked up as a scan is, for that list, and never sent with the form.
  document.addEventListener('keydown', (event) => {
    const box = event.target instanceof Element && event.target.matches('[data-finds-code]') ? event.target : null;
    if (!box || event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    const list = box.closest('[data-relation-id]')?.querySelector('select[data-takes]');
    const text = box.value;
    if (!list || !text.trim()) return;
    box.value = '';
    take({ target: list, text, before: keep(list) });
  });

  // What it says and asks with is the page's own markup; nothing is made here.
  const parts = document.querySelector('template[data-scan-parts]');
  let region = null;
  let sayings = [];
  const button = (label, press) => {
    const made = parts.content.querySelector('[data-scan-choice]').cloneNode(true);
    made.textContent = label;
    made.addEventListener('click', press);
    return made;
  };
  const show = () => {
    if (!region) {
      if (!sayings.length) return;
      region = parts.content.querySelector('[data-scan-said]').cloneNode(true);
      document.body.append(region);
    }
    region.replaceChildren(...sayings.flatMap(({ nodes }) => nodes), ...(sayings.some(({ stays }) => stays) ? [button('Close', () => { sayings = []; show(); })] : []));
    region.hidden = !sayings.length;
  };
  const quiet = () => { sayings = sayings.filter(({ stays }) => stays); show(); };
  // What was not taken stays to be read while other scans go on: until somebody
  // closes it.
  const say = (words, actions = [], stays = false) => {
    if (!parts) return;
    const text = document.createElement('p');
    text.textContent = words;
    sayings = [...sayings.filter((one) => one.stays), { nodes: [text, ...actions], stays }];
    show();
  };
  const notTaken = (words, actions = []) => say(words, actions, !!current?.kept || queue.length > 0);
  const linkTo = (href, label) => {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = label;
    // Beside this page, which keeps what is typed in it.
    link.target = '_blank';
    link.rel = 'noopener';
    return link;
  };

  // The scans that wait, the one that is looked up now, and the page that one
  // of them opens: until it is there this page takes no other.
  let queue = [];
  let current = null;
  let leaving = null;
  const WAITS = 'northstar-scans';
  // Longer than this nobody knows any more what a scan was meant for.
  const LONGEST = 3 * 60_000;
  // A page that is not there by then does not come.
  const OPENS = 30_000;
  const whose = { person: document.querySelector('[data-principal]')?.getAttribute('data-principal') || '', company: parts?.dataset.company || '' };
  const read = (key) => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
  const write = (key, value) => { try { value === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
  /** Keeps scans for the next page of this tab; false: it could not. */
  const keepFor = (scans) => {
    if (!scans.length) return true;
    const kept = read(WAITS);
    const mine = kept && kept.person === whose.person && kept.company === whose.company ? kept.scans : [];
    return write(WAITS, { ...whose, scans: [...mine, ...scans.map(({ text, why }) => ({ text, why, at: Date.now() }))] });
  };
  const named = (scans) => scans.map(({ text }) => '“' + text.trim() + '”').join(', ');
  const nameLost = (scans, words) => { if (scans.length) say(words.replace('%', named(scans)), [], true); };
  /** Opens a page: what is scanned from here on is for that one. */
  const leave = (href) => {
    const rest = queue;
    queue = [];
    current = null;
    leaving = setTimeout(() => {
      leaving = null;
      const kept = read(WAITS);
      write(WAITS, null);
      say('The page did not open. Scan again, or reload this page.');
      nameLost(kept?.scans ?? [], 'Not taken: %.');
    }, OPENS);
    if (!keepFor(rest)) nameLost(rest, 'Not taken: %. Scan again on the next page.');
    location.assign(href);
  };
  // One question at a time, in the order of the scans.
  const choose = (words, options) => new Promise((resolve) => {
    const asked = current;
    if (asked) asked.asked = true;
    const answered = (one) => { if (asked) asked.asked = false; quiet(); resolve(one); };
    say(words, [...options.map((one) => button(one.label, () => answered(one))), button('None of these', () => answered(null))]);
  });

  const editor = () => document.querySelector('form[data-document-editor]');
  // While a pop-up stands open only that is looked in: what is behind it waits,
  // with everything that was typed there.
  const popup = () => [...document.querySelectorAll('dialog[open]')].at(-1) || null;
  // Never away from a form somebody is filling: one that is only for that, or
  // any other one with a box that was changed.
  // Nor away from what is typed in a page of ours that stands beside this one.
  const besideTyped = () => [...document.querySelectorAll('iframe')].some((one) => { try { return one.contentWindow.northstarTyped?.() === true; } catch { return false; } });
  const filling = () => popup() || editor() || document.querySelector('#surface-record-form, form[data-step-ask], form [aria-invalid="true"]') ||
    [...document.querySelectorAll('input, select, textarea')].some((one) => !asks(one) && changed(one)) || besideTyped();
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

  /** What the form names already: whose code it is may rest on that. A line that
   * names one of a type is asked before the boxes above it. */
  const namedHere = (target) => {
    const line = target instanceof Element ? target.closest('[data-draft-line]') : null;
    const of = (box) => [box.dataset.takes, box.matches('select') ? box.value : box.querySelector('[data-reference-value]')?.value];
    const all = [...(popup() || document).querySelectorAll('[data-takes]')];
    const own = all.filter((one) => line && line.contains(one)).map(of).filter(([, id]) => id);
    const above = all.filter((one) => !one.closest('[data-draft-line]')).map(of).filter(([type, id]) => id && !own.some((one) => one[0] === type));
    return [...own, ...above].slice(0, 20);
  };

  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const csrf = () => document.querySelector('meta[name=erp-csrf]')?.content;
  const parsed = async (response) => new DOMParser().parseFromString(await response.text(), 'text/html');

  /** PARTNER-CODES-1: the note of the draft says whose code it was, too. */
  const tellWhose = (where, record) => {
    const words = record.found && where?.querySelector('[data-scan-did] p');
    if (words) words.append(record.found);
  };
  /** A box of the draft takes the record through the draft's own field answer. */
  const fillField = async (box, record) => {
    for (let turn = 0; box.getAttribute('aria-busy') === 'true' && turn < 60; turn += 1) await pause(50);
    const field = document.getElementById(box.id);
    if (!field) throw new Error('gone');
    if (current) current.sent = true;
    await new Promise((resolve) => {
      field.dispatchEvent(new CustomEvent('northstar-scan-take', { bubbles: true, detail: { recordId: record.recordId, done: resolve } }));
    });
    tellWhose(document, record);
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
    sent.set('draftAction', 'scan:' + line + ':' + record.recordId + (record.number ? ':' + encodeURIComponent(record.number) : ''));
    const token = csrf();
    if (current) current.sent = true;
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
      return notTaken(record.label + ' was not counted, and nothing was changed. ' + (why || 'This page cannot be filled in now.'));
    }
    const typed = [...form.elements].filter((one) => one.name && one.type !== 'hidden' && (response.ok ? at.has(one.name) && at.get(one.name) !== one.value : here.contains(one) && changed(one))).map((one) => [one.name, one.value]);
    const focus = document.activeElement?.id;
    own('draftVersion').value = version;
    here.replaceChildren(...[...rows.childNodes].map((one) => document.importNode(one, true)));
    const told = page.getElementById('draft-editor-live');
    const live = document.getElementById('draft-editor-live');
    tellWhose(told, record);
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
    if (!option) return notTaken(record.label + ' is not offered for ' + nameOf(box) + '.');
    const before = box.value;
    const set = (value) => {
      box.value = value;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
    };
    set(record.recordId);
    say(nameOf(box) + ': ' + option.textContent + '.' + (record.number ? ' The number ' + record.number + ' is kept nowhere by that box.' : '') + record.found, [button('Undo', () => { set(before); say(nameOf(box) + ' is as it was before the scan.'); })]);
  };

  const run = async (one) => {
    const { target, text, before, kept, camera } = one;
    const code = codeIn(text);
    const query = new URLSearchParams({ scanned: code, scannedOn: location.search, ...(parts.dataset.company ? { scannedFor: parts.dataset.company } : {}) });
    for (const [type, id] of namedHere(target)) query.append('scannedWith', type + ' ' + id);
    const response = await fetch('/?' + query, { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    const list = (await parsed(response)).querySelector('[data-scanned]');
    // The page was left meanwhile, and the next one named it.
    if (one.told) return;
    if (!response.ok || !list) throw new Error('no answer');
    const records = [...list.querySelectorAll('a')].map((one) => ({ entityId: one.dataset.entity, recordId: one.dataset.record, number: one.dataset.number || '', found: one.dataset.said ? ' Found as ' + one.dataset.said + '.' : '', label: one.textContent, href: one.getAttribute('href'), starts: JSON.parse(one.dataset.starts || '[]') }));
    const focused = placeOf(target);
    const plain = writes(target) && !focused;
    const partly = list.hasAttribute('data-name-only');
    // Its own search shows what is like it. None of them is taken: that is for
    // the person to do.
    if (focused && writes(target) && !records.length) return notTaken(partly ? '“' + code + '” is only a part of a name or number. Choose the one you mean.' : '“' + code + '” is not on any record you can open. Nothing was chosen.');
    // The selected box takes one of them, or one of them has a place here: the
    // others are not meant.
    const fits = focused ? records.filter((one) => one.entityId === focused.dataset.takes) : [];
    const placed = fits.length ? fits : records.filter((one) => placesFor(one.entityId, null).length || (one.starts.length && !filling()));
    const meant = placed.length ? placed : records;
    // A text keeps what it was given, unless the code names what has a place.
    // The camera typed nothing there.
    if (plain && !placed.length) return camera ? notTaken('“' + code + '” has no place on this page. Nothing was changed.') : undefined;
    if (!meant.length) return notTaken(partly ? '“' + code + '” is only a part of a name or number. Nothing was changed.' : '“' + code + '” is not on any record you can open.');
    const record = meant.length === 1 ? meant[0] : await choose('“' + code + '” is on several records. Which one?', meant);
    if (!record) return;
    if (focused && writes(target)) giveBack({ target, before });
    // What the company lets a scan start comes before a place on the page, but
    // never takes a person away from what they are filling in.
    // One that waited for this page takes nobody away from what the scan
    // before it opened.
    const stays = kept && new URLSearchParams(location.search).has('start');
    if (record.starts.length && !fits.length && !filling() && !stays) {
      const start = record.starts.length === 1 ? record.starts[0] : await choose('What about ' + record.label + '?', record.starts);
      if (!start) return;
      if (writes(target)) giveBack({ target, before });
      return leave(start.href);
    }
    const places = placesFor(record.entityId, focused);
    if (!places.length) {
      if (kept && !filling()) return notTaken(record.label + ' was scanned while this page opened. It has no place here.', [linkTo(record.href, 'Open it')]);
      if (!filling()) return leave(record.href);
      return notTaken(record.label + ' has no place on this form.', [linkTo(record.href, 'Open it')]);
    }
    const place = places.length === 1 ? places[0] : await choose('Where does ' + record.label + ' go?', places);
    if (!place) return;
    if (writes(target)) giveBack({ target, before });
    quiet();
    if (place.line) return countLine(place.line, record);
    if (place.box.matches('select')) return fillSelect(place.box, record);
    await fillField(place.box, record);
    // This box takes the record: which one of it was scanned goes nowhere.
    if (record.number) say(place.label + ' is filled. The number ' + record.number + ' is kept nowhere by that box.' + record.found);
  };
  // One after the other: each scan has one result, and none is lost while the
  // one before is answered. A scan that failed says so; it is never sent again.
  const work = async () => {
    while (queue.length && !current && !leaving) {
      const one = queue.shift();
      current = one;
      try { await run(one); } catch {
        if (!one.told) notTaken('“' + one.text.trim() + '” could not be looked up, or its answer got lost. Look whether it was taken, then scan again.');
      }
      if (current === one) current = null;
    }
  };
  /** False: it is not taken, and nobody keeps it. */
  const take = (one) => {
    if (!parts) {
      // A bare page that waits for a yes has no words of ours to copy.
      const said = document.querySelector('[data-scan-left]') || document.createElement('p');
      said.setAttribute('role', 'status');
      said.setAttribute('data-scan-left', '');
      said.textContent = '“' + one.text.trim() + '” was not taken: this page takes no scan. Scan it again on the next page.';
      document.body.prepend(said);
      return false;
    }
    if (leaving) {
      const kept = keepFor([one]);
      say(kept ? '“' + one.text.trim() + '” waits for the page that is opening.' : '“' + one.text.trim() + '” was not taken. Scan it again on the next page.', [], !kept);
      return kept;
    }
    queue.push(one);
    void work();
    return true;
  };

  // The camera has a window of its own, the only one that may use it. It says the
  // code it read and nothing else, and one page takes it as any other scan: the
  // last page of this tab. That page answers, for only then was it read.
  const CAMERA = 'northstar-scan-camera';
  const me = 'BroadcastChannel' in window && window.isSecureContext ? crypto.randomUUID() : null;
  let channel = null;
  let put = null;
  const join = (at) => {
    if (channel) channel.close();
    const { id } = read(CAMERA);
    channel = new BroadcastChannel('northstar-scan-' + id);
    channel.onmessage = ({ data }) => {
      const state = read(CAMERA);
      if (!data || !state || state.id !== id) return;
      if (data.opened === true) return channel.postMessage({ here: me });
      if (data.over === true) return void write(CAMERA, null);
      // After its time the window said that it was not taken.
      if (data.to !== me || typeof data.code !== 'string' || Date.now() > data.until) return;
      const answer = (taken) => channel.postMessage({ answer: data.n, taken });
      if (data.n <= state.last) return answer(true);
      const text = data.code.slice(0, 2000);
      const target = at.isConnected ? at : document.body;
      if (text.trim().length < LEAST) return answer(false);
      if (asks(target) && !leaving) {
        const code = codeIn(text);
        // One box holds one code: the next one does not push it out.
        if (put && put.target === target && target.value === put.code && code !== put.code) {
          notTaken('“' + code + '” was not taken: “' + put.code + '” stands in the box.');
          return answer(false);
        }
        put = { target, code };
        target.value = code;
        target.dispatchEvent(new Event('input', { bubbles: true }));
        write(CAMERA, { ...state, last: data.n });
        return answer(true);
      }
      write(CAMERA, { ...state, last: data.n });
      answer(take({ target, text, before: keep(target), camera: true }));
    };
    channel.postMessage({ here: me });
  };
  // The button for it stands where the company put it, on this page or on all.
  const opener = (event) => event.target instanceof Element ? event.target.closest('a[data-opens-window][href="/scan-camera"]') : null;
  // The box that was selected stays so: it is what the scan is for.
  document.addEventListener('mousedown', (event) => { if (opener(event)) event.preventDefault(); });
  document.addEventListener('click', (event) => {
    const link = opener(event);
    if (!link || !parts) return;
    event.preventDefault();
    if (!me) return say('The camera works only on a page that is opened by https. Use a handheld scanner, or type the code.');
    const id = crypto.randomUUID();
    if (!write(CAMERA, { ...whose, id, last: 0 })) return say('This browser keeps nothing for this page, so the camera cannot hand on what it reads.');
    join(document.activeElement || document.body);
    window.open(link.getAttribute('href') + '#' + id, '_blank');
  });

  /** What this page finds when it opens: the scans that waited for it, and the
   * camera that goes on reading. */
  const arrive = () => {
    if (!parts) return;
    const kept = read(WAITS);
    write(WAITS, null);
    if (kept && kept.person === whose.person && Array.isArray(kept.scans)) {
      const why = (one) => one.why || (kept.company !== whose.company || Math.abs(Date.now() - one.at) > LONGEST ? 'left' : null);
      nameLost(kept.scans.filter((one) => why(one) === 'left'), 'Not taken: %. This page opened first. Scan again.');
      nameLost(kept.scans.filter((one) => why(one) === 'sent'), 'This page opened before there was an answer for %. Look whether it was taken, then scan again.');
      nameLost(kept.scans.filter((one) => why(one) === 'cut'), 'A scan was cut off when this page opened: %. Scan it again.');
      for (const one of kept.scans) if (!why(one)) queue.push({ target: document.body, text: one.text, before: null, kept: true });
      void work();
    }
    const reads = read(CAMERA);
    if (reads && me && reads.person === whose.person && reads.company === whose.company) join(document.body);
  };
  window.addEventListener('pagehide', (event) => {
    if (channel) channel.close();
    channel = null;
    const left = (current && !current.asked ? [{ ...current, why: current.sent ? 'sent' : 'left' }] : []).concat(queue.map((one) => ({ ...one, why: 'left' })));
    if (burst && burst.text.trim().length >= LEAST && performance.now() - burst.at <= GAP) left.push({ text: burst.text, why: 'cut' });
    if (parts) keepFor(left);
    if (current) current.told = true;
    clearTimeout(leaving);
    [leaving, queue, current, burst] = [null, [], null, null];
    if (event.persisted) { sayings = []; if (parts) show(); }
  });
  // Shown again from the browser's own store: nothing of it ran a second time.
  window.addEventListener('pageshow', (event) => { if (event.persisted) arrive(); });
  arrive();
})();`;
