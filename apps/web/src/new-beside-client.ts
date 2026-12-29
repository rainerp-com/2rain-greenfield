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
  /** The box takes the record; what it was called and what is said of it. */
  const take = (button, fieldId, made) => {
    const { record, label } = made.dataset;
    const words = made.querySelector('[data-beside-says]')?.textContent || '';
    if (fieldId) {
      const field = document.getElementById(fieldId);
      if (!field) return;
      if (!record) return say(field, words);
      field.dispatchEvent(new CustomEvent('northstar-scan-take', { bubbles: true, detail: { recordId: record, done: () => {
        const now = document.getElementById(fieldId);
        if (now) say(now, words);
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
    const typed = search && search.value !== (search.getAttribute('data-selected-label') ?? '') ? search.value.trim().slice(0, 240) : '';
    const name = button.textContent.replace(/^\+\s*/, '');
    const dialog = document.createElement('dialog');
    const frame = document.createElement('iframe');
    dialog.className = 'beside-dialog';
    dialog.setAttribute('aria-label', name);
    frame.title = name;
    frame.src = button.dataset.besideNew + (typed ? '&' + new URLSearchParams({ besideName: typed }) : '');
    dialog.append(frame);
    const fieldId = field?.id ?? '';
    const back = () => (field && search?.isConnected ? search : button.isConnected ? button : null)?.focus({ preventScroll: true });
    const close = () => {
      open = false;
      dialog.close();
      dialog.remove();
    };
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      close();
      back();
    });
    frame.addEventListener('load', () => {
      const page = frame.contentDocument;
      if (!page || !open) return;
      const made = page.querySelector('[data-beside-made]');
      if (made) {
        close();
        back();
        take(button, fieldId, made);
        return;
      }
      page.addEventListener('click', (event) => {
        if (!event.target.closest?.('[data-beside-cancel]')) return;
        event.preventDefault();
        close();
        back();
      });
      page.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || page.querySelector('dialog[open]')) return;
        close();
        back();
      });
      frame.style.height = page.documentElement.scrollHeight + 2 + 'px';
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
