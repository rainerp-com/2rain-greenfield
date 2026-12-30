import { createHash } from 'node:crypto';

import { WHERE_THE_PERSON_IS } from './live-parts-client.js';

/**
 * CHAT-BLOCK-1: the parts of the place at the side that the server draws: a
 * list of the company, a number, a chart, words, buttons. They are asked for
 * when the place is open, for the company of the page, and again after a talk
 * changed something or the page read itself again. The live parts beside them
 * are never touched. Every answer is server HTML; nothing is pressed here.
 */
export const SIDE_PARTS_SCRIPT = String.raw`(() => {
  const side = document.querySelector('[data-side-place]');
  const slots = [...side.querySelectorAll('[data-side-part]')];
  ${WHERE_THE_PERSON_IS}
  const line = (words) => {
    const one = document.createElement('p');
    one.className = 'live-muted';
    one.setAttribute('role', 'status');
    one.textContent = words;
    return one;
  };
  let generation = 0;
  /** What stands there came from the server at least once. */
  let had = false;
  const read = async () => {
    if (side.hidden) return;
    const mine = ++generation;
    slots.forEach((one) => one.setAttribute('aria-busy', 'true'));
    let fresh = null;
    let status = 0;
    try {
      const response = await fetch(side.dataset.sideAsks + '&at=' + encodeURIComponent(where()), { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'text/html' } });
      status = response.status;
      if (response.ok) fresh = new DOMParser().parseFromString(await response.text(), 'text/html').querySelector('[data-side-parts]');
    } catch { /* Said below. */ }
    if (mine !== generation) return;
    for (const slot of slots) {
      slot.removeAttribute('aria-busy');
      slot.querySelector('[data-side-stale]')?.remove();
      const next = fresh?.querySelector('[data-side-part="' + slot.dataset.sidePart + '"]');
      const at = slot.contains(document.activeElement) ? [...slot.querySelectorAll('a, button')].indexOf(document.activeElement) : -1;
      if (next) {
        slot.hidden = false;
        slot.replaceChildren(...[...next.childNodes].map((one) => document.importNode(one, true)));
        if (at >= 0) slot.querySelectorAll('a, button')[at]?.focus({ preventScroll: true });
      } else if (fresh || [401, 403, 404].includes(status)) {
        // Not this person's to see, here or any more: nothing of it stays.
        slot.replaceChildren();
        slot.hidden = true;
      } else {
        const said = line(had ? 'This could not be read again just now. It shows what was read before.' : 'This could not be read just now.');
        said.setAttribute('data-side-stale', '');
        if (!had) slot.replaceChildren();
        slot.prepend(said);
      }
    }
    if (fresh) had = true;
  };
  for (const told of ['northstar-side-open', 'northstar-changed', 'northstar-parts-changed']) document.addEventListener(told, () => void read());
  void read();
})();`;
export const SIDE_PARTS_CSP_HASH = `sha256-${createHash('sha256').update(SIDE_PARTS_SCRIPT).digest('base64')}`;
