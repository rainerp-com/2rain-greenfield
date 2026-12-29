/**
 * NEW-BESIDE-1: "+ New ..." beside a link, with a script. The small form is a
 * whole page of ours, in a frame over the page that is being filled in. That
 * page is not sent, not left and not drawn again, so nothing typed in it can
 * go. When the frame shows that a record was saved or taken, the box takes it:
 * in the line editor as it takes a scanned one, by the server's own answer; in
 * a list as one more choice, chosen. The script decides nothing else.
 *
 * A part of the one script of a page (`surface-client.ts`).
 */
export const NEW_BESIDE_CLIENT_SCRIPT = String.raw`
(() => {
  if (typeof HTMLDialogElement !== 'function' || !HTMLDialogElement.prototype.showModal) return;
  let open = false;
  const changed = (box) => {
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const say = (after, words) => {
    let told = after.parentElement?.querySelector(':scope > [data-beside-told]');
    if (!told) {
      told = document.createElement('small');
      told.className = 'form-hint';
      told.setAttribute('role', 'status');
      told.setAttribute('data-beside-told', '');
      after.after(told);
    }
    told.textContent = words;
  };
  const TOLD = 'northstar-beside-told';
  try {
    const told = JSON.parse(sessionStorage.getItem(TOLD) || 'null');
    const field = told && window.parent === window && document.getElementById(told.fieldId);
    if (field) say(field, told.words);
    if (window.parent === window) sessionStorage.removeItem(TOLD);
  } catch {}
  /** The box takes the record; what it was called and what is said of it. */
  const take = (button, fieldId, made) => {
    const { record, label } = made.dataset;
    const words = made.querySelector('[data-beside-says]')?.textContent || '';
    if (fieldId) {
      const field = document.getElementById(fieldId);
      if (!field) return;
      if (!record) return say(field, words);
      // Where other boxes move with this one the whole page answers: what is
      // said goes along to it.
      try { sessionStorage.setItem(TOLD, JSON.stringify({ fieldId, words })); } catch {}
      field.dispatchEvent(new CustomEvent('northstar-scan-take', { bubbles: true, detail: { recordId: record, done: () => {
        const now = document.getElementById(fieldId);
        if (now) say(now, words);
        setTimeout(() => sessionStorage.removeItem(TOLD), 3000);
      } } }));
      return;
    }
    const box = button.form?.elements.namedItem(button.dataset.besideFor);
    if (record && box instanceof HTMLSelectElement) {
      // Another box that takes the same can choose it too.
      const takes = box.dataset.takes;
      for (const one of document.querySelectorAll('select'))
        if ((one === box || (takes && one.dataset.takes === takes)) && ![...one.options].some(({ value }) => value === record)) one.add(new Option(label, record));
      box.value = record;
      changed(box);
      box.focus();
    }
    say(button, words);
  };
  const start = (button) => {
    if (open || button.disabled) return;
    const field = button.closest('[data-reference-field]');
    const search = field ? field.querySelector('[data-reference-search]') : button.dataset.besideSearch && button.form?.elements.namedItem(button.dataset.besideSearch);
    // Without that mark the words are private, and stay where they are.
    const typed = button.dataset.besideSearch && search && search.value !== (search.getAttribute('data-selected-label') ?? '') ? search.value.trim().slice(0, 240) : '';
    const name = button.textContent.replace(/^\+\s*/, '');
    const dialog = document.createElement('dialog');
    const frame = document.createElement('iframe');
    dialog.className = 'beside-dialog';
    dialog.setAttribute('aria-label', name);
    frame.title = name;
    frame.src = button.dataset.besideNew + (typed ? '&' + new URLSearchParams({ besideName: typed }) : '');
    // The way out stands outside the frame: whatever the frame shows, or does
    // not, this page is still here.
    const bar = document.createElement('div');
    const told = document.createElement('p');
    const shut = document.createElement('button');
    bar.className = 'beside-dialog__bar';
    told.setAttribute('role', 'status');
    told.setAttribute('data-beside-state', '');
    shut.type = 'button';
    shut.className = 'secondary-action';
    shut.textContent = 'Close';
    shut.setAttribute('data-beside-close', '');
    bar.append(told, shut);
    dialog.append(bar, frame);
    const fieldId = field?.id ?? '';
    const back = () => (field && search?.isConnected ? search : button.isConnected ? button : null)?.focus({ preventScroll: true });
    // Something was typed in the small form; a Save is on its way; somebody
    // wants to leave.
    let typedThere = false;
    let saving = 0;
    let leaving = false;
    let warned = false;
    const MAYBE = 'It may have been saved. Look for it before you add it again.';
    const close = (words) => {
      open = false;
      clearTimeout(saving);
      dialog.close();
      dialog.remove();
      back();
      if (words) say(fieldId ? document.getElementById(fieldId) ?? button : button, words);
    };
    const lost = () => {
      saving = 0;
      frame.hidden = true;
      told.textContent = MAYBE;
      leaving = false;
      shut.focus();
    };
    const leave = () => {
      if (saving) {
        leaving = true;
        told.textContent = 'It is being saved. This closes as soon as there is an answer.';
        return;
      }
      if (frame.hidden) return close(told.textContent === MAYBE ? MAYBE : '');
      if (typedThere && !warned) {
        warned = true;
        told.textContent = 'What you typed here goes when you close this. Close it once more to leave.';
        return;
      }
      close();
    };
    shut.onclick = leave;
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      leave();
    });
    frame.addEventListener('load', () => {
      if (!open) return;
      let page = null;
      try {
        if (frame.contentWindow.location.href === 'about:blank') return;
        page = frame.contentDocument;
      } catch {}
      const sent = saving;
      clearTimeout(saving);
      saving = 0;
      if (!page?.body?.hasAttribute('data-beside')) {
        if (sent) return lost();
        frame.hidden = true;
        told.textContent = 'This could not be opened. What you typed is still here.';
        shut.focus();
        return;
      }
      const made = page.querySelector('[data-beside-made]');
      if (made) {
        close();
        take(button, fieldId, made);
        return;
      }
      // Nothing was saved, and somebody wanted to leave before that was known.
      if (leaving) return close();
      told.textContent = '';
      warned = false;
      typedThere = !!page.querySelector('[data-form-validation-refusal], [data-beside-already], [data-confirmation-step]');
      page.addEventListener('input', () => { typedThere = true; });
      page.addEventListener('submit', (event) => {
        if (event.defaultPrevented || event.target.method !== 'post') return;
        saving = setTimeout(lost, 30000);
      });
      page.addEventListener('click', (event) => {
        if (!event.target.closest?.('[data-beside-cancel]')) return;
        event.preventDefault();
        typedThere = false;
        leave();
      });
      page.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || page.querySelector('dialog[open]')) return;
        leave();
      });
      // As high as what stands in it, also when a refusal adds to that.
      new ResizeObserver(() => { frame.style.height = page.body.scrollHeight + 2 + 'px'; }).observe(page.body);
      if (!page.activeElement || page.activeElement === page.body) frame.contentWindow.focus();
    });
    document.body.append(dialog);
    open = true;
    dialog.showModal();
  };
  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button[data-beside-new]') : null;
    // One in a list of choices is pressed by that list (northstar-beside).
    if (!button || button.getAttribute('role') === 'option') return;
    event.preventDefault();
    start(button);
  });
  document.addEventListener('northstar-beside', (event) => start(event.target));
})();`;
