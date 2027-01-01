/**
 * STAR-1: a box that becomes a must by an answer is marked the moment that
 * answer is given, and one in which nothing is taken goes while it is empty. The
 * server drew the same with the same rules; without a script its refusal says it.
 * `holds` is `caseHolds` of `canonical-model/form-musts.ts`, word for word.
 *
 * A part of the one script of a page (`surface-client.ts`).
 */
export const FORM_MUSTS_CLIENT_SCRIPT = String.raw`
(() => {
  const asks = '[data-box-asks]';
  let named = 0;
  const NUMBER = /^-?\d+(?:\.\d+)?$/;
  const sizeOf = (one, other) => {
    const scale = Math.max(...[one, other].map((text) => (text.split('.')[1] || '').length));
    const whole = (text) => {
      const [front, back] = text.split('.');
      return BigInt(front + (back || '').padEnd(scale, '0'));
    };
    const [a, b] = [whole(one), whole(other)];
    return a < b ? -1 : a > b ? 1 : 0;
  };
  const holds = (one, typed) => {
    const value = typed.trim();
    if (one.filled !== undefined && one.filled !== (value !== '')) return false;
    if (one.oneOf && !one.oneOf.includes(value)) return false;
    const bounds = [one.above, one.atLeast, one.atMost, one.below];
    if (bounds.every((n) => n === undefined)) return true;
    return NUMBER.test(value) &&
      (one.above === undefined || sizeOf(value, one.above) > 0) &&
      (one.atLeast === undefined || sizeOf(value, one.atLeast) >= 0) &&
      (one.atMost === undefined || sizeOf(value, one.atMost) <= 0) &&
      (one.below === undefined || sizeOf(value, one.below) < 0);
  };
  // What the page was drawn with.
  const stood = (control) => control.options
    ? ([...control.options].find((one) => one.defaultSelected) || control.options[0] || { value: '' }).value
    : control.defaultValue;
  const controlsOf = (field) => [...field.querySelectorAll('input:not([type=hidden],[type=color],[type=checkbox]),select,textarea')].filter((one) => !one.closest('.form-empty-intent'));
  // An unavailable choice or a saved value the browser cannot display is
  // kept unless the person has expressly chosen to clear it.
  const clearing = (field) => field?.querySelector('select[data-empty-intent-for]')?.value === 'clear';
  const unavailable = (field) => field?.querySelector('[data-unavailable-value-for]');
  const draw = (field) => {
    const controls = controlsOf(field);
    const form = controls[0] && controls[0].form;
    if (!form) return;
    const rules = JSON.parse(field.dataset.boxAsks);
    let touched = clearing(field) || controls.some((one) => one.value !== stood(one));
    const all = (ways) => ways.some((cases) => cases.every((one) => {
      const control = form.elements.namedItem(one.value);
      if (!control || control.value === undefined) return false;
      // A blank control cannot tell us which unavailable answer was saved.
      if (control instanceof HTMLElement) {
        const box = control.closest('.form-field');
        if (!control.value && unavailable(box) && !clearing(box)) return false;
        if (control.value !== stood(control) || clearing(box)) touched = true;
      }
      return holds(one, control.value);
    }));
    const blank = controls.every((one) => one.value.trim() === '');
    const empty = blank && (!unavailable(field) || clearing(field));
    const found = (rules.must || []).find(({ when }) => all(when));
    // A saved record that nobody touched is saved as it stands.
    const must = found && !(rules.kept && empty && !touched) ? found : null;
    const gone = !must && blank && !unavailable(field) && !field.contains(document.activeElement) && (rules.unused || []).some(all);
    field.toggleAttribute('data-box-unused', gone);
    const mark = field.querySelector('.form-field__required');
    if (mark && rules.must) mark.hidden = !must;
    const why = field.querySelector('[data-box-why]');
    if (why) {
      const said = [...field.querySelectorAll('[data-field-hint],[data-field-error]')].map((one) => one.textContent).join(' ');
      why.hidden = !must || said.includes(must.says);
      why.textContent = must ? must.says : '';
    }
    for (const control of controls) {
      if (rules.must) {
        if (must) control.setAttribute('aria-required', 'true');
        else control.removeAttribute('aria-required');
      }
      // One box alone can say it; of several that are one value the server says it.
      if (controls.length === 1 && rules.must) {
        const problem = must && empty ? must.says : '';
        const changed = field.hasAttribute('data-client-invalid') && control.validity.customError && control.validationMessage !== problem;
        control.setCustomValidity(problem);
        if (changed) control.dispatchEvent(new Event('box-refusal-changed', { bubbles: true }));
      }
    }
    // A must is never out of sight.
    if (!must) return;
    field.hidden = false;
    const more = field.closest('details:not([open])');
    if (more) more.open = true;
  };
  const drawAll = () => {
    for (const field of document.querySelectorAll(asks)) {
      // The list of problems leads to it by this.
      if (!field.id) field.id = 'form-asks-' + (named += 1);
      draw(field);
    }
    for (const legend of document.querySelectorAll('[data-form-required-legend="asks"]')) {
      const form = legend.closest('form');
      legend.hidden = !(form && form.querySelector('.form-field__required:not([hidden])'));
    }
  };
  for (const type of ['input', 'change']) {
    // Before the form looks at its boxes, and after it hid what waits.
    document.addEventListener(type, drawAll, true);
    document.addEventListener(type, drawAll);
  }
  document.querySelector('form[data-document-editor]')?.addEventListener('submit', drawAll, true);
  document.addEventListener('focusout', () => setTimeout(drawAll));
  document.addEventListener('reset', () => setTimeout(drawAll));
  window.addEventListener('pageshow', drawAll);
  drawAll();
})();
`;
