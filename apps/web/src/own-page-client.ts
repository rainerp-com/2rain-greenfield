import { createHash } from 'node:crypto';

/**
 * PAGES-1: the two scripts of a company's own page. Presentation only, as
 * `surface-client.ts` is: every address they ask is one the server wrote or
 * answers, every answer is server HTML, and no press is made or repeated by
 * them. Each is pinned by its hash.
 *
 * The page's script reads the page again after every answer to a press,
 * whatever the answer says: nobody here judges whether it was done.
 */
export const OWN_PAGE_SCRIPT = String.raw`(() => {
  const page = document.querySelector('[data-own-page]');
  if (!page || typeof fetch !== 'function' || typeof DOMParser !== 'function') return;
  const aside = page.querySelector('[data-own-panel]');
  const place = aside.querySelector('[data-own-frame-place]');
  const status = page.querySelector('[data-own-status]');
  const told = aside.querySelector('[data-own-panel-status]');
  const unfold = page.querySelector('[data-own-unfold]');
  const phone = window.matchMedia('(max-width: 900px)');
  const say = (words) => { status.textContent = words; };
  const tell = (words, link) => {
    told.hidden = !words;
    told.textContent = words || '';
    if (words && link) {
      const a = document.createElement('a');
      a.href = link.href;
      a.textContent = link.words;
      told.append(' ', a);
    }
  };
  const here = () => new URL(location.href);
  // Kept here too: going back brings an older address with it.
  let address = here();
  const put = (url) => { address = url; history.replaceState(history.state, '', url.pathname + url.search); };
  // One reading at a time counts: the newest.
  let generation = 0;
  // How the lists were asked for last, while no reading has shown it yet: every
  // reading asks for that, so none brings back the lists of before it.
  let wanted = null;
  const lastAsked = () => new URL(wanted || here());
  // A press that has no answer yet, or that goes on in parts.
  let running = false;
  let pause = 0;
  // What was typed went with the press that is on its way.
  let sentTyped = false;
  // Nobody waits for that press any more, and it may still be done.
  const later = () => {
    if (!running) return;
    running = false;
    for (const wait of [3000, 15000]) setTimeout(() => void read(false), wait);
  };
  let frame = place.querySelector('iframe');
  let coming = null;
  let count = 0;
  // Lists somebody types in, by part: no address keeps it, every reading asks it.
  const typing = new Map();
  // The row whose values were sent: it is no longer being typed in.
  let sentRow = null;
  // Where the keyboard was when the panel opened.
  let from = null;

  /* ---- questions ---- */
  const ask = (words, yes, no) => new Promise((resolve) => {
    const box = document.createElement('dialog');
    box.className = 'own-ask';
    const text = document.createElement('p');
    text.id = 'own-ask-words';
    text.textContent = words;
    box.setAttribute('aria-labelledby', text.id);
    const row = document.createElement('div');
    const button = (label, answer, look) => {
      const one = document.createElement('button');
      one.type = 'button';
      one.className = look;
      one.textContent = label;
      one.addEventListener('click', () => box.close(answer));
      row.append(one);
      return one;
    };
    const first = button(no, 'no', 'primary-action');
    button(yes, 'yes', 'secondary-action');
    box.append(text, row);
    box.addEventListener('close', () => { box.remove(); resolve(box.returnValue === 'yes'); });
    document.body.append(box);
    box.showModal();
    first.focus();
  });
  const inside = (one) => {
    try {
      const doc = one && one.contentDocument;
      return doc && doc.documentElement.hasAttribute('data-own-frame') ? one.contentWindow : null;
    } catch { return null; }
  };
  const typed = () => inside(frame)?.northstarTyped?.() === true;
  const mayLeave = async () => {
    if (running && !(await ask('The last press is not finished. Its answer would not be seen.', 'Go on anyway', 'Wait'))) return false;
    if (typed() && !(await ask('Discard what you typed?', 'Discard', 'Keep it'))) return false;
    return true;
  };

  /* ---- the panel ---- */
  const newFrame = () => {
    const one = document.createElement('iframe');
    one.name = 'own-panel-' + (++count);
    one.title = 'What is open beside the page';
    one.setAttribute('data-own-coming', '');
    one.addEventListener('load', () => arrived(one));
    return one;
  };
  const opened = () => {
    if (aside.hidden && phone.matches && !history.state?.ownPanel) history.pushState({ ownPanel: true }, '', location.href);
    aside.hidden = false;
    unfold.hidden = true;
    document.querySelector('[data-side-place]:not([hidden]) [data-live-close]')?.click();
  };
  const settle = (one) => {
    // The one that came takes the place; the one before it goes with what it held.
    for (const other of [...place.querySelectorAll('iframe')]) if (other !== one) other.remove();
    one.removeAttribute('data-own-coming');
    frame = one;
    coming = null;
  };
  const show = (address, focus) => {
    coming?.remove();
    const one = newFrame();
    one.src = address;
    coming = one;
    later();
    clearTimeout(pause);
    tell('');
    place.append(one);
    naming(address);
    aside.querySelector('[data-own-whole]').href = address;
    from = focus || from;
    opened();
  };
  const shut = (back = true) => {
    place.querySelectorAll('iframe').forEach((one) => one.remove());
    frame = coming = null;
    later();
    clearTimeout(pause);
    tell('');
    aside.hidden = true;
    unfold.hidden = true;
    naming(null);
    if (back) (from && from.isConnected ? from : focusAgain(from) || page.querySelector('#own-page-title'))?.focus({ preventScroll: true });
    from = null;
    // The entry the panel made on a phone goes with it.
    if (history.state?.ownPanel) history.back();
  };
  const close = async () => { if (await mayLeave()) shut(); };
  aside.querySelector('[data-own-close]').addEventListener('click', () => void close());
  window.addEventListener('popstate', () => {
    const now = new URL(address);
    now.searchParams.delete('show');
    put(now);
    if (!aside.hidden) shut();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || aside.hidden || document.querySelector('dialog[open]')) return;
    if (event.target.closest?.('details[open], [data-side-place]')) return;
    event.preventDefault();
    void close();
  });
  // The address names the record while it is in sight.
  const naming = (address) => {
    const next = here();
    if (address) next.searchParams.set('show', new URL(address, location.href).search.slice(1)); else next.searchParams.delete('show');
    put(next);
  };
  unfold.addEventListener('click', () => { naming(aside.querySelector('[data-own-whole]').href); opened(); (inside(frame) || aside.querySelector('button')).focus(); });
  document.addEventListener('northstar-side-open', () => {
    if (aside.hidden) return;
    aside.hidden = true;
    unfold.hidden = false;
    naming(null);
  });

  /* ---- what the frame says ---- */
  // A press was answered: this page is read again, and so is what the menu counts.
  const pressDone = () => { document.dispatchEvent(new Event('northstar-own-did')); return read(false); };
  const answered = (goesOn) => {
    if (goesOn) { running = true; return; }
    const was = running;
    running = false;
    clearTimeout(pause);
    if (was) void pressDone();
  };
  const arrived = (one) => {
    if (one !== coming && one !== frame) return;
    try { if (one.contentWindow.location.href === 'about:blank') return; } catch {}
    const view = inside(one);
    if (!view) {
      settle(one);
      const was = running;
      running = false;
      one.hidden = true;
      opened();
      void (was ? pressDone() : read(false)).then((state) => {
        if (state === 'signedOut') tell(was ? 'You are signed out. Sign in, then look whether the last press was done.' : 'You are signed out.', { href: '/', words: 'Sign in' });
        else if (was) tell('The answer to the last press did not arrive. Look whether it was done.');
        else tell('This cannot be shown here.', { href: aside.querySelector('[data-own-whole]').href, words: 'Open it in the whole window' });
      });
      return;
    }
    const away = view.document.documentElement.getAttribute('data-own-away');
    if (away !== null) {
      const to = new URL(away, location.href);
      const listed = [...page.querySelectorAll('[data-own-list]')].some((part) => part.getAttribute('data-own-list') === to.searchParams.get('surface'));
      if (!listed || to.searchParams.has('export')) { location.assign(to.href); return; }
      const was = running;
      running = false;
      const typedRow = to.searchParams.get('saved');
      if (typedRow) {
        const part = partOf(from) || page.querySelector('[data-own-list="' + quote(to.searchParams.get('surface')) + '"]');
        typing.set(part.getAttribute('data-first-page-part'), 'typing=on&saved=' + encodeURIComponent(typedRow));
      }
      // The list is on this page: it is read again, and the panel shuts.
      if (one === coming && frame && frame !== one && !typedRow) settle(one);
      if (typedRow && frame && frame !== one) { one.remove(); coming = null; clearTimeout(pause); }
      else shut();
      if (was) void pressDone();
      return;
    }
    clearTimeout(pause);
    settle(one);
    const at = view.location;
    if (new URLSearchParams(at.search).has('record')) {
      naming(at.pathname + at.search);
      aside.querySelector('[data-own-whole]').href = at.pathname + at.search;
    }
    if (sentTyped) view.northstarStillTyped?.();
    sentTyped = false;
    opened();
    view.focus();
    answered(view.northstarGoesOn?.() === true);
  };
  // Asked by our own page in the frame: a plain call within one site.
  window.northstarOwnPage = {
    sent: (had) => { sentTyped = had === true; running = true; clearTimeout(pause); pause = setTimeout(() => void read(false), 3000); },
    answered,
    close: () => void close(),
    // A step of the frame gets a frame of its own, so that Back leaves the page
    // in one press.
    next: (address) => { void mayLeave().then((yes) => { if (yes) show(address, from); }); },
    // Nothing is sent twice while its first answer is on its way.
    name: () => {
      if (running && coming) return null;
      coming?.remove();
      coming = newFrame();
      place.append(coming);
      return coming.name;
    },
  };

  /* ---- reading the page again ---- */
  const quote = (text) => String(text).replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  const partOf = (node) => node instanceof Element ? node.closest('[data-own-place]') : null;
  const signOf = (node) => {
    const part = partOf(node);
    if (!part) return null;
    const row = node.closest('[data-record-id]')?.getAttribute('data-record-id');
    return { place: part.getAttribute('data-own-place'), row, tag: node.tagName, name: node.getAttribute('name'), value: node.getAttribute('value'), words: node.textContent.trim(), self: node === part };
  };
  const findSign = (sign) => {
    if (!sign) return null;
    const part = page.querySelector('[data-own-place="' + quote(sign.place) + '"]');
    if (!part || sign.self) return part;
    const inRow = sign.row ? part.querySelector('[data-record-id="' + quote(sign.row) + '"]') : part;
    const all = [...(inRow || part).querySelectorAll(sign.tag)];
    return all.find((one) => one.getAttribute('name') === sign.name && one.getAttribute('value') === sign.value && one.textContent.trim() === sign.words)
      || all.find((one) => one.getAttribute('name') === sign.name)
      || (inRow || part).querySelector('a, button');
  };
  const signs = new WeakMap();
  const focusAgain = (node) => node ? findSign(signs.get(node)) : null;
  const controls = (part) => [...part.querySelectorAll('input:not([type=hidden]), select, textarea')];
  const changed = (one) => one.type === 'checkbox' || one.type === 'radio' ? one.checked !== one.defaultChecked : one.tagName === 'SELECT' ? [...one.options].some((option) => option.selected !== option.defaultSelected) && one.value !== ([...one.options].find((option) => option.defaultSelected) || one.options[0])?.value : one.value !== one.defaultValue;
  const nameOf = (one) => (one.closest('form')?.className || '') + '|' + one.name + '|' + (one.type === 'checkbox' || one.type === 'radio' ? one.value : '');
  const rowTyped = (part) => {
    const row = part.querySelector('form.row-typing');
    return row && row !== sentRow && [...row.elements].some((one) => one.type !== 'hidden' && one.name && changed(one)) ? row : null;
  };
  // Another way to read a list takes the place of a row that is typed in.
  const mayReplace = async (parts) => {
    const row = parts.map(rowTyped).find(Boolean);
    if (!row) return true;
    if (!(await ask('Discard what you typed?', 'Discard', 'Keep it'))) return false;
    sentRow = row;
    return true;
  };
  // A part that is live stays as it is, with what was typed in it, while the
  // page draws the same one: its own script keeps it up to date.
  const liveIn = (part) => part.querySelector('[data-live-holder]')?.dataset.liveSign;
  const goesOnLive = (old, next) => liveIn(old) !== undefined && liveIn(old) === liveIn(next);
  /** Moved to where the page has it now, with its place and the keyboard. */
  const carry = (old, next) => {
    const active = old.contains(document.activeElement) ? document.activeElement : null;
    const at = active && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
    const scrolled = [...old.querySelectorAll('*')].filter((one) => one.scrollTop).map((one) => [one, one.scrollTop]);
    return () => {
      next.replaceWith(old);
      for (const [one, top] of scrolled) one.scrollTop = top;
      active?.focus({ preventScroll: true });
      if (at && at[0] !== null) active.setSelectionRange(...at);
    };
  };
  const replacePart = (old, next) => {
    if (goesOnLive(old, next)) return;
    if (next.hasAttribute('data-own-failed')) {
      // It keeps what it showed, with a line of its own.
      if (old.hasAttribute('data-own-failed')) return;
      old.querySelector('[data-own-stale]')?.remove();
      const line = document.createElement(old.matches('a') ? 'span' : 'p');
      line.setAttribute('data-own-stale', '');
      line.setAttribute('role', 'status');
      line.textContent = 'This could not be read again just now. It shows what was read before.';
      old.prepend(line);
      return;
    }
    // A row somebody is typing in is theirs until it is saved.
    if (rowTyped(old)) return;
    const ticked = new Set(controls(old).filter((one) => one.type === 'checkbox' && one.checked && one.closest('[data-record-id]')).map(nameOf));
    const edits = controls(old).filter((one) => changed(one) && !one.closest('[data-record-id]')).map((one) => [nameOf(one), one.type === 'checkbox' ? one.checked : one.value]);
    const open = [...old.querySelectorAll('details')].map((one) => one.open);
    old.replaceWith(next);
    for (const one of controls(next)) {
      if (one.type === 'checkbox' && one.closest('[data-record-id]') && ticked.has(nameOf(one))) { one.checked = true; one.dispatchEvent(new Event('change', { bubbles: true })); }
      const edit = edits.find(([name]) => name === nameOf(one));
      if (edit) { if (one.type === 'checkbox') one.checked = edit[1]; else one.value = edit[1]; }
    }
    const folds = [...next.querySelectorAll('details')];
    if (folds.length === open.length) folds.forEach((one, i) => { one.open = open[i]; });
  };
  const apply = (fresh) => {
    const own = page.querySelector('[data-own-parts]'), theirs = fresh.querySelector('[data-own-parts]');
    const active = document.activeElement;
    const sign = own.contains(active) ? signOf(active) : null;
    if (from && from.isConnected) signs.set(from, signOf(from));
    const x = window.scrollX, y = window.scrollY;
    const places = (root) => [...root.querySelectorAll('[data-own-place]')];
    const [old, next] = [places(own), places(theirs)];
    const same = old.length === next.length && old.every((part, i) => part.getAttribute('data-own-place') === next[i].getAttribute('data-own-place'));
    if (same) old.forEach((part, i) => replacePart(part, document.importNode(next[i], true)));
    else {
      const block = document.importNode(theirs, true);
      const stay = places(block).flatMap((part) => {
        const before = old.find((one) => one.getAttribute('data-own-place') === part.getAttribute('data-own-place'));
        return before && goesOnLive(before, part) ? [carry(before, part)] : [];
      });
      own.replaceWith(block);
      stay.forEach((put) => put());
    }
    document.dispatchEvent(new Event('northstar-parts-changed'));
    const title = page.querySelector('#own-page-title');
    title.textContent = fresh.querySelector('#own-page-title').textContent;
    if (sign && document.activeElement !== active) findSign(sign)?.focus({ preventScroll: true });
    if (from && !from.isConnected) from = focusAgain(from);
    window.scrollTo(x, y);
    lists();
  };
  /** Asks this page again. Only what a person pressed keeps the session. */
  const read = async (pressed, target) => {
    const mine = ++generation;
    if (target) wanted = target;
    const asked = lastAsked();
    for (const [key, value] of typing) asked.searchParams.set('typing.' + key, value);
    page.setAttribute('aria-busy', 'true');
    let state = 'failed';
    let fresh = null;
    try {
      const response = await fetch(asked, { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'text/html', ...(pressed ? { 'x-rain-fragment': 'task' } : {}) } });
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      fresh = doc.querySelector('[data-own-page]');
      if (fresh && fresh.getAttribute('data-own-page') !== page.getAttribute('data-own-page')) fresh = null;
      if (!fresh) state = response.status === 401 || response.status === 403 || doc.querySelector('form[action="/auth/signin"]') ? 'signedOut' : doc.querySelector('[data-own-gone]') ? 'gone' : 'failed';
    } catch { fresh = null; }
    if (mine !== generation) return 'older';
    page.removeAttribute('aria-busy');
    if (!fresh) {
      say(state === 'signedOut' ? 'You are signed out. Reload the page to sign in.' : state === 'gone' ? 'This page is not available any more. What you see is from before.' : 'This page could not be read again. What you see is from before.');
      if (state === 'failed') {
        const again = document.createElement('button');
        again.type = 'button';
        again.className = 'secondary-action';
        again.textContent = 'Try again';
        again.addEventListener('click', () => { say(''); void read(true); });
        status.append(' ', again);
      }
      return state;
    }
    say('');
    wanted = null;
    const address = new URL(fresh.getAttribute('data-own-address'), location.href);
    const shown = here().searchParams.get('show');
    if (shown) address.searchParams.set('show', shown); else address.searchParams.delete('show');
    put(address);
    page.setAttribute('data-page-tells', fresh.getAttribute('data-page-tells'));
    apply(fresh);
    sentRow = null;
    for (const key of typing.keys()) typing.set(key, typing.get(key).replace(/&saved=.*$/, ''));
    return 'read';
  };

  /* ---- a list of the page ---- */
  const stateOf = (part, given) => {
    const names = new Set(JSON.parse(part.getAttribute('data-own-names')));
    const state = new URLSearchParams();
    for (const [name, value] of given) if (names.has(name) && value !== '') state.append(name, value);
    return state;
  };
  const readAs = (part, given) => {
    const next = lastAsked();
    const key = part.getAttribute('data-first-page-part');
    const state = stateOf(part, given).toString();
    if (state) next.searchParams.set('at.' + key, state); else next.searchParams.delete('at.' + key);
    if (given.get('typing')) typing.set(key, new URLSearchParams([...given].filter(([name]) => name === 'typing' || name === 'cell')).toString()); else typing.delete(key);
    void read(true, next);
  };
  const plainPress = (event) => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  page.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href]');
    if (!link || event.defaultPrevented || !plainPress(event) || link.target || link.hasAttribute('download') || aside.contains(link)) return;
    const part = partOf(link);
    if (link.hasAttribute('data-own-reads') && part) {
      event.preventDefault();
      // The row's own Cancel has said it already.
      if (link.hasAttribute('data-form-cancel')) sentRow = rowTyped(part);
      void mayReplace([part]).then((yes) => { if (yes) readAs(part, new URL(link.href).searchParams); });
    } else if (link.hasAttribute('data-own-open')) {
      event.preventDefault();
      const address = link.getAttribute('data-own-open');
      signs.set(link, signOf(link));
      void mayLeave().then((yes) => { if (yes) show(address, link); });
    } else if (link.hasAttribute('data-own-filters')) {
      event.preventDefault();
      // The other lists stay as they are read now; the parts it names change.
      const filters = new URLSearchParams(link.getAttribute('data-own-filters'));
      const parts = [...page.querySelectorAll('[data-own-list]')].filter((one) => filters.has('at.' + one.getAttribute('data-first-page-part')));
      void mayReplace(parts).then((yes) => {
        if (!yes) return;
        const next = lastAsked();
        for (const [name, value] of filters) if (value) next.searchParams.set(name, value); else next.searchParams.delete(name);
        void read(true, next);
      });
    }
  });
  let native = false;
  page.addEventListener('submit', (event) => {
    const form = event.target;
    const part = partOf(form);
    if (!native && part && part.hasAttribute('data-own-try')) {
      // A question changes nothing: the page is read again with what it says now.
      event.preventDefault();
      const prefix = 'try.' + part.getAttribute('data-own-place') + '.';
      const next = lastAsked();
      for (const name of [...next.searchParams.keys()]) if (name.startsWith(prefix)) next.searchParams.delete(name);
      for (const [name, value] of new FormData(form, event.submitter)) if (name.startsWith(prefix) && typeof value === 'string' && value !== '') next.searchParams.append(name, value);
      void read(true, next);
      return;
    }
    if (native || !part || !part.hasAttribute('data-own-list')) return;
    const to = new URL(form.action, location.href);
    if (form.method === 'get') {
      if (to.origin !== location.origin) return;
      const given = new URLSearchParams([...new FormData(form, event.submitter)].filter(([, value]) => typeof value === 'string'));
      if (given.get('surface') !== part.getAttribute('data-own-list')) return;
      event.preventDefault();
      void mayReplace([part]).then((yes) => { if (yes) readAs(part, given); });
      return;
    }
    if (to.origin !== location.origin) return;
    event.preventDefault();
    const submitter = event.submitter;
    signs.set(submitter || form, signOf(submitter || form));
    void mayLeave().then(async (yes) => {
      if (!yes) return;
      // A form is not sent again while its first press is still being told.
      await new Promise((resolve) => setTimeout(resolve));
      from = submitter || form;
      later();
      if (form.matches('.row-typing')) sentRow = form;
      coming?.remove();
      coming = newFrame();
      place.append(coming);
      form.target = coming.name;
      window.northstarOwnPage.sent();
      native = true;
      try { form.requestSubmit(submitter || undefined); } finally { native = false; form.removeAttribute('target'); }
    });
  });
  // Display, for each list alone and again after each reading.
  const person = document.querySelector('nav[data-principal]')?.getAttribute('data-principal') || '';
  const keyOf = (display) => 'northstar-list:' + person + ':' + display.dataset.listDisplay;
  const lists = () => {
    for (const display of page.querySelectorAll('details[data-list-display]')) {
      const part = partOf(display);
      if (!part || display.dataset.ownDisplay) continue;
      display.dataset.ownDisplay = '1';
      const form = display.querySelector('form');
      form.addEventListener('submit', () => {
        const chosen = new URLSearchParams();
        if (form.elements.group?.value) chosen.append('group', form.elements.group.value);
        const columns = [...form.querySelectorAll('input[name=column]')];
        if (columns.some((box) => !box.checked)) for (const box of columns) if (box.checked && !box.disabled) chosen.append('column', box.value);
        try { if (chosen.size) localStorage.setItem(keyOf(display), chosen.toString()); else localStorage.removeItem(keyOf(display)); } catch {}
      }, { capture: true });
      display.querySelector('[data-list-display-reset]')?.addEventListener('click', () => { try { localStorage.removeItem(keyOf(display)); } catch {} }, { capture: true });
      display.addEventListener('keydown', (event) => { if (event.key === 'Escape' && display.open) { event.preventDefault(); display.open = false; display.querySelector('summary').focus(); } });
    }
  };
  document.addEventListener('click', (event) => { for (const display of page.querySelectorAll('details[data-list-display][open]')) if (!display.contains(event.target)) display.open = false; });
  const remembered = () => {
    const next = here();
    let any = false;
    for (const part of page.querySelectorAll('[data-own-list]')) {
      const display = part.querySelector('details[data-list-display]');
      let kept = null;
      try { kept = display && localStorage.getItem(keyOf(display)); } catch {}
      const name = 'at.' + part.getAttribute('data-first-page-part');
      const state = new URLSearchParams(next.searchParams.get(name) || '');
      if (!kept || state.has('group') || state.has('column')) continue;
      for (const [key, value] of new URLSearchParams(kept)) if (key === 'group' || key === 'column') state.append(key, value);
      next.searchParams.set(name, state.toString());
      any = true;
    }
    if (any) void read(false, next);
  };
  document.addEventListener('northstar-changed', () => void read(false));
  if (frame) {
    // It may have loaded before this script ran.
    if (inside(frame)) arrived(frame);
    frame.addEventListener('load', () => arrived(frame));
  }
  page.setAttribute('data-own-ready', '');
  lists();
  remembered();
})();`;

/** In the frame: it tells the page what was pressed and what stands, and hands
 * over what belongs to the page. It never presses. */
export const OWN_FRAME_SCRIPT = String.raw`(() => {
  if (window === window.parent) return;
  let page = null;
  try { page = window.parent.northstarOwnPage || null; } catch { return; }
  if (!page || document.documentElement.hasAttribute('data-own-away')) return;
  let typed = false;
  let waiting = false;
  let had = false;
  const refused = () => document.querySelector('[data-form-error-summary], form[method=post] [aria-invalid="true"]') !== null;
  const goesOn = () => document.querySelector('form[data-step-go-on]') !== null;
  window.northstarTyped = () => typed;
  // A step that asks once more: what was typed before it is not saved yet.
  const asksAgain = () => document.querySelector('[data-confirmation-step], [data-task-prepared], button[name="tickStep"][value="press"]') !== null;
  window.northstarStillTyped = () => { typed = refused() || asksAgain(); };
  window.northstarGoesOn = goesOn;
  typed = refused();
  const mark = (event) => { if (event.target.closest?.('form')?.method === 'post' || event.target.form?.method === 'post') typed = true; };
  document.addEventListener('input', mark);
  document.addEventListener('change', mark);
  let native = false;
  const plain = (event) => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href]');
    if (!link || event.defaultPrevented || !plain(event) || link.target || link.hasAttribute('download')) return;
    const to = new URL(link.href, location.href);
    if (to.origin !== location.origin || to.pathname !== '/') return;
    // A place on this page is the browser's own to go to.
    if (to.hash && to.search === location.search) return;
    event.preventDefault();
    page.next(to.pathname + to.search);
  });
  // Last of all listeners: what another script answers in place stays there.
  window.addEventListener('submit', (event) => {
    const form = event.target;
    if (native || !(form instanceof HTMLFormElement) || form.method === 'dialog') return;
    const to = new URL(form.action, location.href);
    if (form.method === 'post') { had = typed; typed = false; }
    if (event.defaultPrevented) {
      if (form.method === 'post') { waiting = true; page.sent(had); }
      return;
    }
    if (to.origin !== location.origin || to.pathname !== '/' || form.target) return;
    if (form.method === 'get') {
      event.preventDefault();
      page.next('/?' + new URLSearchParams([...new FormData(form, event.submitter)].filter(([, value]) => typeof value === 'string')));
      return;
    }
    const name = page.name();
    if (!name) { event.preventDefault(); return; }
    form.target = name;
    page.sent(had);
    setTimeout(() => form.removeAttribute('target'));
  });
  // A piece of this page was replaced by the answer to a press.
  const settled = () => {
    if (!waiting) return;
    if (document.querySelector('form[aria-busy="true"]')) { setTimeout(settled, 50); return; }
    waiting = false;
    typed = refused() || (had && asksAgain());
    page.answered(goesOn());
  };
  const ask = window.fetch.bind(window);
  window.fetch = async (...given) => {
    try { return await ask(...given); }
    finally { if (waiting) setTimeout(settled, 50); }
  };
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    // An open question first, then the form's own Cancel.
    if (document.querySelector('dialog[open], details[open] :focus, [data-reference-open]') || document.querySelector('[data-form-cancel]')) return;
    event.preventDefault();
    page.close();
  });
})();`;

const hashOf = (script: string) =>
  `sha256-${createHash('sha256').update(script).digest('base64')}`;
export const OWN_PAGE_CSP_HASH = hashOf(OWN_PAGE_SCRIPT);
export const OWN_FRAME_CSP_HASH = hashOf(OWN_FRAME_SCRIPT);
