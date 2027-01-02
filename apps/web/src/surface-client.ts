import { createHash } from 'node:crypto';

import { FORM_MUSTS_CLIENT_SCRIPT } from './form-musts-client.js';
import { NO_FILE_READ } from '../../../packages/runtime/src/file-text-missed.js';
import { NEW_BESIDE_CLIENT_SCRIPT } from './new-beside-client.js';
import { SCAN_CLIENT_SCRIPT } from './scan-client.js';

/**
 * ADR-0036: presentation only. Native dialog owns focus containment; forms remain
 * SSR. The draft-editor block answers reference fields in place with
 * server-rendered fragments (behaviour 7); every request it sends is that
 * field's own server-rendered action, and every answer is server HTML.
 */
export const SURFACE_CLIENT_SCRIPT =
  String.raw`// FILE-ROOM-1: a photo is made smaller before it is sent: less to send, and a
// browser reads kinds the server does not. What cannot be read goes as it is.
const smallerPhoto = async (file, large, drawings) => {
  const drawing = file.type === 'image/png';
  if (file.type.indexOf('image/') !== 0 || file.type === 'image/svg+xml' || (drawing && !drawings) || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.type === 'image/jpeg' && file.size < large) { bitmap.close(); return file; }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const drawn = canvas.getContext('2d');
    drawn.fillStyle = 'white';
    drawn.fillRect(0, 0, canvas.width, canvas.height);
    drawn.imageSmoothingQuality = 'high';
    drawn.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
};
(() => {
  // SCREENS-UPGRADE-1: light or dark, as this person chose it in this browser;
  // without a choice, or a script, the company's look and the device decide.
  const root = document.documentElement;
  const standard = root.getAttribute('data-theme');
  const key = 'northstar-theme:' + (document.querySelector('nav[data-principal]')?.getAttribute('data-principal') || '');
  const read = () => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
  const choice = document.querySelector('[data-theme-choice]');
  const show = (theme) => {
    if (theme === 'light' || theme === 'dark') root.setAttribute('data-theme', theme);
    else if (standard) root.setAttribute('data-theme', standard);
    else root.removeAttribute('data-theme');
    for (const button of choice?.querySelectorAll('button') || []) button.setAttribute('aria-pressed', String(button.value === theme));
  };
  show(read());
  if (!choice) return;
  choice.hidden = false;
  choice.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    try { if (button.value) localStorage.setItem(key, button.value); else localStorage.removeItem(key); } catch {}
    show(button.value);
  });
})();
(() => {
  // LIST-LOOK-1: a list wider than its card says so above its rows, and turns
  // to its further columns by a button: by mouse, by key or by touch.
  if (typeof ResizeObserver !== 'function') return;
  const tables = '[data-declared-list] > .data-table-wrap';
  const seen = new WeakSet();
  const say = (wrap) => {
    const button = wrap.parentElement?.querySelector('[data-more-columns]');
    if (!button) return;
    const wide = wrap.scrollWidth - wrap.clientWidth;
    // Without a side scroll the rows are cards, or all of it is there.
    if (wide < 2 || getComputedStyle(wrap).overflowX === 'visible') { button.hidden = true; return; }
    button.hidden = false;
    const back = Math.abs(wrap.scrollLeft) >= wide - 1;
    button.setAttribute('data-more-columns', back ? 'back' : 'on');
    const words = back ? '← First columns' : 'More columns →';
    if (button.textContent !== words) button.textContent = words;
  };
  const sizes = new ResizeObserver((changed) => { for (const { target } of changed) say(target.closest('.data-table-wrap')); });
  const find = () => {
    // The view that is open stands in sight, however many come before it.
    for (const strip of document.querySelectorAll('.view-tabs ul')) {
      const now = strip.querySelector('[aria-current]')?.parentElement;
      if (now && strip.scrollWidth > strip.clientWidth) strip.scrollLeft += now.getBoundingClientRect().right - strip.getBoundingClientRect().right + 24;
    }
    for (const wrap of document.querySelectorAll(tables)) {
      if (seen.has(wrap)) continue;
      seen.add(wrap);
      sizes.observe(wrap);
      if (wrap.firstElementChild) sizes.observe(wrap.firstElementChild);
      wrap.addEventListener('scroll', () => say(wrap), { passive: true });
      wrap.parentElement.querySelector('[data-more-columns]')?.addEventListener('click', (event) => {
        const back = event.currentTarget.getAttribute('data-more-columns') === 'back';
        const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
        wrap.scrollTo({ left: back ? 0 : wrap.scrollLeft + wrap.clientWidth * 0.8, behavior: calm ? 'auto' : 'smooth' });
      });
    }
  };
  find();
  document.addEventListener('northstar-parts-changed', find);
})();
(() => {
  // SMALL-FIXES-1: menus lie over the page, so one that opens closes the others.
  // One inside another, or around it, stays open.
  const menus = 'details:has(> .action-overflow__menu), details.shell-account';
  document.addEventListener('toggle', (event) => {
    const menu = event.target;
    if (!(menu instanceof HTMLDetailsElement) || !menu.open || !menu.matches(menus)) return;
    for (const other of document.querySelectorAll(menus))
      if (other.open && !other.contains(menu) && !menu.contains(other)) other.open = false;
  }, true);
})();
(() => {
  // YEAR-SLIPS-1: many papers in several files, saved one after the other; the
  // links stand for who has no script, and for a file that did not come.
  for (const block of document.querySelectorAll('[data-print-parts]')) {
    const button = block.querySelector('[data-print-all]');
    const said = block.querySelector('[data-print-said]');
    if (!button || !said) continue;
    button.hidden = false;
    button.addEventListener('click', async () => {
      button.disabled = true;
      const links = [...block.querySelectorAll('[data-print-part]')];
      let missing = 0;
      for (const [at, link] of links.entries()) {
        said.textContent = 'File ' + (at + 1) + ' of ' + links.length;
        const answer = await fetch(link.href).catch(() => null);
        if (!answer || !answer.ok) { missing += 1; continue; }
        const file = await answer.blob();
        const source = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
        });
        if (!source) { missing += 1; continue; }
        const save = document.createElement('a');
        save.href = source;
        save.download = link.textContent + '.pdf';
        save.click();
      }
      said.textContent = missing ? missing + ' of ' + links.length + ' files did not come. Open them below.' : 'All ' + links.length + ' files are saved.';
      button.disabled = false;
    });
  }
})();
(() => {
  // APP-QUALITY-1: most work is in one currency. The box of a new record
  // starts as what this person chose last in this browser, in sight and free
  // to change; the first time, and where nothing is kept, it is chosen.
  const who = document.querySelector('nav[data-principal]')?.getAttribute('data-principal') || '';
  const key = (box) => 'northstar-currency:' + who + ':' + box.getAttribute('data-currency-company');
  const kept = (box) => { try { return localStorage.getItem(key(box)); } catch { return null; } };
  const choices = 'select[data-currency-choice="must"][data-currency-company]';
  document.addEventListener('change', (event) => {
    if (!who || !event.target.matches?.(choices) || !event.target.value) return;
    try { localStorage.setItem(key(event.target), event.target.value); } catch { /* it is chosen again */ }
  });
  for (const box of document.querySelectorAll(choices)) {
    if (box.value || box.disabled || box.closest('[inert]')) continue;
    const codes = [...box.options].map(({ value }) => value).filter(Boolean);
    const start = codes.length === 1 ? codes[0] : (who && kept(box));
    if (start && codes.includes(start)) box.value = start;
  }
})();
(() => {
  // Only suggest an amount after the person intentionally chooses a
  // document. The server supplied its exact authorized same-currency limit.
  // Never select a document or overwrite a typed amount, and never submit.
  for (const form of document.querySelectorAll('form[data-payment-suggest]')) {
    const documentBox = form.elements.namedItem('balanceTarget');
    const amount = form.elements.namedItem('balanceAmount');
    if (!documentBox || !amount) continue;
    let typed = amount.value !== '';
    amount.addEventListener('input', () => { typed = true; });
    documentBox.addEventListener('change', () => {
      if (typed) return;
      amount.value = documentBox.selectedOptions[0]?.dataset.applyAmount || '';
    });
  }
})();
(() => {
  // UI-POLISH-1: on a wide screen the sidebar's groups are disclosures. The
  // first (top work) group and the group holding the current page start open,
  // and so do the next ones while no more than twelve links show; what is used
  // now and then starts closed (APP-QUALITY-1). This browser remembers, per
  // person, what was opened or closed since. Without this script, or when storage is refused,
  // every group stays open.
  const nav = document.querySelector('nav[data-nav-memory]');
  if (!nav) return;
  // Per person: the principal id the server puts on the nav itself.
  const key = 'northstar-nav:' + (nav.getAttribute('data-principal') || '');
  const wide = window.matchMedia('(min-width: 901px)');
  let chosen = {};
  try { chosen = JSON.parse(localStorage.getItem(key) || '{}'); } catch { chosen = {}; }
  if (!chosen || typeof chosen !== 'object' || Array.isArray(chosen)) chosen = {};
  const groups = [...nav.querySelectorAll('details.navigation-group')];
  const name = (group) => group.querySelector(':scope > summary .nav-group-label')?.textContent || '';
  const apply = () => {
    if (!wide.matches) return;
    // Queues and ungrouped links consume the same initial visible budget.
    // Reserve room for the current group (and explicit remembered choices)
    // before opening any other group. A person's choice to open more stays.
    let room = 12 - document.querySelectorAll('nav.work-queues a').length
      - nav.querySelectorAll(':scope > .navigation-tree > .navigation-node--surface a').length;
    const mustOpen = (group) => group.hasAttribute('data-current') || chosen[name(group)] === true;
    for (const group of groups) if (mustOpen(group)) room -= group.querySelectorAll('a').length;
    groups.forEach((group) => {
      const remembered = chosen[name(group)];
      const links = group.querySelectorAll('a').length;
      const fits = links <= room && !group.hasAttribute('data-now-and-then');
      const mandatory = mustOpen(group);
      const open = mandatory || (typeof remembered !== 'boolean' && fits);
      if (open && !mandatory) room -= links;
      group.dataset.navApplied = String(open);
      group.open = open;
    });
  };
  apply();
  document.documentElement.setAttribute('data-nav-memory-ready', '');
  // On a wide screen a pointer on an open group's name does not fold it (the
  // chevron, the row's edge and the keyboard do), so reaching for a
  // destination never hides it; on a closed group's name it opens it.
  for (const group of groups)
    group.querySelector(':scope > summary')?.addEventListener('click', (event) => {
      if (wide.matches && event.detail > 0 && group.open && event.target.closest('.nav-text')) event.preventDefault();
    });
  for (const group of groups)
    group.addEventListener('toggle', () => {
      if (!wide.matches || group.dataset.navApplied === String(group.open)) return;
      group.dataset.navApplied = String(group.open);
      chosen[name(group)] = group.open;
      try { localStorage.setItem(key, JSON.stringify(chosen)); } catch {}
    });
  wide.addEventListener('change', apply);
})();
(() => {
  // MENU-COUNT-1: how many there are beside an entry of the menu. All numbers
  // are asked at once, after the page is drawn, after a press answered in
  // place, and each minute while the page is in view; never in the background.
  // A page that brings numbers asked a moment ago shows those and asks none.
  // It says whose menu it is: when somebody else signed in meanwhile in this
  // browser, their numbers do not come here.
  // An answer without a number takes the old one away: none is better than an
  // old one that nobody marks as old.
  const nav = document.querySelector('nav[data-menu-counts]');
  if (!nav || typeof fetch !== 'function') return;
  const MINUTE = 60000;
  let timer;
  let turn = 0;
  let last = -Infinity;
  let asking;
  const show = (counts) => {
    for (const old of document.querySelectorAll('[data-menu-count]')) old.remove();
    for (const link of document.querySelectorAll('.sidebar a[data-nav-id]')) {
      const said = Object.hasOwn(counts, link.dataset.navId) ? counts[link.dataset.navId] : null;
      if (!said) continue;
      const mark = document.createElement('span');
      mark.className = 'queue-count';
      mark.dataset.menuCount = '';
      mark.title = said.full;
      const seen = document.createElement('span');
      seen.setAttribute('aria-hidden', 'true');
      seen.textContent = said.text;
      const read = document.createElement('span');
      read.className = 'sr-only';
      read.textContent = said.full;
      mark.append(seen, read);
      if (said.text === '0') mark.dataset.zero = '';
      link.append(mark);
    }
  };
  const ask = async (anew = false) => {
    clearTimeout(timer);
    if (document.hidden) return;
    const mine = ++turn;
    // One question for a page: the one before it gives its place free.
    asking?.abort();
    asking = new AbortController();
    last = performance.now();
    let age = 0;
    let counts = {};
    try {
      const company = nav.dataset.menuCounts;
      const response = await fetch('/?' + new URLSearchParams({ menuCounts: anew ? 'anew' : '', ...(company ? { company } : {}) }), { credentials: 'same-origin', redirect: 'error', signal: asking.signal, headers: { accept: 'application/json', 'x-rain-menu-of': nav.dataset.principal } });
      if (response.ok) ({ age, counts } = await response.json());
    } catch { /* No number, and the menu stays. */ }
    if (mine !== turn) return;
    stand(age, counts);
  };
  // Numbers counted a while ago are asked again that much sooner, but never at
  // once: where many wait, they can be a minute old when they come.
  const stand = (age, counts) => {
    last = performance.now() - age;
    show(counts);
    if (!document.hidden) timer = setTimeout(ask, Math.max(MINUTE / 3, MINUTE - age));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return clearTimeout(timer);
    const age = performance.now() - last;
    // What stood there while nobody looked can be old by now.
    if (age >= MINUTE) { show({}); void ask(); }
    else timer = setTimeout(ask, MINUTE - age);
  });
  window.addEventListener('pageshow', (event) => { if (event.persisted) { show({}); void ask(); } });
  for (const pressed of ['northstar-form-ready', 'files-turned', 'northstar-own-did']) document.addEventListener(pressed, () => void ask());
  // The AI does its acts while its answer is still open, or in the background.
  document.addEventListener('northstar-changed', () => void ask(true));
  const now = nav.dataset.menuCountsNow && JSON.parse(nav.dataset.menuCountsNow);
  if (now) stand(now.age, now.counts);
  else void ask();
})();
(() => {
  // SCREENS-UPGRADE-1: a field a company shows only for some answers of
  // another waits, still in the form and still empty, until one is chosen. One
  // that holds a value is never hidden, and nothing is cleared or refused here.
  for (const form of document.querySelectorAll('form:has([data-show-when])')) {
    const fields = [...form.querySelectorAll('[data-show-when]')];
    const update = () => {
      for (const field of fields) {
        const on = form.elements.namedItem(field.dataset.showWhen);
        if (!on) continue;
        const controls = [...field.querySelectorAll('input:not([type=hidden],[type=color]),select,textarea')];
        const filled = controls.some((control) => (control.type === 'checkbox' || control.type === 'radio' ? control.checked : control.value !== ''));
        field.hidden = !filled && !field.contains(document.activeElement) && !JSON.parse(field.dataset.showValues).includes(on.value);
      }
    };
    form.addEventListener('change', update);
    form.addEventListener('reset', () => setTimeout(update));
    update();
  }
})();
(() => {
  // OWNER-JOURNEYS-5 (ruling 6): while one of the author's review requests
  // waits for the staff worker (to prepare it, or to make it live), Customize
  // fetches this same page again every few seconds and replaces only the
  // list, so the line changes by itself and nobody reloads to wait. It stops
  // once nothing waits, or after 30 minutes.
  // BATCH-250B (review R4): a failed answer (an error status, a redirect, a
  // network failure, another page) is tried again, up to five times in a row
  // with a growing pause; then the list says that it stopped changing by
  // itself and to reload. BATCH-250 (review W5): the same page answered
  // without the list means no request is left (withdrawn in another tab, say):
  // the list goes, as on that page, and nothing claims the server failed.
  // Right after a change was sent, before any line shows, it is not listed
  // yet: the list keeps waiting. (review R8): only the <ul> is replaced;
  // keyboard focus on a line's control returns to the same control of the
  // same line; one short sentence per changed line is announced in the
  // section's own status line; nothing is fetched while the tab is hidden.
  // BATCH-250B: a line ready on Decisions (waiting for a person, who may
  // approve in another page) is watched every 15 seconds instead of 4.
  // GO-LIVE-WAIT-1: a read that failed (no answer, or a page that says it
  // could not read the requests) keeps the lines last shown and says that the
  // list could not refresh, until a read succeeds.
  const selector = '[data-review-requests]';
  if (!document.querySelector(selector + '[data-review-requests-waiting], ' + selector + '[data-review-requests-watching]')) return;
  const pace = () => (document.querySelector(selector + '[data-review-requests-waiting]') ? 4000 : 15000);
  const until = Date.now() + 30 * 60 * 1000;
  const retries = 5;
  let failed = 0;
  let timer = null;
  const again = (ms) => { clearTimeout(timer); timer = setTimeout(update, ms); };
  const lineKey = (line) => (line.querySelector('strong')?.textContent || '') + '\u0000' + line.getAttribute('data-review-request');
  const lineTitle = (line) => line.querySelector('strong')?.textContent || '';
  const stale = (shown, words) => {
    let note = shown.querySelector('[data-review-requests-stale]');
    if (!words) { note?.remove(); return; }
    if (!note) {
      note = document.createElement('p');
      note.setAttribute('data-review-requests-stale', '');
      note.setAttribute('role', 'status');
      shown.querySelector('ul').before(note);
    }
    if (note.textContent !== words) note.textContent = words;
  };
  const stop = (shown) => {
    stale(shown, '');
    const said = shown.querySelector('[data-review-requests-stopped]');
    if (said) { said.textContent = 'This list stopped changing by itself after the server did not answer. Reload the page to see the latest.'; said.hidden = false; }
    const status = shown.querySelector('[data-review-requests-announce]');
    if (status) status.textContent = 'The list stopped changing by itself. Reload the page.';
  };
  const update = async () => {
    const shown = document.querySelector(selector);
    if (!shown || Date.now() > until) return;
    if (document.hidden) {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) again(0); }, { once: true });
      return;
    }
    let next = null;
    let emptied = false;
    try {
      const response = await fetch(location.href, { credentials: 'same-origin', headers: { accept: 'text/html' } });
      if (response.ok && !response.redirected) {
        const page = new DOMParser().parseFromString(await response.text(), 'text/html');
        next = page.querySelector(selector);
        emptied = !next && page.querySelector('h1') !== null && page.querySelector('h1').textContent === document.querySelector('h1')?.textContent;
      }
    } catch { next = null; }
    if (next && next.hasAttribute('data-review-requests-unread')) next = null;
    if (emptied) {
      failed = 0;
      if (!shown.querySelector('[data-review-request]')) { again(pace()); return; }
      const held = shown.contains(document.activeElement);
      shown.remove();
      if (held) { const title = document.querySelector('h1'); title.tabIndex = -1; title.focus(); }
      return;
    }
    if (!next) {
      failed += 1;
      if (failed > retries) { stop(shown); return; }
      stale(shown, shown.querySelector('[data-review-request]')
        ? 'This list could not be refreshed just now. It shows what was last read and tries again by itself.'
        : 'Your review requests could not be read just now. This list tries again by itself.');
      again(Math.max(pace(), 4000 * failed));
      return;
    }
    failed = 0;
    stale(shown, '');
    shown.removeAttribute('data-review-requests-unread');
    const list = shown.querySelector('ul');
    const fresh = next.querySelector('ul');
    if (list && fresh && list.innerHTML !== fresh.innerHTML) {
      // Where the keyboard was: the same control (by its words) of the same
      // line (by its title), if the new list still has it.
      const active = document.activeElement;
      const from = active && list.contains(active) ? active.closest('[data-review-request]') : null;
      const title = from ? lineTitle(from) : null;
      const words = active && from ? active.textContent : null;
      const before = new Set([...list.querySelectorAll('[data-review-request]')].map(lineKey));
      const imported = document.importNode(fresh, true);
      list.replaceWith(imported);
      shown.querySelector('[data-review-waiting]:not(li [data-review-waiting])')?.remove();
      if (title !== null) {
        const line = [...imported.querySelectorAll('[data-review-request]')].find((one) => lineTitle(one) === title);
        const control = line && [...line.querySelectorAll('a, button')].find((one) => one.textContent === words);
        (control || line?.querySelector('a, button'))?.focus();
      }
      const changed = [...imported.querySelectorAll('[data-review-request]')].filter((line) => !before.has(lineKey(line)));
      const status = shown.querySelector('[data-review-requests-announce]');
      const spoken = (line) => { const copy = line.cloneNode(true); copy.querySelectorAll('form, button').forEach((one) => one.remove()); return copy.textContent.replace(/\s+/g, ' ').trim(); };
      if (status && changed.length) status.textContent = changed.map(spoken).join(' ');
    }
    for (const mark of ['data-review-requests-waiting', 'data-review-requests-watching'])
      shown.toggleAttribute(mark, next.hasAttribute(mark));
    if (next.hasAttribute('data-review-requests-waiting') || next.hasAttribute('data-review-requests-watching')) again(pace());
  };
  again(pace());
})();
(() => {
  for (const form of document.querySelectorAll('[data-customize-action]')) {
    const progress = form.querySelector('[role="status"]');
    if (!progress) continue;
    form.addEventListener('submit', () => {
      progress.hidden = false;
      form.querySelector('button').disabled = true;
    });
    window.addEventListener('pageshow', () => {
      progress.hidden = true;
      form.querySelector('button').disabled = false;
    });
  }
})();
(() => {
  const enhanceTask = (root) => {
    const task = root.querySelector('dialog[data-composition-task]');
    const resume = root.querySelector('[data-task-resume]');
    if (!task || !resume || typeof task.showModal !== 'function') return;
    const open = resume.querySelector('[data-task-open]');
    const close = task.querySelector('[data-task-close]');
    const initial = () => task.querySelector('[data-task-initial-focus]') || task.querySelector('input:not([type="hidden"]), select') || task.querySelector('[data-task-heading]');
    // A resume control marked closed-only is offered only while the dialog is hidden.
    const closedOnly = resume.hasAttribute('data-task-resume-closed-only');
    const show = () => {
      if (task.open) return;
      task.showModal();
      if (closedOnly) resume.hidden = true;
      initial()?.focus();
    };
    task.removeAttribute('open');
    resume.hidden = false;
    close.hidden = false;
    task.classList.add('task-dialog-enhanced');
    open.addEventListener('click', show);
    close.addEventListener('click', () => task.close());
    task.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const controls = [...task.querySelectorAll('button:not([disabled]):not([hidden]), a[href], input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')].filter(control => control.getClientRects().length);
      const index = controls.indexOf(document.activeElement);
      if (controls.length && (index < 0 || (event.shiftKey ? index === 0 : index === controls.length - 1))) {
        event.preventDefault();
        controls[event.shiftKey ? controls.length - 1 : 0].focus();
      }
    });
    task.addEventListener('close', () => {
      resume.hidden = false;
      open.focus();
    });
    // A draft-editor create is cancelled on the server, which writes nothing and
    // returns focus to the originating field; Escape takes that same path.
    const create = task.querySelector('[data-editor-create]');
    if (create) task.addEventListener('cancel', (event) => {
      event.preventDefault();
      create.querySelector('button[value="cancel"]')?.click();
    });
    show();
  };
  enhanceTask(document);
  if (!document.getElementById('record-task-region') || typeof fetch !== 'function' || typeof DOMParser !== 'function' || typeof HTMLDialogElement === 'undefined' || typeof HTMLDialogElement.prototype.showModal !== 'function') return;

  let submitting = false;
  let pageFallback = false;
  let previewTimer;
  let previewGeneration = 0;
  let previewRequest = Promise.resolve();
  const sendTask = async (form, fields) => {
    const body = new URLSearchParams();
    for (const [name, value] of fields) if (typeof value === 'string') body.append(name, value);
    const csrf = document.querySelector('meta[name=erp-csrf]')?.content;
    const response = await fetch(form.action, {
      method: 'POST', credentials: 'same-origin', redirect: 'error',
      headers: { 'x-rain-fragment': 'task', ...(csrf ? { 'x-erp-csrf': csrf } : {}) }, body,
    });
    if (response.headers.get('x-rain-fragment') !== 'fragment') throw new Error('Task response unavailable');
    const refresh = response.headers.get('x-rain-fragment-refresh');
    const fallback = response.headers.get('x-rain-fragment-fallback') === 'page';
    const rendered = new DOMParser().parseFromString(await response.text(), 'text/html');
    return { refresh, fallback, rendered };
  };

  const scheduleReview = (form) => {
    if (!form) return;
    clearTimeout(previewTimer);
    const generation = ++previewGeneration;
    const region = form.parentElement.querySelector('[data-task-inline-review]');
    const review = form.querySelector('footer button[value="prepare"]');
    if (!region || !review) return;
    form.querySelector('[data-task-entry-impact]')?.setAttribute('hidden', '');
    region.hidden = true;
    region.replaceChildren();
    review.hidden = false;
    if (!form.checkValidity()) return;
    // BOOKING-TIMES-1: a stated time that was refused is not offered again by
    // itself: its sentence stays until the time changes or Review is pressed.
    const refusedWhen = form.querySelector('[data-task-when-refused]');
    if (refusedWhen && [...refusedWhen.querySelectorAll('input')].every(input => input.value === input.defaultValue) && [...refusedWhen.querySelectorAll('option')].every(option => option.selected === option.defaultSelected)) return;
    previewTimer = setTimeout(() => {
      previewRequest = previewRequest.then(async () => {
        if (submitting || generation !== previewGeneration || !form.isConnected) return;
        try {
          const { refresh, rendered } = await sendTask(form, new FormData(form, review));
          if (generation !== previewGeneration || !form.isConnected) return;
          if (refresh) {
            const destination = new URL(refresh, location.href);
            if (destination.origin === location.origin) location.assign(destination.href);
            return;
          }
          const preview = rendered.querySelector('#record-task-region [data-task-prepared]');
          if (preview) {
            const errors = [...form.querySelectorAll('.field-error')];
            const errorIds = new Set(errors.map(error => error.id).filter(Boolean));
            for (const control of form.querySelectorAll('[aria-invalid], [aria-describedby]')) {
              control.removeAttribute('aria-invalid');
              const described = (control.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && !errorIds.has(id));
              if (described.length) control.setAttribute('aria-describedby', described.join(' '));
              else control.removeAttribute('aria-describedby');
            }
            errors.forEach(error => error.remove());
            form.parentElement.querySelector('[data-task-input-error]')?.remove();
            preview.querySelector('[data-task-row-review]')?.setAttribute('hidden', '');
            preview.querySelector('button[value="edit"]')?.setAttribute('hidden', '');
            region.replaceChildren(preview);
            region.hidden = false;
            review.hidden = true;
          }
        } catch {
          // The ordinary Review control still offers this read.
        }
      });
    }, 350);
  };

  document.addEventListener('input', (event) => {
    if (event.target instanceof HTMLSelectElement) return;
    scheduleReview(event.target.closest?.('form[data-task-live-review]'));
  });
  document.addEventListener('change', (event) => {
    // Text controls already prepared on input; blur is not another edit.
    if (!(event.target instanceof HTMLSelectElement)) return;
    scheduleReview(event.target.closest?.('form[data-task-live-review]'));
  });

  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (pageFallback || !(form instanceof HTMLFormElement) || form.method !== 'post') return;
    const source = new URL(form.action, location.href);
    if (source.origin !== location.origin || source.pathname !== location.pathname) return;
    const fields = new FormData(form, event.submitter);
    if (!fields.has('compositionAction')) return;
    event.preventDefault();
    if (submitting) return;
    submitting = true;
    clearTimeout(previewTimer);
    ++previewGeneration;
    form.setAttribute('aria-busy', 'true');
    // A stage response replaces the form. Hold its controls while it is in
    // flight so a late replacement cannot discard edits made after submit.
    const pendingRoot = form.closest('[data-composition-task]') || form;
    const pendingControls = [...pendingRoot.querySelectorAll('button, input:not([type="hidden"]), select, textarea')].filter(control => !control.disabled);
    const restoreControls = () => pendingControls.forEach(control => { control.disabled = false; });
    pendingControls.forEach(control => { control.disabled = true; });
    const error = document.querySelector('dialog[open] [data-task-transport-error]') || document.querySelector('#record-task-region [data-task-transport-error]');
    if (error) error.hidden = true;
    try {
      await previewRequest;
      const { refresh, fallback, rendered } = await sendTask(form, fields);
      if (refresh) {
        const destination = new URL(refresh, location.href);
        if (destination.origin !== location.origin) throw new Error('Task refresh unavailable');
        location.assign(destination.href);
        return;
      }
      if (fallback) {
        restoreControls();
        pageFallback = true;
        try {
          form.requestSubmit(event.submitter || undefined);
        } finally {
          pageFallback = false;
        }
        return;
      }
      const replacement = rendered.getElementById('surface-content') || rendered.getElementById('record-task-region');
      const original = replacement && document.getElementById(replacement.id);
      if (!original) throw new Error('Task response unavailable');
      const previous = document.querySelector('dialog[data-composition-task]');
      if (previous) {
        previous.close();
        if (!original.contains(previous)) {
          const resume = previous.previousElementSibling;
          if (resume?.hasAttribute('data-task-resume')) resume.remove();
          previous.remove();
        }
      }
      original.replaceWith(replacement);
      const queues = rendered.getElementById('shell-work-queues');
      if (queues) document.getElementById('shell-work-queues')?.replaceWith(queues);
      enhanceTask(replacement);
      document.dispatchEvent(new Event('northstar-form-ready'));
      (replacement.querySelector('#record-task-region [data-task-result]') || replacement.querySelector('[data-task-recovery]'))?.focus();
      scheduleReview(replacement.querySelector('form[data-task-live-review]'));
    } catch {
      // A missing response cannot say whether a write committed. Keep the
      // task and its server-issued keys and let the person choose to retry.
      if (error) error.hidden = false;
    } finally {
      restoreControls();
      form.removeAttribute('aria-busy');
      submitting = false;
    }
  });
  document.body.setAttribute('data-task-stages-enhanced', '');
  scheduleReview(document.querySelector('form[data-task-live-review]'));
})();
(() => {
  // ADR-0036 behaviour 7: draft-editor reference fields answered in place.
  // Each request is the field's own server-rendered action sent as a same-origin
  // fragment POST; each answer is escaped server HTML naming the one element it
  // replaces -- this field's lookup region, this field, a dependent in the same
  // row, or the create slot. The script decides nothing: it keeps focus, the
  // highlighted option and which request is newest. Anything the server does
  // not answer in place is repeated as the ordinary submit.
  const form = document.getElementById('draft-editor-form');
  // A line that a scan adds later brings the first such field of its page.
  if (!form || typeof fetch !== 'function' || typeof DOMParser !== 'function') return;
  const endpoint = form.getAttribute('action');
  const valueOf = (name) => form.querySelector('input[name="' + name + '"]')?.value ?? '';
  const states = new Map();
  let inflight = 0;
  let native = false;
  document.body.setAttribute('data-reference-enhanced', '');
  const fieldOf = (node) => node instanceof Element ? node.closest('[data-reference-field]') : null;
  const inputOf = (field) => field.querySelector('[data-reference-search]');
  const lookupOf = (field) => field.querySelector('[data-reference-lookup]');
  const optionsOf = (field) => [...field.querySelectorAll('[data-reference-popup] [role="option"]')];
  const state = (field) => {
    let known = states.get(field.id);
    if (!known) {
      known = { seq: Number(lookupOf(field)?.getAttribute('data-reference-seq') || 0), timer: 0, controller: null, active: -1, term: null, requestedTerm: null, quiet: false, pending: false, enter: 0, deferred: '', mutating: false };
      states.set(field.id, known);
    }
    return known;
  };
  const prepare = (field) => {
    for (const option of optionsOf(field)) option.tabIndex = -1;
  };
  const setOpen = (field, open) => {
    const input = inputOf(field);
    field.toggleAttribute('data-reference-open', open);
    input?.setAttribute('aria-expanded', open && field.querySelector('[data-reference-popup]') ? 'true' : 'false');
    if (!open) highlight(field, -1);
  };
  const highlight = (field, index) => {
    const options = optionsOf(field);
    const known = state(field);
    known.active = options.length && index >= 0 ? index % options.length : -1;
    options.forEach((option, position) => option.setAttribute('aria-selected', position === known.active ? 'true' : 'false'));
    const input = inputOf(field);
    if (known.active < 0) input?.removeAttribute('aria-activedescendant');
    else {
      input?.setAttribute('aria-activedescendant', options[known.active].id);
      options[known.active].scrollIntoView({ block: 'nearest' });
    }
  };
  const restore = (field) => {
    const input = inputOf(field);
    const label = input?.getAttribute('data-selected-label');
    if (input && label !== null && input.value !== label) input.value = label;
  };
  const say = (html) => {
    const region = document.getElementById('draft-editor-live');
    if (!region) return;
    const doc = new DOMParser().parseFromString('<template>' + html + '</template>', 'text/html');
    region.replaceChildren(document.importNode(doc.querySelector('template').content, true));
  };
  // A request the script cancelled on purpose (a superseded lookup) is dropped;
  // every other failure -- a page answer, a refused redirect, a lost or broken
  // response -- is repeated as the ordinary submit by whoever still owns it.
  const fallbackError = () => {
    const error = new Error('fallback');
    error.fallback = true;
    return error;
  };
  // Header values priced lines read, as the page shows them now: the server
  // answers by the page when one moved since it last saw it.
  const lineSources = () => Object.fromEntries([...document.querySelectorAll('[data-line-source]')].map((control) => [control.name, control.value]));
  const post = async (body, signal) => {
    try {
      const csrf = document.querySelector('meta[name=erp-csrf]')?.content;
      const response = await fetch(endpoint, { method: 'POST', credentials: 'same-origin', redirect: 'error', signal, headers: { ...(csrf ? { 'x-erp-csrf': csrf } : {}), 'x-rain-fragment': '1', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
      // Drain the actual response before a fallback starts native navigation.
      // Headers can arrive before the body ends, even for an empty page answer.
      // Submitting on the header alone cuts this POST short in the browser.
      const html = await response.text();
      if (response.headers.get('x-rain-fragment-fallback') === 'page' || response.headers.get('x-rain-fragment') !== 'fragment') throw fallbackError();
      return { status: response.status, html };
    } catch (error) {
      if (error && (error.fallback || error.name === 'AbortError')) throw error;
      throw fallbackError();
    }
  };
  // Only bound targets: the requesting field, its lookup region, the same-row
  // dependents the server declared for it, and the create slot.
  const allowedFor = (field) => {
    const control = field.id.replace(/-field$/, '');
    return new Set([field.id, control + '-lookup', 'editor-create-slot', ...(field.getAttribute('data-reference-dependents') || '').split(' ').filter(Boolean)]);
  };
  const apply = (html, allowed) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const template of doc.querySelectorAll('template[data-fragment-target]')) {
      const id = template.getAttribute('data-fragment-target') || '';
      const next = template.content.firstElementChild;
      const target = document.getElementById(id);
      if (!target || !next || next.id !== id || !allowed.has(id)) continue;
      target.replaceWith(document.importNode(next, true));
    }
    const live = doc.querySelector('template[data-fragment-live]');
    if (live) say(live.innerHTML);
  };
  // Leaving the page cancels outstanding requests; that is not a failure to
  // repeat as a submit.
  let leaving = false;
  window.addEventListener('beforeunload', () => {
    leaving = true;
  });
  window.addEventListener('pageshow', () => {
    leaving = false;
  });
  const fallback = (control) => {
    if (leaving || native) return;
    native = true;
    form.requestSubmit(control);
  };
  const lookup = (field, verb) => {
    const input = inputOf(field);
    const button = field.querySelector(verb === 'more' ? '[data-reference-more]' : '[data-reference-submit]');
    if (!input || !button) return;
    const known = state(field);
    if (known.mutating) return;
    clearTimeout(known.timer);
    known.timer = 0;
    const term = input.value === input.getAttribute('data-selected-label') ? '' : input.value;
    // Focus and typing can ask for the same result together. One request
    // already answering it is enough; only a genuinely newer search aborts.
    if (verb !== 'more' && known.pending && known.requestedTerm === term) return;
    known.controller?.abort();
    const controller = new AbortController();
    known.controller = controller;
    known.requestedTerm = term;
    const seq = ++known.seq;
    const allowed = allowedFor(field);
    known.pending = true;
    field.setAttribute('aria-busy', 'true');
    post({ draftSession: valueOf('draftSession'), draftVersion: valueOf('draftVersion'), draftAction: button.value, draftLookupSeq: String(seq), [input.name]: term }, controller.signal)
      .then(({ html }) => {
        // A newer request owns the field; an older answer is dropped unseen.
        if (seq !== known.seq || !html) return;
        known.pending = false;
        known.controller = null;
        apply(html, allowed);
        known.term = term;
        prepare(field);
        if (field.contains(document.activeElement)) {
          setOpen(field, true);
          // A typed term highlights its best match, so Enter takes it; the
          // initial options on focus wait for an arrow key.
          const first = optionsOf(field)[0];
          highlight(field, verb === 'more' ? known.active : term && first && !first.hasAttribute('data-reference-create') && !first.hasAttribute('data-reference-more') ? 0 : -1);
          // Enter pressed before this answer arrived takes its best match; a
          // result chosen from an older answer is taken only if still offered.
          const option = optionsOf(field)[known.active];
          const deferred = known.deferred && optionsOf(field).find((candidate) => candidate.value === known.deferred);
          known.deferred = '';
          if (deferred) choose(field, deferred);
          else if (known.enter === seq && option && !option.hasAttribute('data-reference-create') && !option.hasAttribute('data-reference-more')) choose(field, option);
        }
      })
      .catch((error) => {
        if (error.fallback && seq === known.seq) fallback(button);
      })
      .finally(() => {
        if (seq === known.seq) {
          known.pending = false;
          known.controller = null;
          // Typing schedules the next lookup before its debounce starts.
          // The field is still busy until that scheduled request answers.
          if (!known.timer) field.removeAttribute('aria-busy');
        }
      });
  };
  const refocus = (id) => {
    const field = document.getElementById(id);
    if (!field) return;
    prepare(field);
    state(field).quiet = true;
    inputOf(field)?.focus();
    state(field).quiet = false;
  };
  // A field changes one thing at a time: while a selection, clear or create is
  // answering, further clicks and lookups on it wait. Each request takes the
  // field's next number, and only the newest request's answer is applied, so a
  // delayed answer can never replace a newer selection.
  const choose = (field, option) => {
    const known = state(field);
    if (known.mutating) return;
    if (option.hasAttribute('data-reference-more')) return lookup(field, 'more');
    if (option.hasAttribute('data-reference-create')) return openCreate(field, option);
    const id = field.id;
    // A newer search is still answering: choose once it has, from what it offers.
    if (known.pending || known.timer) {
      known.deferred = option.value;
      if (known.timer) {
        clearTimeout(known.timer);
        known.timer = 0;
        lookup(field, 'search');
      }
      return;
    }
    const mine = ++known.seq;
    known.controller?.abort();
    known.pending = false;
    known.enter = 0;
    known.mutating = true;
    const allowed = allowedFor(field);
    const input = inputOf(field);
    if (input) input.readOnly = true;
    field.setAttribute('aria-busy', 'true');
    inflight++;
    post({ ...lineSources(), draftSession: valueOf('draftSession'), draftVersion: valueOf('draftVersion'), draftAction: option.value, draftLookupSeq: lookupOf(field)?.getAttribute('data-reference-seq') || '', draftFieldGeneration: field.getAttribute('data-reference-generation') || '' })
      .then(({ html }) => {
        if (mine !== known.seq) return;
        apply(html, allowed);
        known.term = null;
        refocus(id);
      })
      .catch((error) => {
        if (error.fallback && mine === known.seq) fallback(option);
      })
      .finally(() => {
        known.mutating = false;
        if (input) input.readOnly = false;
        field.removeAttribute('aria-busy');
        inflight--;
      });
  };
  const clear = (field, button) => {
    const id = field.id;
    const known = state(field);
    if (known.mutating) return;
    const mine = ++known.seq;
    known.controller?.abort();
    known.pending = false;
    known.mutating = true;
    const allowed = allowedFor(field);
    const input = inputOf(field);
    if (input) input.readOnly = true;
    field.setAttribute('aria-busy', 'true');
    inflight++;
    post({ ...lineSources(), draftSession: valueOf('draftSession'), draftVersion: valueOf('draftVersion'), draftAction: button.value, draftFieldGeneration: field.getAttribute('data-reference-generation') || '' })
      .then(({ html }) => {
        if (mine !== known.seq) return;
        apply(html, allowed);
        refocus(id);
      })
      .catch((error) => {
        if (error.fallback && mine === known.seq) fallback(button);
      })
      .finally(() => {
        known.mutating = false;
        if (input) input.readOnly = false;
        field.removeAttribute('aria-busy');
        inflight--;
      });
  };
  // The create flow opens as a modal over the live order and returns to the
  // same field. Cancel (and Escape) is a server submit that reports anything
  // already created; the order itself is never re-rendered.
  const openCreate = (field, option) => {
    const known = state(field);
    if (known.mutating) return;
    // NEW-BESIDE-1: the type's own small form, over this page.
    if (option.hasAttribute('data-beside-new')) {
      clearTimeout(known.timer);
      known.timer = 0;
      known.controller?.abort();
      ++known.seq;
      known.pending = false;
      field.removeAttribute('aria-busy');
      setOpen(field, false);
      option.dispatchEvent(new CustomEvent('northstar-beside', { bubbles: true }));
      return;
    }
    const input = inputOf(field);
    const term = input && input.value !== input.getAttribute('data-selected-label') ? input.value : '';
    const mine = ++known.seq;
    known.controller?.abort();
    known.pending = false;
    known.mutating = true;
    const allowed = allowedFor(field);
    setOpen(field, false);
    field.setAttribute('aria-busy', 'true');
    inflight++;
    post({ ...lineSources(), draftSession: valueOf('draftSession'), draftVersion: valueOf('draftVersion'), draftAction: option.value, draftFieldGeneration: field.getAttribute('data-reference-generation') || '', [input?.name || '']: term })
      .then(({ html }) => {
        if (mine !== known.seq) return;
        apply(html, allowed);
        showCreate(field.id, allowed);
      })
      .catch((error) => {
        if (error.fallback && mine === known.seq) fallback(option);
      })
      .finally(() => {
        known.mutating = false;
        field.removeAttribute('aria-busy');
        inflight--;
      });
  };
  const showCreate = (fieldId, allowed) => {
    const dialog = document.querySelector('#editor-create-slot dialog[data-editor-create-fragment]');
    if (!dialog || typeof dialog.showModal !== 'function') {
      refocus(fieldId);
      return;
    }
    dialog.removeAttribute('open');
    dialog.showModal();
    // The marked field (first problem, else first field) wins; only without one
    // does focus fall to the first control.
    (dialog.querySelector('[data-task-initial-focus]') || dialog.querySelector('input:not([type="hidden"]):not([disabled]), select, textarea, button'))?.focus();
    const createForm = dialog.querySelector('form');
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      const cancel = createForm?.querySelector('button[value="cancel"]');
      if (cancel) submitCreate(createForm, cancel, fieldId, allowed);
    });
    createForm?.addEventListener('submit', (event) => {
      if (native) return;
      event.preventDefault();
      submitCreate(createForm, event.submitter, fieldId, allowed);
    });
  };
  const submitCreate = (createForm, submitter, fieldId, allowed) => {
    if (createForm.hasAttribute('aria-busy')) return;
    createForm.setAttribute('aria-busy', 'true');
    const body = new URLSearchParams(new FormData(createForm));
    for (const [name, value] of Object.entries(lineSources())) body.set(name, value);
    if (submitter?.name) body.set(submitter.name, submitter.value);
    inflight++;
    post(Object.fromEntries(body), undefined)
      .then(({ html }) => {
        apply(html, allowed);
        showCreate(fieldId, allowed);
      })
      .catch((error) => {
        createForm.removeAttribute('aria-busy');
        if (error.fallback && !leaving && !native) {
          native = true;
          createForm.requestSubmit(submitter);
        }
      })
      .finally(() => inflight--);
  };
  for (const field of document.querySelectorAll('[data-reference-field]')) {
    prepare(field);
    if (!field.contains(document.activeElement)) continue;
    // Typed before this script started: that input event is gone, so search now,
    // unless the page already shows the answer for exactly this text.
    const input = inputOf(field);
    const shown = lookupOf(field)?.getAttribute('data-reference-shown') === 'true';
    const typed = input === document.activeElement && input.value !== (input.getAttribute('data-selected-label') ?? '');
    if (typed && !(shown && input.value === input.defaultValue)) lookup(field, 'search');
    else if (shown) setOpen(field, true);
  }
  document.addEventListener('focusin', (event) => {
    const field = fieldOf(event.target);
    if (!field || event.target !== inputOf(field) || state(field).quiet || state(field).timer) return;
    const input = inputOf(field);
    const term = input.value === input.getAttribute('data-selected-label') ? '' : input.value;
    if (state(field).term === term && field.querySelector('[data-reference-popup], .reference-status p')) setOpen(field, true);
    else lookup(field, 'search');
  });
  document.addEventListener('focusout', (event) => {
    const field = fieldOf(event.target);
    if (!field) return;
    setTimeout(() => {
      if (field.isConnected && !field.contains(document.activeElement)) {
        setOpen(field, false);
        restore(field);
      }
    }, 0);
  });
  document.addEventListener('input', (event) => {
    const control = event.target;
    if (control.matches?.('[data-resolved-input]') && control.form) {
      const marker = control.form.elements.namedItem('entered:' + control.name);
      if (marker) marker.value = '1';
    }
    const field = fieldOf(event.target);
    if (!field || event.target !== inputOf(field)) return;
    const known = state(field);
    clearTimeout(known.timer);
    // A pending debounce is work just as an outstanding fetch is. Do not
    // show stale results as ready to choose while new words are waiting.
    field.setAttribute('aria-busy', 'true');
    known.timer = setTimeout(() => {
      known.timer = 0;
      lookup(field, 'search');
    }, 150);
  });
  document.addEventListener('keydown', (event) => {
    const field = fieldOf(event.target);
    if (!field || event.target !== inputOf(field)) return;
    const known = state(field);
    const open = field.hasAttribute('data-reference-open');
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return lookup(field, 'search');
      const count = optionsOf(field).length;
      highlight(field, known.active < 0 ? (event.key === 'ArrowDown' ? 0 : count - 1) : known.active + (event.key === 'ArrowDown' ? 1 : count - 1));
    } else if (event.key === 'Enter') {
      // Enter chooses in the popup; it never submits the order. While the
      // answer to what was typed is still coming, it waits for that answer.
      event.preventDefault();
      if (known.timer) {
        clearTimeout(known.timer);
        known.timer = 0;
        lookup(field, 'search');
      }
      const option = optionsOf(field)[known.active];
      if (known.pending) known.enter = known.seq;
      else if (open && option) choose(field, option);
      else if (!open) lookup(field, 'search');
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(field, false);
      restore(field);
    } else if (event.key === 'Tab') {
      setOpen(field, false);
    }
  });
  // SCAN-1: a scan named the record this box takes (scan-client.ts). It is
  // chosen as an option is, by the box's own answer.
  document.addEventListener('northstar-scan-take', (event) => {
    const field = fieldOf(event.target);
    const { recordId, done } = event.detail;
    const search = field?.querySelector('[data-reference-submit]');
    if (!field || !search || native) return done();
    const id = field.id;
    const known = state(field);
    const mine = ++known.seq;
    known.controller?.abort();
    clearTimeout(known.timer);
    known.timer = 0;
    known.pending = false;
    known.mutating = true;
    const allowed = allowedFor(field);
    const value = search.value.replace(/^search:/, 'take:') + ':' + recordId;
    setOpen(field, false);
    field.setAttribute('aria-busy', 'true');
    inflight++;
    post({ ...lineSources(), draftSession: valueOf('draftSession'), draftVersion: valueOf('draftVersion'), draftAction: value, draftFieldGeneration: field.getAttribute('data-reference-generation') || '' })
      .then(({ html }) => {
        if (mine !== known.seq) return;
        apply(html, allowed);
        known.term = null;
        refocus(id);
      })
      .catch((error) => {
        if (!error.fallback || mine !== known.seq || leaving) return;
        // The page answers: the same act as an ordinary submit.
        search.value = value;
        fallback(search);
      })
      .finally(() => {
        known.mutating = false;
        field.removeAttribute('aria-busy');
        inflight--;
        done();
      });
  });
  document.addEventListener('mousedown', (event) => {
    // Keep focus in the box while an option is pressed.
    if (event.target instanceof Element && event.target.closest('[data-reference-popup]')) event.preventDefault();
  });
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const field = fieldOf(target);
    if (!field || native) return;
    const option = target.closest('[data-reference-popup] [role="option"]');
    const clearButton = target.closest('[data-reference-clear]');
    if (option) {
      event.preventDefault();
      choose(field, option);
    } else if (clearButton) {
      event.preventDefault();
      clear(field, clearButton);
    }
  });
  // The order is not submitted while a field is being changed in place.
  form.addEventListener('submit', (event) => {
    if (native || !inflight) return;
    event.preventDefault();
    say('<p class="draft-note">Wait for the field to finish updating, then try again.</p>');
  });
})();
(() => {
  for (const editor of document.querySelectorAll('[data-address-editor]')) {
    const input = editor.querySelector('input[type=text]');
    const installation = editor.querySelector('select');
    const option = editor.querySelector('template[data-address-option]')?.content.firstElementChild;
    if (!input || !installation || !option) continue;
    const results = editor.querySelector('[data-address-results]');
    const choice = editor.querySelector('input[name$=".choice"]');
    const session = editor.querySelector('input[name$=".session"]').value;
    let generation = 0;
    let timer;
    const update = () => {
      const current = ++generation;
      const text = input.value;
      clearTimeout(timer);
      results.replaceChildren();
      choice.value = '';
      if (text.trim().length < 3 || !installation.value) return;
      timer = setTimeout(async () => {
        try {
          const body = new URLSearchParams({
            fieldId: editor.dataset.field, queryId: editor.dataset.query,
            recordId: editor.dataset.record, installationId: installation.value, text, session,
          });
          const csrf = input.closest('form')?.querySelector('input[name="csrf"]')?.value;
          if (csrf) body.set('csrf', csrf);
          const response = await fetch('/address/suggest', { method: 'POST', body });
          if (!response.ok) throw new Error();
          const offered = await response.json();
          if (current !== generation) return;
          results.textContent = offered.attribution;
          for (const row of offered.suggestions) {
            const button = option.cloneNode(true);
            button.textContent = row.label;
            button.onclick = () => {
              choice.value = row.handle;
              results.textContent = row.label + ' · ' + offered.attribution;
            };
            results.append(button);
          }
        } catch {
          if (current === generation) results.textContent = 'Suggestions unavailable. You can save the typed address.';
        }
      }, 350);
    };
    input.addEventListener('input', update);
    installation.addEventListener('change', update);
  }
  // FILE-ROOM-1: people are told before the room for files is full.
  document.addEventListener('files-room', (event) => {
    const used = Number(event.detail);
    for (const place of document.querySelectorAll('[data-files-room]')) {
      place.hidden = !used;
      place.textContent = !used ? '' : used >= 100
        ? 'The room for files is full. New files cannot be added until whoever runs this system gives your business more.'
        : 'The room for files is ' + used + ' % full. Ask whoever runs this system for more before it is full.';
    }
  });
  // FILE-SEARCH-3: where nothing reads files it is said once, not beside each.
  document.addEventListener('files-unread', () => {
    if (document.querySelector('[data-files-unread]')) return;
    const place = document.querySelector('[data-files-room]') || document.querySelector('[data-documents-status]');
    if (!place) return;
    const said = document.createElement('p');
    said.className = 'files-field__note';
    said.dataset.filesUnread = '';
    said.textContent = '${NO_FILE_READ}';
    place.after(said);
  });
  for (const panel of document.querySelectorAll('[data-documents]')) {
    const status = panel.querySelector('[data-documents-status]');
    const requestURL = (mode) => {
      const url = new URL(panel.dataset.documents, window.location.origin);
      url.searchParams.set('mode', mode);
      return url;
    };
    const more = panel.querySelector('[data-documents-more]');
    let next = null;
    let generation = 0;
    const refresh = async (after = null) => {
      const request = ++generation;
      const url = requestURL('list');
      if (after) url.searchParams.set('after', after);
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error('Files are unavailable for this record.');
      if (response.headers.get('x-files-off')) document.dispatchEvent(new Event('files-off-open'));
      if (response.headers.get('x-files-unread')) document.dispatchEvent(new Event('files-unread'));
      if (!after) document.dispatchEvent(new CustomEvent('files-room', { detail: response.headers.get('x-file-room') }));
      const records = await response.json();
      if (request !== generation) return;
      next = response.headers.get('x-next-document-link');
      more.hidden = !next;
      for (const field of panel.querySelectorAll('[data-document-field]')) {
        const list = field.querySelector('[data-document-rows]');
        if (!after) list.replaceChildren();
        const files = records.filter((record) => (record.fieldId || '') === field.dataset.documentField);
        for (const file of files) {
          const item = document.createElement('li');
          item.textContent = file.fileName + ' ';
          item.dataset.fileLink = file.linkId;
          item.dataset.fileName = file.fileName;
          for (const mode of ['preview', 'download']) {
            const url = requestURL(mode);
            url.searchParams.set('link', file.linkId);
            url.searchParams.set('version', file.versionId);
            const link = document.createElement('a');
            link.href = url.href;
            link.textContent = mode === 'preview' ? 'Preview' : 'Download';
            link.setAttribute('aria-label', link.textContent + ' ' + file.fileName);
            if (mode === 'preview') {
              link.target = '_blank';
              link.rel = 'noopener';
            }
            item.append(link, ' ');
          }
          if (file.notSearched) {
            const note = document.createElement('span');
            note.className = 'files-field__note';
            note.dataset.fileNotSearched = '';
            note.textContent = file.notSearched;
            item.append(note);
          }
          list.append(item);
        }
        if (!list.childElementCount && !next) {
          const item = document.createElement('li');
          item.textContent = 'No files yet';
          list.append(item);
        }
      }
      document.dispatchEvent(new Event('files-listed'));
    };
    const showError = (error) => { status.textContent = error.message || 'Files are unavailable.'; };
    more.addEventListener('click', async () => {
      more.disabled = true;
      try { await refresh(next); } catch (error) { showError(error); }
      finally { more.disabled = false; }
    });
    panel.addEventListener('toggle', () => {
      if (panel.open) void refresh().catch(showError);
    });
    document.addEventListener('files-turned', () => {
      if (panel.open) void refresh().catch(showError);
    });
    for (const form of panel.querySelectorAll('[data-document-generate]')) {
      let retryKey = null;
      let without = null;
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = form.querySelector('button');
        const url = requestURL('generate');
        if (without) url.searchParams.set('without', without);
        without = null;
        retryKey ??= window.crypto.randomUUID();
        url.searchParams.set('retryKey', retryKey);
        url.searchParams.set('template', form.dataset.documentGenerate);
        button.disabled = true;
        status.textContent = 'Generating PDF…';
        try {
          const csrf = document.querySelector('meta[name=erp-csrf]')?.content;
          const response = await fetch(url, { method: 'POST', headers: csrf ? { 'x-erp-csrf': csrf } : {} });
          if (!response.ok) {
            const refusal = await response.json();
            if (response.status === 409) retryKey = null;
            without = refusal.without || null;
            throw new Error(refusal.message);
          }
          retryKey = null;
          await refresh();
          status.textContent = 'PDF attached.';
        } catch (error) {
          showError(error);
        } finally {
          button.disabled = false;
        }
      });
    }
    for (const form of panel.querySelectorAll('[data-document-upload]')) {
      let retryKey = null;
      const input = form.elements.namedItem('file');
      const photo = form.elements.namedItem('photo');
      const category = form.elements.namedItem('category');
      const camera = form.querySelector('[data-document-camera]');
      const canCapture = 'capture' in photo && window.matchMedia('(pointer: coarse)').matches;
      const refreshCamera = () => {
        camera.hidden = !canCapture || (category && category.selectedOptions[0]?.dataset.image !== 'true');
        if (camera.hidden) photo.value = '';
      };
      refreshCamera();
      form.addEventListener('change', (event) => {
        retryKey = null;
        if (event.target === photo) input.value = '';
        if (event.target === input) photo.value = '';
        refreshCamera();
      });
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const file = input.files[0] || photo.files[0];
        if (!file) {
          status.textContent = 'Choose a file to attach.';
          return;
        }
        const url = requestURL('upload');
        retryKey ??= window.crypto.randomUUID();
        url.searchParams.set('retryKey', retryKey);
        url.searchParams.set('fileName', file.name);
        if (form.dataset.field) url.searchParams.set('field', form.dataset.field);
        if (category?.value) url.searchParams.set('category', category.value);
        const button = form.querySelector('button');
        button.disabled = true;
        status.textContent = '';
        try {
          const csrf = document.querySelector('meta[name=erp-csrf]')?.content;
          const response = await fetch(url, { method: 'POST', headers: csrf ? { 'x-erp-csrf': csrf } : {}, body: file });
          if (!response.ok) {
            const refusal = await response.json();
            throw new Error(refusal.message);
          }
          form.reset();
          refreshCamera();
          retryKey = null;
          await refresh();
          status.textContent = 'File attached.';
        } catch (error) {
          showError(error);
        } finally {
          button.disabled = false;
        }
      });
    }
  }
})();
(() => {
  const roots = document.querySelectorAll('[data-files-fields]');
  if (!roots.length || typeof XMLHttpRequest !== 'function' || typeof FileReader !== 'function') return;
  const csrf = () => document.querySelector('meta[name=erp-csrf]')?.content;
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  /*files-list:start*/
  const lane = (size) => {
    let running = 0;
    const queue = [];
    const done = () => { running--; next(); };
    const next = () => {
      while (running < size && queue.length) { running++; queue.shift()().then(done, done); }
    };
    return (job) => new Promise((resolve, reject) => { queue.push(() => job().then(resolve, reject)); next(); });
  };
  // The server serves two transfers at a time and answers 429 beyond that.
  const UPLOAD_SLOTS = 2;
  const uploads = lane(UPLOAD_SLOTS);
  const reads = lane(1);
  const retrying = async (attempt) => {
    for (let tries = 0; ; tries++) {
      const result = await attempt();
      if (result.status !== 429 || tries >= 6) return result;
      await pause(Math.min(4000, 500 * (tries + 1)));
    }
  };
  // The stored list of one record. The newest request wins: an older answer
  // that lands late is ignored and waits for the newest one instead. A failed
  // request rejects, so callers know nothing was shown.
  const createStoredList = (load) => {
    let generation = 0;
    let latest = Promise.resolve(true);
    const listeners = [];
    const run = async (mine) => {
      const records = await load();
      if (mine !== generation) return latest;
      for (const listener of listeners) listener(records);
      return true;
    };
    return {
      subscribe: (listener) => { listeners.push(listener); },
      refresh: () => { latest = run(++generation); return latest; },
    };
  };
  // A tile whose upload was stored stays until a list that includes it is
  // shown; a failed list leaves it, so a stored file never vanishes.
  const withoutListed = (local) => local.filter((item) => item.state !== 'done');
  const finishStored = async (item, refresh) => {
    item.state = 'done';
    item.percent = 100;
    try { await refresh(); return true; } catch { return false; }
  };
  // The upload request: the names the server's route reads (a test holds the
  // two together) and the header it takes the form token in.
  const CSRF_HEADER = 'x-erp-csrf';
  const uploadParams = (item, fieldId) => ({
    retryKey: item.retryKey,
    fileName: item.file.name,
    field: fieldId,
    category: item.category,
  });
  // What the grid shows: stored files and this page's uploads always, the add
  // tile last only where there is one (uploads off: no add tile, files stay).
  const gridChildren = (storedTiles, local, addItem) => [
    ...storedTiles,
    ...local.map((item) => item.li),
    ...(addItem ? [addItem] : []),
  ];
  /*files-list:end*/
  const ICONS = {
    image: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5-5 4 4 3-3 4 4"/></svg>',
    file: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
  };
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const icon = (kind) => {
    const node = el('span', 'files-tile__icon');
    node.setAttribute('aria-hidden', 'true');
    node.innerHTML = ICONS[kind];
    return node;
  };
  // Some computers say nothing, or the wrong thing, of a file they know by its
  // name; the server looks at what is in it.
  const BY_NAME = {
    txt: 'text/plain', csv: 'text/csv',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  const kindOf = (file, allowed) => {
    const named = BY_NAME[(file.name.split('.').pop() || '').toLowerCase()];
    return allowed.indexOf(file.type) < 0 && named ? named : file.type;
  };
  const dataUrl = (blob) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
  for (const root of roots) {
    const endpoint = (mode, params) => {
      const url = new URL(root.dataset.filesFields, window.location.origin);
      url.searchParams.set('mode', mode);
      for (const key of Object.keys(params || {})) if (params[key]) url.searchParams.set(key, params[key]);
      return url;
    };
    const loadStored = async () => {
      const records = [];
      let after = null;
      for (let page = 0; page < 20; page++) {
        const url = endpoint('list', { after });
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error('unavailable');
        if (response.headers.get('x-files-off')) document.dispatchEvent(new Event('files-off-open'));
        if (response.headers.get('x-files-unread')) document.dispatchEvent(new Event('files-unread'));
        if (!after) document.dispatchEvent(new CustomEvent('files-room', { detail: response.headers.get('x-file-room') }));
        records.push(...(await response.json()));
        after = response.headers.get('x-next-document-link');
        if (!after) break;
      }
      return records;
    };
    const list = createStoredList(loadStored);
    const refresh = list.refresh;
    for (const block of root.querySelectorAll('[data-files-field]')) {
      const grid = block.querySelector('[data-files-grid]');
      const status = block.querySelector('[data-files-status]');
      const addItem = block.querySelector('[data-files-add-item]');
      const add = block.querySelector('[data-files-add]');
      const input = block.querySelector('[data-files-input]');
      const photo = block.querySelector('[data-files-photo]');
      const camera = block.querySelector('[data-document-camera]');
      const select = block.querySelector('[data-files-category-select]');
      const fieldId = block.dataset.documentField;
      const image = block.dataset.filesKind === 'image';
      const noun = image ? 'image' : 'file';
      const max = Number(block.dataset.maxCount);
      // What this field takes now: the chosen category's own types and size,
      // else the field's.
      const rules = () => {
        const option = select && select.selectedOptions[0];
        const chosen = option && option.value ? option.dataset : null;
        return {
          allowed: (chosen ? chosen.accept : block.dataset.filesAccept).split(','),
          limit: Number(chosen ? chosen.limit : block.dataset.filesLimit),
          limitLabel: chosen ? chosen.limitLabel : block.dataset.filesLimitLabel,
          words: chosen ? chosen.typeWords : block.dataset.filesTypeWords,
        };
      };
      let stored = [];
      let storedTiles = [];
      let local = [];
      // Stored tiles are built once per version, so a refresh does not
      // download the pictures again.
      const built = new Map();
      const say = (text) => { status.textContent = text; };
      block.setAttribute('data-files-enhanced', '');
      const used = () => stored.length + local.filter((item) => item.state !== 'error').length;
      const render = () => {
        // Redrawing must not drop the focus a person has on a tile or button.
        // Stored files are drawn even where uploads are off (no add tile).
        const focused = document.activeElement;
        grid.replaceChildren(...gridChildren(storedTiles, local, addItem));
        if (focused && focused !== document.activeElement && grid.contains(focused)) focused.focus();
        if (addItem) addItem.hidden = used() >= max;
      };
      // FILE-SEARCH-3: why a search does not look into it; a later look may differ.
      const searchNote = (li, record) => {
        let note = li.querySelector('[data-file-not-searched]');
        if (!record.notSearched) { if (note) note.remove(); return; }
        if (!note) {
          note = el('p', 'files-tile__note');
          note.dataset.fileNotSearched = '';
          li.append(note);
        }
        note.textContent = record.notSearched;
      };
      const storedTile = (record) => {
        const kept = built.get(record.versionId);
        if (kept) { searchNote(kept, record); return kept; }
        const li = el('li', 'files-tile files-item');
        built.set(record.versionId, li);
        li.dataset.state = 'done';
        const link = el('a', 'files-tile__face');
        const url = endpoint('preview', { link: record.linkId, version: record.versionId });
        link.href = url.href;
        link.target = '_blank';
        link.rel = 'noopener';
        link.setAttribute('aria-label', 'Open ' + record.fileName);
        const isImage = record.contentType.indexOf('image/') === 0;
        link.append(icon(isImage ? 'image' : 'file'));
        if (isImage) {
          // FILE-ROOM-1: the small copy; a picture that has none is shown itself.
          const small = endpoint('small', { link: record.linkId, version: record.versionId });
          reads(() => retrying(async () => {
            let response = await fetch(small);
            if (response.status === 404) response = await fetch(url);
            return { status: response.status, blob: response.ok ? await response.blob() : null };
          })).then(async (result) => {
            const source = result.blob ? await dataUrl(result.blob) : null;
            if (!source) { built.delete(record.versionId); return; }
            const picture = el('img', 'files-tile__image');
            picture.alt = '';
            picture.src = source;
            link.replaceChildren(picture);
          });
        }
        const save = el('a', 'files-tile__download', 'Download');
        save.href = endpoint('download', { link: record.linkId, version: record.versionId }).href;
        save.setAttribute('aria-label', 'Download ' + record.fileName);
        li.append(link, el('span', 'files-tile__name', record.fileName), save);
        searchNote(li, record);
        li.dataset.fileLink = record.linkId;
        li.dataset.fileName = record.fileName;
        return li;
      };
      const paint = (item) => {
        const li = item.li;
        li.dataset.state = item.state;
        const face = li.querySelector('.files-tile__face');
        if (item.preview && !face.querySelector('img')) {
          const picture = el('img', 'files-tile__image');
          picture.alt = '';
          picture.src = item.preview;
          face.replaceChildren(picture, ...Array.from(face.querySelectorAll('.files-tile__progress')));
        }
        const bar = li.querySelector('.files-tile__progress');
        bar.hidden = item.state !== 'uploading';
        bar.setAttribute('aria-valuenow', String(item.percent));
        bar.firstChild.style.width = item.percent + '%';
        const message = li.querySelector('.files-tile__message');
        message.textContent = item.message;
        message.hidden = !item.message;
        li.querySelector('[data-files-retry]').hidden = !(item.state === 'error' && item.retryable);
        li.querySelector('[data-files-dismiss]').hidden = item.state !== 'error';
      };
      const fail = (item, text, retryable) => {
        item.state = 'error';
        item.message = text;
        item.retryable = retryable;
        paint(item);
        render();
        // The tile's message is the alert; the status line only names the file.
        say(item.file.name + ' was not added');
      };
      const send = (item) => retrying(() => new Promise((resolve) => {
        const request = new XMLHttpRequest();
        request.open('POST', endpoint('upload', uploadParams(item, fieldId)));
        const token = csrf();
        if (token) request.setRequestHeader(CSRF_HEADER, token);
        if (item.kind) request.setRequestHeader('content-type', item.kind);
        request.upload.onprogress = (event) => {
          if (!event.lengthComputable) return;
          item.percent = Math.round((event.loaded / event.total) * 100);
          paint(item);
        };
        request.onload = () => resolve({ status: request.status, text: request.responseText });
        request.onerror = () => resolve({ status: 0, text: '' });
        request.ontimeout = request.onerror;
        request.onabort = request.onerror;
        request.send(item.file);
      }));
      const start = async (item) => {
        item.state = 'uploading';
        item.message = '';
        item.percent = 0;
        paint(item);
        say('Uploading ' + item.file.name);
        if (item.photo) {
          item.file = await uploads(() => smallerPhoto(item.file, 1048576, false));
          item.photo = false;
          item.kind = item.file.type;
          if (item.rules.allowed.indexOf(item.kind) < 0) { fail(item, 'Only ' + item.rules.words, false); return; }
        }
        const result = await uploads(() => send(item));
        if (result.status === 201) {
          const listed = await finishStored(item, refresh);
          paint(item);
          if (listed) { render(); say(item.file.name + ' added'); }
          else say(item.file.name + ' added. The list could not be refreshed.');
          return;
        }
        let body = null;
        try { body = JSON.parse(result.text); } catch { body = null; }
        const said = body && typeof body.message === 'string' && body.message.length < 140 ? body.message : '';
        if (result.status === 413) {
          if (item.file.size > item.rules.limit) fail(item, 'Too large: limit is ' + item.rules.limitLabel, false);
          else fail(item, said || 'Upload failed. Retry', false);
        }
        else if (result.status === 415) fail(item, 'Only ' + item.rules.words, false);
        else if (result.status >= 400 && result.status < 500 && result.status !== 429 && said) fail(item, said, true);
        else fail(item, 'Upload failed. Retry', true);
      };
      const makeItem = (file) => {
        const li = el('li', 'files-tile files-item');
        li.tabIndex = -1;
        const face = el('div', 'files-tile__face');
        face.append(icon(image ? 'image' : 'file'));
        const bar = el('div', 'files-tile__progress');
        bar.setAttribute('role', 'progressbar');
        bar.setAttribute('aria-label', 'Uploading ' + file.name);
        bar.setAttribute('aria-valuemin', '0');
        bar.setAttribute('aria-valuemax', '100');
        bar.append(el('span', 'files-tile__bar'));
        face.append(bar);
        const message = el('p', 'files-tile__message');
        message.id = 'files-message-' + window.crypto.randomUUID();
        const retry = el('button', 'files-tile__action', 'Retry');
        retry.type = 'button';
        retry.dataset.filesRetry = '';
        retry.setAttribute('aria-label', 'Retry ' + file.name);
        retry.setAttribute('aria-describedby', message.id);
        const dismiss = el('button', 'files-tile__action', 'Dismiss');
        dismiss.type = 'button';
        dismiss.dataset.filesDismiss = '';
        dismiss.setAttribute('aria-label', 'Dismiss ' + file.name);
        dismiss.setAttribute('aria-describedby', message.id);
        li.append(face, el('span', 'files-tile__name', file.name), message, retry, dismiss);
        const item = {
          file, li, state: 'ready', percent: 0, message: '', retryable: false, preview: null,
          retryKey: window.crypto.randomUUID(),
          category: block.dataset.filesCategory || (select && select.value) || '',
          rules: rules(),
        };
        retry.addEventListener('click', () => {
          if (used() >= max) { fail(item, 'Up to ' + max + ' ' + noun + (max === 1 ? '' : 's') + ' can be added', false); return; }
          void start(item);
        });
        dismiss.addEventListener('click', () => {
          local.splice(local.indexOf(item), 1);
          render();
          (add && !add.hidden ? add : grid).focus?.();
          // A failed upload may still have been stored (the connection can
          // drop after the server has the file): read the list again.
          void refresh().catch(() => undefined);
        });
        if (file.type.indexOf('image/') === 0 && file.size <= item.rules.limit) {
          dataUrl(file).then((source) => { if (source) { item.preview = source; paint(item); } });
        }
        return item;
      };
      const choose = (files) => {
        if (select && !select.value) { say('Choose a category first.'); return; }
        let room = max - used();
        for (const file of Array.from(files)) {
          const item = makeItem(file);
          local.push(item);
          paint(item);
          item.photo = file.type.indexOf('image/') === 0 && file.type !== 'image/png' && item.rules.allowed.indexOf('image/jpeg') >= 0;
          item.kind = kindOf(file, item.rules.allowed);
          if (!item.photo && item.rules.allowed.indexOf(item.kind) < 0) fail(item, 'Only ' + item.rules.words, false);
          else if (!item.photo && file.size > item.rules.limit) fail(item, 'Too large: limit is ' + item.rules.limitLabel, false);
          else if (room <= 0) fail(item, 'Up to ' + max + ' ' + noun + (max === 1 ? '' : 's') + ' can be added', false);
          else { room--; void start(item); }
        }
        render();
      };
      list.subscribe((records) => {
        stored = records.filter((record) => (record.fieldId || '') === fieldId);
        storedTiles = stored.map(storedTile);
        local = withoutListed(local);
        render();
        document.dispatchEvent(new Event('files-listed'));
      });
      if (!add || !input) continue;
      add.hidden = false;
      add.addEventListener('click', () => input.click());
      if (select) select.addEventListener('change', () => { input.accept = rules().allowed.join(','); });
      input.addEventListener('change', () => { choose(input.files); input.value = ''; });
      for (const target of [grid]) {
        target.addEventListener('dragover', (event) => { event.preventDefault(); add.dataset.dragging = ''; });
        target.addEventListener('dragleave', () => { delete add.dataset.dragging; });
        target.addEventListener('drop', (event) => {
          event.preventDefault();
          delete add.dataset.dragging;
          if (event.dataTransfer && event.dataTransfer.files.length) choose(event.dataTransfer.files);
        });
      }
      if (camera && photo && window.matchMedia('(pointer: coarse)').matches) {
        camera.hidden = false;
        photo.addEventListener('change', () => { choose(photo.files); photo.value = ''; });
      }
    }
    const show = () => refresh().catch(() => {
      for (const status of root.querySelectorAll('[data-files-status]')) status.textContent = 'Files are unavailable for this record.';
    });
    document.addEventListener('files-turned', () => void show());
    void show();
  }
})();
(() => {
  // FILE-OFF-1: a file is taken off with a reason, and put back.
  const parts = document.querySelector('template[data-files-off-parts]')?.content;
  const panel = document.querySelector('[data-documents]');
  if (!parts || !panel) return;
  const section = parts.querySelector('[data-files-off]').cloneNode(true);
  const ask = section.querySelector('[data-files-off-ask]');
  const reason = ask.elements.namedItem('reason');
  const status = section.querySelector('[data-files-off-status]');
  const list = section.querySelector('[data-files-off-list]');
  const endpoint = (mode, params) => {
    const url = new URL(panel.dataset.documents, window.location.origin);
    url.searchParams.set('mode', mode);
    for (const key of Object.keys(params || {})) url.searchParams.set(key, params[key]);
    return url;
  };
  let told = { mayTakeOff: [], files: [], older: false };
  let asked = null;
  let generation = 0;
  let busy = false;
  const seenOf = (linkId) => (told.files.find((file) => file.linkId === linkId) || { seen: 0 }).seen;
  const say = (text) => { status.textContent = text; section.hidden = !text && !told.files.length && ask.hidden; };
  const button = (which, name, press) => {
    const node = parts.querySelector(which).cloneNode(true);
    node.setAttribute('aria-label', node.textContent + ' ' + name);
    node.addEventListener('click', press);
    return node;
  };
  const keep = () => { asked = null; ask.hidden = true; reason.value = ''; say(''); };
  // The lists are drawn elsewhere; each file this person may take off gets its button.
  const mark = () => {
    for (const item of document.querySelectorAll('[data-file-link]')) {
      const linkId = item.dataset.fileLink;
      const has = item.querySelector('[data-file-take-off]');
      if (told.mayTakeOff.indexOf(linkId) < 0) { if (has) has.remove(); continue; }
      if (has) continue;
      const press = button('[data-file-take-off]', item.dataset.fileName, () => {
        asked = linkId;
        section.querySelector('[data-files-off-question]').textContent = 'Why is “' + item.dataset.fileName + '” taken off?';
        ask.hidden = false;
        say('');
        reason.focus();
      });
      item.append(press);
    }
  };
  const draw = () => {
    list.replaceChildren(...told.files.map((file) => {
      const item = document.createElement('li');
      const open = document.createElement('a');
      open.href = endpoint('preview', { link: file.linkId, version: file.versionId }).href;
      open.target = '_blank';
      open.rel = 'noopener';
      open.textContent = file.fileName;
      open.setAttribute('aria-label', 'Open ' + file.fileName);
      item.append(open);
      if (file.off && file.may) {
        const press = button('[data-file-put-back]', file.fileName, () => void turn('put-back', file.linkId, '', file.fileName + ' is back on the record.'));
        item.append(' ', press);
      }
      const turns = document.createElement('ul');
      for (const one of file.turns) {
        const line = document.createElement('li');
        line.textContent = one.when + ': ' + (one.off ? 'taken off' : 'put back') + ' by ' + one.who + (one.off ? ': ' + one.reason : '');
        turns.append(line);
      }
      item.append(turns);
      return item;
    }));
    if (told.older) {
      const item = document.createElement('li');
      item.textContent = 'Older ones are not listed.';
      list.append(item);
    }
  };
  const load = async () => {
    const mine = ++generation;
    const response = await fetch(endpoint('changes'), { cache: 'no-store' });
    if (!response.ok) throw new Error('What was taken off could not be read.');
    const next = await response.json();
    if (mine !== generation) return;
    told = next;
    draw();
    mark();
    section.hidden = !told.files.length && ask.hidden && !status.textContent;
  };
  const turn = async (mode, linkId, why, done) => {
    if (busy) return;
    busy = true;
    let words = done;
    try {
      const csrf = document.querySelector('meta[name=erp-csrf]')?.content;
      const response = await fetch(endpoint(mode, { link: linkId, seen: seenOf(linkId) }), {
        method: 'POST',
        headers: { 'content-type': 'text/plain; charset=utf-8', ...(csrf ? { 'x-erp-csrf': csrf } : {}) },
        body: why,
      });
      if (!response.ok) words = (await response.json()).message;
      else if (mode === 'take-off') keep();
    } catch { words = 'That did not go through. Try again.'; }
    try { await load(); } catch (error) { words += ' ' + error.message; }
    busy = false;
    document.dispatchEvent(new Event('files-turned'));
    say(words);
  };
  ask.addEventListener('submit', (event) => {
    event.preventDefault();
    if (asked) void turn('take-off', asked, reason.value, 'The file is taken off. It can be opened and put back here.');
  });
  section.querySelector('[data-files-off-keep]').addEventListener('click', keep);
  document.addEventListener('files-listed', () => {
    if (!section.isConnected) return;
    // A file added on this page is not known yet: it may be this person's own.
    const known = Array.from(document.querySelectorAll('[data-file-link]')).every((item) => item.dataset.fileKnown);
    for (const item of document.querySelectorAll('[data-file-link]')) item.dataset.fileKnown = '1';
    mark();
    if (!known) void load().catch(() => undefined);
  });
  // The list of files says whether files are taken off here at all.
  document.addEventListener('files-off-open', () => {
    if (section.isConnected) return;
    panel.closest('section').after(section);
    void load().catch(() => undefined);
  });
})();
(() => {
  const mapRegion = root => root.querySelector('[data-map-state]')?.closest('.surface-grid');
  const region = () => mapRegion(document);
  const state = root => root?.querySelector('[data-map-state]')?.dataset.mapState;
  if (!state(region()) || typeof fetch !== 'function' || typeof DOMParser !== 'function') return;
  const mountBasemap = async root => {
    const slot = root.querySelector('[data-map-frame]');
    if (!slot) return;
    try {
      const csrf = document.querySelector('meta[name=erp-csrf]')?.content;
      const response = await fetch(slot.dataset.mapFrame, {method:'POST',credentials:'same-origin',
        redirect:'error', headers:csrf?{'x-erp-csrf':csrf}:{}, body:new URLSearchParams()});
      if (!response.ok || !slot.isConnected) return;
      const display = await response.json();
      const url = new URL(display.frame);
      if (!slot.isConnected || url.protocol!=='https:' || url.hostname===location.hostname) return;
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
      frame.referrerPolicy = 'origin';
      frame.title = String(display.title ?? '');
      frame.addEventListener('load', () => frame.contentWindow?.postMessage(display.camera, url.origin), {once:true});
      frame.src = url.href;
      slot.replaceChildren(frame);
    } catch { /* The stop list and background status stay visible. */ }
  };
  window.addEventListener('message', event => {
    const root = region();
    const frame = root?.querySelector('[data-map-frame] iframe');
    if (!frame || event.source !== frame.contentWindow || event.origin !== new URL(frame.src).origin) return;
    if (event.data !== 'basemap-ready' && event.data !== 'basemap-unavailable') return;
    const ready = event.data === 'basemap-ready';
    root.querySelector('[data-map-overlay]').setAttribute('visibility', ready ? 'visible' : 'hidden');
    root.querySelector('[data-map-status]').hidden = ready;
  });
  mountBasemap(region());
  let generation = 0;
  let drag = null;
  history.replaceState(history.state, '', state(region()));
  const navigate = async (target, push) => {
    const mine = ++generation;
    const origin = region();
    const x = window.scrollX, y = window.scrollY;
    const focused = origin.contains(document.activeElement) ? document.activeElement : null;
    const focusName = focused?.getAttribute('name');
    const focusText = focused?.matches('[data-pan-link]') ? focused.textContent : null;
    try {
      const url = new URL(target, location.href);
      if (url.origin !== location.origin || url.pathname !== '/') throw Error();
      const csrf = document.querySelector('meta[name=erp-csrf]')?.content;
      const response = await fetch(url, {method:'POST',credentials:'same-origin',redirect:'error',
        headers:{'x-rain-fragment':'map',...(csrf?{'x-erp-csrf':csrf}:{})},body:new URLSearchParams()});
      if(!response.ok || response.headers.get('x-rain-fragment') !== 'fragment') throw Error();
      const html = new DOMParser().parseFromString(await response.text(),'text/html');
      if (mine !== generation || !origin.isConnected) return;
      const next = mapRegion(html);
      const canonical = new URL(state(next),location.href);
      if (!next || !state(next) || canonical.origin!==location.origin || canonical.pathname!=='/') throw Error();
      origin.replaceWith(next);
      mountBasemap(next);
      if(push) history.pushState(null,'',canonical.href);
      else history.replaceState(history.state,'',canonical.href);
      const focus = Array.from(next.querySelectorAll('a,button,select,input')).find(el=>
        (focusName && el.name===focusName) || (focusText && el.textContent===focusText));
      if(focused) (focus??next.querySelector('#map'))?.focus({preventScroll:true});
      window.scrollTo(x,y);
    } catch {
      if(mine===generation) location.assign(target);
    }
  };
  document.addEventListener('click', event=>{
    const a=event.target.closest?.('[data-pan-link]');
    if(!a || !region()?.contains(a) || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); navigate(a.href,true);
  });
  document.addEventListener('submit', event=>{
    const form=event.target;
    if(!form.matches('[data-map-form]') || !region()?.contains(form)) return;
    event.preventDefault();
    const url=new URL(form.action);url.search=new URLSearchParams(new FormData(form));navigate(url.href,true);
  });
  document.addEventListener('pointerdown',event=>{
    const svg=event.target.closest?.('svg[data-map-drag]');
    if(!svg || !region()?.contains(svg) || !event.isPrimary || event.button!==0 || event.target.closest('a')) return;
    event.preventDefault();
    svg.setPointerCapture(event.pointerId);
    drag={svg,x:event.clientX,y:event.clientY,id:event.pointerId};
  });
  document.addEventListener('pointerup',event=>{
    if(!drag || drag.id!==event.pointerId) return;
    const {svg,x,y}=drag;drag=null;
    if(!svg.isConnected || Math.hypot(x-event.clientX,y-event.clientY)<6) return;
    const bounds=svg.getBoundingClientRect(), box=svg.viewBox.baseVal;
    const url=new URL(state(region()),location.href);
    const bounded=(delta,pixels,display)=>Math.max(-pixels,Math.min(pixels,Math.round(delta*pixels/display)));
    url.searchParams.set('panX',String(bounded(x-event.clientX,box.width,bounds.width)));
    url.searchParams.set('panY',String(bounded(y-event.clientY,box.height,bounds.height)));
    navigate(url.href,true);
  });
  document.addEventListener('pointercancel',()=>{drag=null;});
  document.addEventListener('keydown',event=>{if(event.key==='Escape') drag=null;});
  window.addEventListener('popstate',()=>navigate(location.href,false));
})();
(() => {
  // FORMS-UX-1: the generic record form. Everything here is an enhancement of a
  // form that already posts without script: the server renders the fields, the
  // refusal and the buttons; this adds own-worded messages, focus, "Saving…",
  // Ctrl/Cmd+Enter and the unsaved-changes prompt.
  const form = document.getElementById('surface-record-form');
  const draft = document.querySelector('form[data-document-editor]');
  if (!form && !draft) return;
  const save = document.querySelector('[data-record-form-save]');
  const status = document.querySelector('[data-form-status]');
  let dirty = false;
  let submitting = false;
  let scheduled = false;
  const labelOf = (field) => (field.querySelector('label > span')?.firstChild?.textContent ?? 'this field').trim();
  const controlOf = (field) => field.querySelector('input:not([type="hidden"]), select, textarea');
  const summaryOf = () => {
    let summary = document.querySelector('[data-form-error-summary]');
    if (summary) return summary;
    summary = document.createElement('div');
    summary.className = 'error-summary';
    summary.tabIndex = -1;
    summary.setAttribute('role', 'group');
    summary.setAttribute('aria-labelledby', 'form-error-summary-title');
    summary.setAttribute('data-form-error-summary', '');
    // A paragraph with the heading role: the seam scan keeps real heading
    // elements to the registry, and the server's own summary uses one.
    const heading = document.createElement('p');
    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', '2');
    heading.id = 'form-error-summary-title';
    heading.textContent = 'There is a problem';
    summary.append(heading, document.createElement('ul'));
    form.closest('section')?.prepend(summary);
    return summary;
  };
  const clearProblem = (field, control = controlOf(field)) => {
    field.querySelector('[data-field-error][data-client-error]')?.remove();
    document.querySelector('[data-form-error-summary] a[href="#' + field.id + '"]')?.closest('li')?.remove();
    if (control && field.hasAttribute('data-client-invalid')) {
      control.removeAttribute('aria-invalid');
      const tokens = (control.getAttribute('aria-describedby') ?? '').split(' ').filter((token) => token && token !== field.id + '-error');
      if (tokens.length) control.setAttribute('aria-describedby', tokens.join(' ')); else control.removeAttribute('aria-describedby');
    }
    field.removeAttribute('data-client-invalid');
    const summary = document.querySelector('[data-form-error-summary]');
    if (summary && !summary.querySelector('li')) summary.remove();
  };
  const report = (draftControls) => {
    scheduled = false;
    const bad = draftControls ?? [...form.querySelectorAll('.form-field')].map(controlOf).filter((control) => control?.matches(':invalid'));
    if (!bad.length) return;
    const summary = draftControls ? null : summaryOf();
    const list = summary?.querySelector('ul');
    for (const control of bad) {
      const field = control.closest(draftControls ? '[data-box-asks]' : '.form-field');
      const label = labelOf(field);
      const message = control.validity.customError ? control.validationMessage : control.validity.valueMissing ? 'Enter a value for ' + label + '.' : 'Check ' + label + '. ' + control.validationMessage;
      field.querySelector('[data-field-error]')?.remove();
      document.querySelector('[data-form-error-summary] a[href="#' + field.id + '"]')?.closest('li')?.remove();
      const error = document.createElement('p');
      error.className = 'field-error';
      error.id = field.id + '-error';
      error.setAttribute('data-field-error', '');
      error.setAttribute('data-client-error', '');
      const hidden = document.createElement('span');
      hidden.className = 'sr-only';
      hidden.textContent = 'Error: ';
      error.append(hidden, message);
      if (draftControls) control.after(error);
      else field.querySelector('label').after(error);
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', [error.id, ...(control.getAttribute('aria-describedby') ?? '').split(' ')].filter((token, index, all) => token && all.indexOf(token) === index).join(' '));
      field.setAttribute('data-client-invalid', '');
      if (!list) continue;
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = '#' + field.id;
      link.textContent = message;
      item.append(link);
      list.append(item);
    }
    (summary ?? bad[0]).focus();
  };
  // A different answer can change an earlier refusal or remove its box.
  document.addEventListener('box-refusal-changed', (event) => {
    const control = event.target;
    const field = control.closest('[data-client-invalid]');
    if (!field) return;
    if (control.validity.valid) return clearProblem(field, control);
    const error = field.querySelector('[data-client-error]');
    if (error) error.lastChild.textContent = control.validationMessage;
    const link = document.querySelector('[data-form-error-summary] a[href="#' + field.id + '"]');
    if (link) link.textContent = control.validationMessage;
  });
  // A draft also submits to add a line or choose a reference. Check the
  // conditional requirements on actual saves, including lines outside the form.
  draft?.addEventListener('submit', (event) => {
    const button = event.submitter;
    if (event.defaultPrevented || button?.name !== 'draftAction' || !/^(?:extra:)?save(?:Then)?$/.test(button.value)) return;
    const bad = [...draft.elements].filter((control) =>
      control.willValidate && control.validity.customError && control.closest('[data-box-asks]') && !control.closest('[inert]'));
    if (!bad.length) return;
    event.preventDefault();
    report(bad);
  });
  if (!form) return;
  // The browser still validates; only its pop-up is replaced by the page's own
  // words. The server stays the authority on every value.
  form.addEventListener('invalid', (event) => {
    event.preventDefault();
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(report);
  }, true);
  const unsaved = document.querySelector('[data-form-unsaved]');
  const markDirty = () => {
    dirty = true;
    if (unsaved) unsaved.hidden = false;
  };
  const edited = (event) => {
    markDirty();
    const field = event.target instanceof Element ? event.target.closest('.form-field[data-client-invalid]') : null;
    if (field && controlOf(field)?.checkValidity()) clearProblem(field);
  };
  form.addEventListener('input', edited);
  form.addEventListener('change', edited);
  document.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest('[data-form-error-summary] a[href^="#"]') : null;
    const field = link ? document.getElementById(link.getAttribute('href').slice(1)) : null;
    if (!field) return;
    event.preventDefault();
    field.scrollIntoView({ block: 'center' });
    controlOf(field)?.focus();
  });
  const summary = document.querySelector('[data-form-error-summary]');
  if (summary) {
    // A refused save came back with the user's values: they are unsaved still.
    // The summary is focused below the sticky header (scroll-padding-top).
    markDirty();
    summary.focus();
  } else if (!form.querySelector('input[name="expectedRevision"]')) {
    // A new record starts at its first field (owner addendum item 4).
    const first = form.querySelector('.form-field input:not([type="hidden"]):not([disabled]), .form-field select:not([disabled]), .form-field textarea:not([disabled])');
    if (first instanceof HTMLElement) first.focus({ preventScroll: true });
  }
  window.addEventListener('beforeunload', (event) => {
    if (!dirty || submitting) return;
    event.preventDefault();
    event.returnValue = '';
  });
  form.addEventListener('submit', (event) => {
    if (submitting) {
      event.preventDefault();
      return;
    }
    submitting = true;
    if (status) status.textContent = 'Saving…';
    if (save) {
      save.disabled = true;
      save.textContent = 'Saving…';
    }
  });
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    submitting = false;
    if (status) status.textContent = '';
    if (save) {
      save.disabled = false;
      save.textContent = 'Save';
    }
  });
  const submitNow = () => {
    if (typeof form.requestSubmit === 'function') form.requestSubmit(save ?? undefined);
    else form.submit();
  };
  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || submitting) return;
    event.preventDefault();
    submitNow();
  });
  // Ctrl/Cmd+S saves from anywhere on the page, instead of the browser's own
  // "save page"; Escape is Cancel, and asks first when an edit is unsaved.
  const cancel = document.querySelector('[data-form-cancel]');
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || submitting) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
      event.preventDefault();
      submitNow();
      return;
    }
    if (event.key !== 'Escape' || !cancel) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('dialog, details[open], [data-reference-control], [role="listbox"], [role="combobox"], [aria-expanded="true"], select') || document.querySelector('dialog[open]')) return;
    if (dirty && !window.confirm('Discard your unsaved changes?')) return;
    event.preventDefault();
    submitting = true;
    location.assign(cancel.href);
  });
})();
(() => {
  // FORMS-UX-1 round 2: the generic page header (form and record page). The
  // stylesheet already makes it stick; this condenses it to one line once its
  // full height has scrolled away. A sentinel at the foot of the header row
  // is watched (IntersectionObserver) and the row keeps its full height, so
  // nothing below moves when the band shrinks.
  const header = document.querySelector('[data-page-header]');
  const grid = header?.closest('.surface-grid');
  if (!header || !grid) return;
  const root = document.documentElement;
  const topbar = document.querySelector('.topbar');
  const measure = () => {
    root.removeAttribute('data-page-header-condensed');
    root.style.removeProperty('--page-header-row');
    const stuck = topbar && getComputedStyle(topbar).position === 'sticky' ? topbar.getBoundingClientRect().height : 0;
    root.style.setProperty('--page-header-top', stuck + 'px');
    // The row holds the taller of the header and the actions beside it.
    const box = header.getBoundingClientRect();
    const bar = grid.querySelector(':scope > .command-bar-slot > .command-bar')?.getBoundingClientRect();
    const height = bar && Math.abs(bar.top - box.top) < 2 ? Math.max(box.height, bar.height) : box.height;
    root.style.setProperty('--page-header-row', height + 'px');
    return stuck;
  };
  let top = measure();
  const sentinel = document.createElement('div');
  sentinel.setAttribute('data-page-header-sentinel', '');
  sentinel.setAttribute('aria-hidden', 'true');
  grid.append(sentinel);
  const condense = (on) => {
    if (on === root.hasAttribute('data-page-header-condensed')) return;
    if (on) {
      root.setAttribute('data-page-header-condensed', '');
      root.style.setProperty('--page-header-condensed-h', header.getBoundingClientRect().height + 'px');
    } else root.removeAttribute('data-page-header-condensed');
  };
  let observer = null;
  const observe = () => {
    observer?.disconnect();
    if (typeof IntersectionObserver !== 'function') return;
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) condense(!entry.isIntersecting && entry.boundingClientRect.top < top + 1);
    }, { rootMargin: '-' + top + 'px 0px 0px 0px' });
    observer.observe(sentinel);
  };
  observe();
  let resizing = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(() => {
      top = measure();
      observe();
    });
  });
  // The section list follows the reader: the section in view is marked, and
  // the phone's "Jump to section" menu (script-only, so it starts hidden)
  // moves to the chosen section.
  const links = [...header.querySelectorAll('[data-form-sections] a[href^="#"]')];
  const jump = header.querySelector('[data-form-section-jump]');
  if (jump) {
    jump.closest('label').hidden = false;
    jump.addEventListener('change', () => {
      const section = document.getElementById(jump.value);
      section?.scrollIntoView({ block: 'start' });
      section?.querySelector('input:not([type="hidden"]), select, textarea')?.focus({ preventScroll: true });
    });
  }
  if (links.length && typeof IntersectionObserver === 'function') {
    const sections = links.map((link) => document.getElementById(link.getAttribute('href').slice(1))).filter(Boolean);
    const visible = new Set();
    const mark = () => {
      const current = sections.find((section) => visible.has(section)) ?? null;
      for (const link of links) {
        if (current && link.getAttribute('href') === '#' + current.id) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
      if (current && jump) jump.value = current.id;
    };
    const watch = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target); else visible.delete(entry.target);
      }
      mark();
    }, { rootMargin: '-35% 0px -55% 0px' });
    for (const section of sections) watch.observe(section);
  }
  // After a save the record page says so in its polite status line; focus
  // lands on the record's heading so the reader starts from the record.
  if (header.getAttribute('data-page-header') === 'record' && document.querySelector('.operation-feedback[data-operation-intent]')) {
    document.getElementById('page-title')?.focus({ preventScroll: true });
  }
})();
(() => {
  // FILL-FROM-FILE-2: read files into this UNSAVED form. Nothing here submits;
  // the person checks the marked fields and saves.
  // A refused save draws the form again with its values: the marks sent with
  // it are put back, so a guessed value never looks typed. They wait in this
  // tab only until the next page has read them.
  const KEPT = 'northstar-fill-marks';
  let kept = null;
  try {
    kept = JSON.parse(sessionStorage.getItem(KEPT) || 'null');
    sessionStorage.removeItem(KEPT);
  } catch { kept = null; }
  // CARD-1: the file a form was filled from goes on the record once that is
  // saved, through the record's own door for files, so that nobody takes the
  // photo twice. Until then it waits in this browser alone, for this person,
  // until it is saved or they sign out; one older than half an hour is thrown away
  // by the next page that opens. The server keeps nothing for an unsaved form.
  const SAVED = 'northstar-fill-saved';
  const who = document.querySelector('nav[data-principal]')?.getAttribute('data-principal') || '';
  const waiting = async (mode, work) => {
    const db = await new Promise((resolve, reject) => {
      const asked = window.indexedDB.open('northstar-fill-files', 1);
      asked.onupgradeneeded = () => asked.result.createObjectStore('files', { keyPath: 'recordId' });
      asked.onsuccess = () => resolve(asked.result);
      asked.onerror = () => reject(asked.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const step = db.transaction('files', mode);
        const asked = work(step.objectStore('files'));
        step.oncomplete = () => resolve(asked.result);
        step.onabort = () => reject(step.error);
      });
    } finally { db.close(); }
  };
  const forget = (recordId) => waiting('readwrite', (store) => store.delete(recordId)).catch(() => {});
  // On a shared phone: whoever signs out leaves no file behind. The way out
  // waits for that a second at most, and never fails on it.
  document.addEventListener('submit', (event) => {
    const out = event.target;
    if (!window.indexedDB || out.getAttribute('action') !== '/auth/signout' || out.dataset.emptied) return;
    event.preventDefault();
    const by = event.submitter;
    void Promise.race([waiting('readwrite', (store) => store.clear()).catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1000))]).then(() => {
      try { sessionStorage.removeItem(SAVED); } catch { /* Nothing was kept. */ }
      out.dataset.emptied = 'true';
      out.requestSubmit(by);
    });
  });
  const FORM_REFUSED = '[data-form-error-summary], [data-form-validation-refusal], [data-move-refusal]';
  // The record that was sent last. A refused save may draw its form again as
  // another record: what waits goes along, and nothing was saved.
  let sent = null;
  try {
    sent = sessionStorage.getItem(SAVED);
    if (document.querySelector(FORM_REFUSED)) sessionStorage.removeItem(SAVED);
  } catch { sent = null; }
  const putOnRecord = async () => {
    const saved = sent;
    const all = await waiting('readonly', (store) => store.getAll());
    for (const one of all) if (one.who !== who || Date.now() - one.at > 1800000) await forget(one.recordId);
    const one = all.find(({ recordId, who: whose, at }) => recordId === saved && whose === who && Date.now() - at <= 1800000);
    const recordOf = (address) => new URL(address, window.location.origin).searchParams.get('record');
    const panel = Array.from(document.querySelectorAll('[data-documents]')).find((each) => recordOf(each.dataset.documents) === saved);
    // The page of the record, or its form drawn again after the save.
    const form = document.querySelector('.operation-feedback[data-operation-intent]') && Array.from(document.querySelectorAll('[data-form-fill]')).find((each) => each.dataset.fillRecord === saved);
    if (!one || document.querySelector(FORM_REFUSED) || !(panel || form)) return;
    const door = panel ? panel.querySelector('[data-document-upload]') && panel.dataset.documents : form.dataset.fillFiles;
    const line = document.createElement('p');
    line.className = 'form-fill__status';
    line.dataset.fillKept = '';
    line.setAttribute('role', 'status');
    (document.querySelector('.operation-feedback') || document.getElementById('page-title') || document.querySelector('main')?.firstElementChild)?.after(line);
    const names = (files) => files.map(({ file }) => '“' + file.name + '”').join(', ');
    const over = async () => {
      try { sessionStorage.removeItem(SAVED); } catch { /* It is forgotten below. */ }
      await forget(saved);
    };
    if (!door) {
      line.textContent = 'The record is saved. ' + names(one.files) + ' is not on it: no files can be added to it here.';
      await over();
      return;
    }
    const put = async () => {
      line.textContent = 'Adding ' + names(one.files) + ' to this record…';
      const left = [];
      let why = '';
      for (const each of one.files) {
        const url = new URL(door, window.location.origin);
        url.searchParams.set('mode', 'upload');
        // The same key again adds nothing twice.
        url.searchParams.set('retryKey', each.retryKey);
        url.searchParams.set('fileName', each.file.name);
        try {
          const csrf = document.querySelector('meta[name=erp-csrf]')?.content;
          const response = await fetch(url, { method: 'POST', headers: csrf ? { 'x-erp-csrf': csrf } : {}, body: each.file });
          if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'The server did not take it.');
        } catch (error) { left.push(each); why = error instanceof Error ? error.message : ''; }
      }
      document.dispatchEvent(new Event('files-turned'));
      const there = one.files.filter((each) => !left.includes(each));
      line.textContent = there.length ? names(there) + (there.length === 1 ? ' is' : ' are') + ' on this record.' : '';
      if (!left.length) { await over(); return; }
      one.files = left;
      line.append((there.length ? ' ' : '') + 'The record is saved, but ' + names(left) + (left.length === 1 ? ' is' : ' are') + ' not on it. ' + why + ' ');
      const again = document.querySelector('template[data-fill-again-template]')?.content.firstElementChild.cloneNode(true);
      if (!again) { line.append('Add it under Files.'); return; }
      if (!left.every(({ file }) => file.type.startsWith('image/'))) again.textContent = 'Add the file';
      again.addEventListener('click', () => { void put(); });
      line.append(again);
    };
    await put();
  };
  const enhance = () => { for (const block of document.querySelectorAll('[data-form-fill][hidden]')) {
    const pick = block.querySelector('[data-fill-pick]');
    const input = block.querySelector('[data-fill-input]');
    const status = block.querySelector('[data-fill-status]');
    const undo = block.querySelector('[data-fill-undo]');
    const markTemplate = block.querySelector('template[data-fill-mark-template]');
    // A Task's button stands above its form, in the same dialog.
    const form = block.closest('form') || block.closest('dialog')?.querySelector('form.composition-inputs');
    if (!form) continue;
    const prefix = block.closest('form') ? 'value:' : '';
    const key = ['Surface', 'Operation', 'Mode', 'Record', 'Action'].map((name) => block.dataset['fill' + name]).join('|');
    block.hidden = false;
    const photo = block.querySelector('[data-fill-photo]');
    const camera = block.querySelector('[data-fill-camera]');
    photo.hidden = !('capture' in camera) || !window.matchMedia('(pointer: coarse)').matches;
    // A task has no record of its own to put a file on.
    const recordId = prefix && (block.dataset.fillRecord || form.elements.namedItem('recordId')?.value);
    let held = [];
    if (recordId && window.indexedDB) void (async () => {
      const before = sent && sent !== recordId && document.querySelector(FORM_REFUSED) ? sent : null;
      const one = await waiting('readonly', (store) => store.get(before || recordId));
      if (one?.who !== who) return;
      held = one.files.concat(held);
      if (!before) return;
      await waiting('readwrite', (store) => store.put({ ...one, recordId, files: held }));
      await forget(before);
    })().catch(() => {});
    const control = (id) => Array.from(form.elements).find((element) => element.name === prefix + id && element.type !== 'hidden');
    const say = (text) => { status.textContent = text; };
    // What the file put in, with the value each field had before.
    const ours = new Map();
    const items = new Map();
    let busy = false;
    const valueOf = (element) => element.type === 'checkbox' ? (element.checked ? 'true' : '') : element.value;
    const setValue = (element, value) => {
      const had = valueOf(element);
      if (element.type === 'checkbox') element.checked = value === 'true';
      else element.value = value;
      // A control that cannot hold the value (a missing choice) keeps its own.
      if (element.type !== 'checkbox' && element.value !== value) { element.value = had; return false; }
      // A Task's shown review follows its values, as it follows typing.
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    };
    const wrapOf = (element) => element.closest('.form-field') || element.parentElement;
    const clearMark = (element) => {
      const wrap = wrapOf(element);
      delete wrap.dataset.filled;
      wrap.querySelector('[data-fill-mark]')?.remove();
      wrap.querySelector('[data-fill-source]')?.remove();
    };
    form.addEventListener('input', (event) => {
      if (ours.delete(event.target)) clearMark(event.target);
    });
    const mark = (item, taken, redrawn) => {
      const element = control(item.fieldId);
      if (!element || element.disabled || element.readOnly) return 'none';
      const from = item.source;
      const where = from.fileName + (from.page ? ', page ' + from.page : '') + (from.cell ? ', sheet ' + from.sheet + ', cell ' + from.cell : '');
      const words = '“' + item.snippet + '” — ' + where;
      const readings = item.readings || [];
      const notes = item.notes || [];
      const doubts = [readings.join(' or '), ...notes].filter(Boolean).join('; ');
      const advice = (notes.length ? '. ' + notes.join('; ') : '') + (item.check === 'percent' ? '. The file shows a percentage; it was filled as a fraction.'
        : readings.length ? '. This can be read as ' + readings.join(' or ') + '. Compare it with the file.'
        : item.check === 'cell' ? '. Compare it with the file.'
        : item.check ? '. Read by the assistant: compare it with the file.' : '');
      // A long list of choices is typed in words, not as the option's id.
      const value = element.list ? item.shown : item.value;
      const free = taken || redrawn || ours.has(element) || valueOf(element) === '';
      const same = valueOf(element) === value;
      if (redrawn) {
        // The server drew the value again, perhaps in its own spelling.
        if (element.type !== 'checkbox' && valueOf(element) === '') return 'none';
        ours.set(element, redrawn.had);
      } else if (free && !same) {
        const had = ours.has(element) ? ours.get(element) : valueOf(element);
        if (!setValue(element, value)) return 'none';
        ours.set(element, had);
      }
      if (same && !ours.has(element)) return 'same';
      if (free) items.set(element, item);
      clearMark(element);
      const wrap = wrapOf(element);
      const [button, source] = Array.from(markTemplate.content.cloneNode(true).children);
      source.textContent = words + advice;
      button.title = words;
      wrap.append(button, source);
      const details = wrap.closest('details');
      if (details) details.open = true;
      if (!free) {
        // The person's own value stays; the file's is offered beside it.
        button.textContent = 'File says: ' + item.shown + (item.check ? ' (check this' + (doubts ? ': ' + doubts : '') + ')' : '');
        button.addEventListener('click', () => { mark(item, true); undo.hidden = false; });
        return 'offered';
      }
      wrap.dataset.filled = item.check ? 'check' : 'sure';
      button.textContent = item.check ? 'Check this' + (doubts ? ': ' + doubts : '') : 'From file';
      button.setAttribute('aria-expanded', 'false');
      button.addEventListener('click', () => { source.hidden = !source.hidden; button.setAttribute('aria-expanded', String(!source.hidden)); });
      return 'filled';
    };
    const shrink = (file) => smallerPhoto(file, 4000000, true);
    const encode = (file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('The file could not be read. Try again.'));
      reader.onload = () => resolve({ name: file.name, type: file.type, data: String(reader.result).split(',')[1] || '' });
      reader.readAsDataURL(file);
    });
    const names = (list) => list.map((entry) => entry.label).join(', ');
    const hereButton = block.querySelector('[data-fill-here]');
    const hereList = block.querySelector('[data-fill-here-list]');
    const claimOf = (what) => new URLSearchParams({
      formFill: what, surface: block.dataset.fillSurface, operation: block.dataset.fillOperation,
      mode: block.dataset.fillMode, draft: block.dataset.fillMode === 'document' ? block.dataset.fillOperation : '', record: block.dataset.fillRecord, action: block.dataset.fillAction, page: window.location.search,
    });
    const post = (what, body) => {
      const csrf = document.querySelector('meta[name=erp-csrf]')?.content;
      return fetch('/?' + claimOf(what), { method: 'POST', credentials: 'same-origin', redirect: 'error', headers: { ...(csrf ? { 'x-erp-csrf': csrf } : {}), 'content-type': 'application/json' }, body });
    };
    // Files that came by email and this person may read: each is named with who
    // it says it is from, as text.
    hereButton?.addEventListener('click', async () => {
      if (busy) return;
      say('Looking for files of emails…');
      const response = await post('here', '{}').catch(() => null);
      const found = response?.ok ? (await response.json().catch(() => ({}))).files || [] : [];
      hereList.replaceChildren(new Option('Choose a file', ''), ...found.map(({ ref, label }) => new Option(label, ref)));
      hereList.hidden = !found.length;
      say(found.length ? 'Choose the file. Nothing is saved until you save it yourself.' : 'There is no file of an email of the last 30 days that you may read.');
      if (found.length) hereList.focus();
    });
    hereList?.addEventListener('change', () => { const ref = hereList.value; hereList.value = ''; if (ref) void run([{ here: ref }]); });
    const reading = (on) => { busy = on; pick.disabled = on; photo.disabled = on; };
    const run = async (list) => {
      const files = Array.from(list);
      if (busy || !files.length) return;
      reading(true);
      say('Checking and reading ' + files.length + (files.length === 1 ? ' file…' : ' files…'));
      try {
        // A file of an email is named, and stays where it is.
        const ready = await Promise.all(files.map((file) => file.here ? file : shrink(file)));
        const body = JSON.stringify({ files: await Promise.all(ready.map((file) => file.here ? file : encode(file))) });
        const response = await post('read', body);
        const answer = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(answer.message || 'The file could not be read. Try again.');
        // BILL-IN-1: a form with lines keeps the paper at the server; an ordinary
        // press, with all that was typed, takes it in.
        if (answer.laid) { say('Read. It is being filled in…'); form.requestSubmit(form.querySelector('[data-fill-take]')); return; }
        let keeps = false;
        const papers = ready.filter(({ type }) => ['application/pdf', 'image/jpeg', 'image/png'].includes(type));
        if (recordId && papers.length) {
          held = held.concat(papers.map((file) => ({ file, retryKey: window.crypto.randomUUID() })));
          keeps = await waiting('readwrite', (store) => store.put({ recordId, who, at: Date.now(), files: held })).then(() => true, () => false);
        }
        const results = answer.fields.map((item) => mark(item));
        const unusable = answer.unsure.filter((entry) => entry.reason === 'notAccepted').concat(answer.fields.filter((item, index) => results[index] === 'none'));
        const unsure = answer.unsure.filter((entry) => entry.reason !== 'notAccepted');
        const filled = results.filter((result) => result === 'filled').length;
        const offered = results.filter((result) => result === 'offered').length;
        say([
          filled ? 'Filled ' + filled + (filled === 1 ? ' field' : ' fields') + ' for you to check.' : 'No field was filled.',
          offered ? offered + ' already had a value; yours was kept.' : '',
          unsure.length ? 'Not sure, not filled: ' + names(unsure) + '.' : '',
          unusable.length ? 'In the file, but the field cannot take it as written: ' + names(unusable) + '.' : '',
          answer.unread.length ? 'Not found in the file: ' + names(answer.unread) + '.' : '',
          ...answer.notices,
          'Nothing is saved until you save it yourself.',
          keeps ? 'The file is put on the record then.' : '',
        ].filter(Boolean).join(' '));
        undo.hidden = ours.size === 0 && !keeps;
      } catch (error) {
        say(error instanceof Error ? error.message : 'The file could not be read. Try again.');
      } finally {
        reading(false);
      }
    };
    pick.addEventListener('click', () => input.click());
    photo.addEventListener('click', () => camera.click());
    for (const from of [input, camera]) from.addEventListener('change', () => { const list = Array.from(from.files); from.value = ''; void run(list); });
    undo.addEventListener('click', () => {
      for (const [element, had] of Array.from(ours)) { setValue(element, had); clearMark(element); }
      ours.clear();
      for (const element of form.querySelectorAll('[data-fill-mark], [data-fill-source]')) element.remove();
      undo.hidden = true;
      held = [];
      if (recordId) void forget(recordId);
      say('Fill undone. Nothing was saved.');
    });
    form.addEventListener('submit', () => {
      kept = ours.size ? { key, marks: Array.from(ours, ([element, had]) => ({ item: items.get(element), had })) } : null;
      try {
        if (kept) sessionStorage.setItem(KEPT, JSON.stringify(kept));
        else sessionStorage.removeItem(KEPT);
        if (held.length) { sent = recordId; sessionStorage.setItem(SAVED, recordId); }
      } catch { /* The marks still hold for a form redrawn on this page. */ }
    });
    // An edit that was SAVED draws the same form again: its values are the
    // record's now. Only a page that says no to the save gives marks back.
    const refused = !prefix || document.querySelector(FORM_REFUSED);
    if (kept && kept.key === key && refused) {
      for (const { item, had } of kept.marks) mark(item, false, { had });
      if (ours.size) {
        undo.hidden = false;
        say('Not saved yet. The marked fields came from your file; check them.');
      }
    }
    block.addEventListener('dragover', (event) => { event.preventDefault(); block.dataset.dragging = ''; });
    block.addEventListener('dragleave', () => { delete block.dataset.dragging; });
    block.addEventListener('drop', (event) => {
      event.preventDefault();
      delete block.dataset.dragging;
      if (event.dataTransfer) void run(event.dataTransfer.files);
    });
  } };
  enhance();
  if (window.indexedDB) void putOnRecord().catch(() => {});
  document.addEventListener('northstar-form-ready', () => {
    try { sessionStorage.removeItem(KEPT); } catch { /* Nothing was kept. */ }
    if (document.querySelector('[data-task-result]')) kept = null;
    enhance();
  });
})();
(() => {
  // SCREENS-UPGRADE-1 (ADR-0036 behaviour 8): dragging a Board card. The card
  // stays where it is; a label follows the pointer and the stages the server
  // offered are lit. A drop posts the card's own Move form with that stage, so
  // the server reviews it. Touch, keyboard and no script use the same form.
  let drag = null;
  // The release that ends a drag is not a press on what it is over.
  const noPress = () => {
    const swallow = (click) => { click.preventDefault(); click.stopPropagation(); };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
  };
  const stageAt = (x, y) => document.elementFromPoint(x, y)?.closest('[data-board-stage]') ?? null;
  const stages = () => document.querySelectorAll('[data-board-stage]');
  const end = () => {
    if (!drag) return;
    drag.label?.remove();
    delete drag.card.dataset.dragging;
    for (const stage of stages()) { delete stage.dataset.dropOffered; delete stage.dataset.dropOver; }
    drag = null;
  };
  const start = () => {
    drag.card.dataset.dragging = '';
    for (const stage of stages()) if (drag.targets.includes(stage.dataset.boardStage)) stage.dataset.dropOffered = '';
    const label = document.createElement('div');
    label.className = 'drag-label';
    label.setAttribute('aria-hidden', 'true');
    label.textContent = drag.card.dataset.boardTitle;
    document.body.append(label);
    drag.label = label;
  };
  document.addEventListener('pointerdown', (event) => {
    const card = event.target.closest?.('[data-board-card]');
    if (!card || event.button !== 0 || !event.isPrimary || event.pointerType === 'touch' || event.target.closest('button, input, select')) return;
    drag = { card, id: event.pointerId, x: event.clientX, y: event.clientY, targets: JSON.parse(card.dataset.boardTargets), label: null };
  });
  document.addEventListener('dragstart', (event) => { if (event.target.closest?.('[data-board-card]')) event.preventDefault(); });
  document.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.label) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
      start();
    }
    event.preventDefault();
    drag.label.style.transform = 'translate(' + (event.clientX + 12) + 'px,' + (event.clientY + 12) + 'px)';
    const over = stageAt(event.clientX, event.clientY);
    for (const stage of stages()) if (stage === over && 'dropOffered' in stage.dataset) stage.dataset.dropOver = ''; else delete stage.dataset.dropOver;
  });
  document.addEventListener('pointerup', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const { card, targets, label } = drag;
    const stage = label ? stageAt(event.clientX, event.clientY)?.dataset.boardStage : null;
    end();
    if (!label) return;
    noPress();
    const form = card.querySelector('form');
    if (!stage || !targets.includes(stage) || !form) return;
    form.elements.targetState.value = stage;
    form.requestSubmit();
  });
  document.addEventListener('pointercancel', end);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !drag) return;
    // The button is still down: its release is not a press either.
    if (drag.label) window.addEventListener('pointerup', noPress, { capture: true, once: true });
    end();
  });
  window.addEventListener('blur', end);
  window.addEventListener('pageshow', () => { for (const input of document.querySelectorAll('[data-board-card] [name=targetState]')) input.value = ''; });
})();
(() => {
  // SCREENS-UPGRADE-1 (ADR-0036 behaviour 8): a timeline's bars. The lines join
  // bars the server said wait for each other. A drag shows where the bar would
  // go and opens the record's own Edit form there: the server works the dates
  // out from what is stored, and the person saves. "Change dates" is the same
  // way without a pointer.
  const NS = 'http://www.w3.org/2000/svg';
  const shape = (name, attributes) => {
    const made = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
    return made;
  };
  const join = (chart) => {
    const layer = chart.querySelector('[data-gantt-links]');
    if (!layer) return;
    layer.replaceChildren();
    const box = layer.getBoundingClientRect();
    if (!box.width) return;
    const bars = new Map();
    for (const item of chart.querySelectorAll('[data-gantt-id]')) bars.set(item.dataset.ganttId, item);
    for (const item of bars.values()) {
      const from = bars.get(item.dataset.ganttAfter)?.querySelector('.gantt-bar .gantt-fill')?.getBoundingClientRect();
      const to = item.querySelector('.gantt-bar .gantt-fill')?.getBoundingClientRect();
      if (!from?.width || !to?.width) continue;
      const early = 'ganttEarly' in item.dataset ? ' gantt-early' : '';
      const x1 = from.right - box.left, y1 = from.top + from.height / 2 - box.top;
      const x2 = to.left - box.left, y2 = to.top + to.height / 2 - box.top;
      const down = y2 > y1 ? 1 : -1;
      const line = x2 - x1 > 20
        ? 'M' + x1 + ' ' + y1 + 'H' + (x1 + 10) + 'V' + y2 + 'H' + (x2 - 6)
        : 'M' + x1 + ' ' + y1 + 'h8V' + (y2 - down * 17) + 'H' + (x2 - 14) + 'V' + y2 + 'H' + (x2 - 6);
      layer.append(shape('path', { class: early.trim(), d: line }), shape('path', { class: 'gantt-head' + early, d: 'M' + x2 + ' ' + y2 + 'l-7 -4v8z' }));
    }
  };
  // The release that ends a drag is not a press on what it is over.
  const noPress = () => {
    const swallow = (click) => { click.preventDefault(); click.stopPropagation(); };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
  };
  const charts = document.querySelectorAll('[data-gantt]');
  if (!charts.length) return;
  const watch = new ResizeObserver((seen) => { for (const { target } of seen) join(target); });
  for (const chart of charts) watch.observe(chart);
  let drag = null;
  const end = () => {
    drag?.shadow?.remove();
    drag?.label?.remove();
    if (drag) delete drag.chart.dataset.dragging;
    drag = null;
  };
  document.addEventListener('pointerdown', (event) => {
    const bar = event.target.closest?.('.gantt-bar');
    const item = bar?.closest('[data-gantt-move]');
    if (!item || event.button !== 0 || !event.isPrimary || event.pointerType === 'touch') return;
    const chart = item.closest('[data-gantt]'), track = bar.closest('.gantt-track');
    drag = { item, chart, track, bar, id: event.pointerId, x: event.clientX, by: 0,
      edge: event.target.dataset.edge ?? 'both', length: Number(item.dataset.ganttLength),
      day: track.getBoundingClientRect().width / Number(chart.dataset.gantt), shadow: null, label: null };
  });
  document.addEventListener('dragstart', (event) => { if (event.target.closest?.('[data-gantt-move]')) event.preventDefault(); });
  document.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.shadow) {
      if (Math.abs(event.clientX - drag.x) < 6) return;
      drag.chart.dataset.dragging = '';
      drag.shadow = shape('rect', { class: 'gantt-ghost', y: '1', height: '26', rx: '5' });
      drag.track.append(drag.shadow);
      drag.label = document.createElement('div');
      drag.label.className = 'drag-label';
      drag.label.setAttribute('aria-hidden', 'true');
      document.body.append(drag.label);
    }
    event.preventDefault();
    const { edge, length, day } = drag;
    let by = Math.max(-366, Math.min(366, Math.round((event.clientX - drag.x) / day)));
    if (edge === 'start') by = Math.min(by, length - 1);
    if (edge === 'end') by = Math.max(by, 1 - length);
    drag.by = by;
    const box = drag.track.getBoundingClientRect(), own = drag.bar.querySelector('.gantt-fill').getBoundingClientRect();
    const left = own.left - box.left + (edge === 'end' ? 0 : by * day);
    const width = own.width + (edge === 'end' ? by * day : edge === 'start' ? -by * day : 0);
    drag.shadow.setAttribute('x', left);
    drag.shadow.setAttribute('width', Math.max(4, width));
    const days = Math.abs(by) + (Math.abs(by) === 1 ? ' day ' : ' days ');
    drag.label.textContent = by === 0 ? 'No change' : edge === 'both' ? days + (by > 0 ? 'later' : 'earlier') : (edge === 'start' ? 'Starts ' : 'Finishes ') + days + (by > 0 ? 'later' : 'earlier');
    drag.label.style.transform = 'translate(' + (event.clientX + 12) + 'px,' + (event.clientY + 14) + 'px)';
  });
  document.addEventListener('pointerup', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const { item, by, edge, shadow } = drag;
    end();
    if (!shadow) return;
    noPress();
    if (by) location.assign(item.dataset.ganttMove + '&move=' + edge + '&by=' + by);
  });
  document.addEventListener('pointercancel', end);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !drag) return;
    // The button is still down: its release is not a press either.
    if (drag.label) window.addEventListener('pointerup', noPress, { capture: true, once: true });
    end();
  });
  window.addEventListener('blur', end);
})();
(() => {
  // SCREENS-UPGRADE-1: a list's Display choice (what groups it, which columns
  // show) is its page's address. This browser remembers the last one, per
  // person and list, and opens that list with it when the address names none.
  // A list on a page of the company's own is that page's (own-page-client.ts).
  const display = document.querySelector('details[data-list-display]:not([data-own-page] *)');
  if (!display) return;
  const person = document.querySelector('nav[data-principal]')?.getAttribute('data-principal') || '';
  const key = 'northstar-list:' + person + ':' + display.dataset.listDisplay;
  const here = new URL(location.href);
  const names = ['group', 'column'];
  let kept = null;
  try { kept = localStorage.getItem(key); } catch {}
  if (kept && !names.some((name) => here.searchParams.has(name))) {
    for (const [name, value] of new URLSearchParams(kept)) if (names.includes(name)) here.searchParams.append(name, value);
    location.replace(here.href);
    return;
  }
  const form = display.querySelector('form');
  form.addEventListener('submit', () => {
    const chosen = new URLSearchParams();
    if (form.elements.group?.value) chosen.append('group', form.elements.group.value);
    // Title is a hidden successful control, and explicit all/title-only
    // are both choices. Only Reset removes the saved column choice.
    for (const value of new FormData(form).getAll('column')) chosen.append('column', String(value));
    try { if (chosen.size) localStorage.setItem(key, chosen.toString()); else localStorage.removeItem(key); } catch {}
  });
  display.querySelector('[data-list-display-reset]')?.addEventListener('click', () => { try { localStorage.removeItem(key); } catch {} });
  document.addEventListener('click', (event) => { if (display.open && !display.contains(event.target)) display.open = false; });
  display.addEventListener('keydown', (event) => { if (event.key === 'Escape' && display.open) { display.open = false; display.querySelector('summary').focus(); } });
})();
(() => {
  // BUTTON-ACTS-1: after the person's yes the page asks for the next part by
  // itself, until none is left, a fault stops it or the person leaves.
  const form = document.querySelector('form[data-step-go-on]');
  if (form) setTimeout(() => form.requestSubmit(), 400);
})();` +
  FORM_MUSTS_CLIENT_SCRIPT +
  NEW_BESIDE_CLIENT_SCRIPT +
  SCAN_CLIENT_SCRIPT;

/** SCAN-1: a whole page with a form that has no script yet has the one script,
 * so that a scanner sends no form and presses no yes on it either. A printed
 * paper, or a page that only says something, has nothing to send. */
export const withPageScript = (html: string): string => {
  const end = html.lastIndexOf('</body>');
  return end < 0 ||
    !/<form[\s>]/u.test(html) ||
    html.includes(SCAN_CLIENT_SCRIPT)
    ? html
    : `${html.slice(0, end)}<script>${SURFACE_CLIENT_SCRIPT}</script>${html.slice(end)}`;
};
export const SURFACE_CLIENT_CSP_HASH = `sha256-${createHash('sha256').update(SURFACE_CLIENT_SCRIPT).digest('base64')}`;
