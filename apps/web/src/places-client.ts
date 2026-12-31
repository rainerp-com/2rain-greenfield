import { createHash } from 'node:crypto';

/**
 * ARRANGE-MENU-1: the script of the form that puts listed things in named
 * groups (`places-form.ts`). Presentation only: it moves what the server drew,
 * writes the state into the form's own hidden field, and draws the preview from
 * it. It asks no address and sends nothing: the person presses the form's
 * button. Pinned by its hash.
 */
export const PLACES_SCRIPT = String.raw`(() => {
  for (const root of document.querySelectorAll('[data-places]')) {
    const field = root.querySelector('[data-places-state]');
    const given = JSON.parse(field.dataset.placesGiven);
    const icons = new Map([...root.querySelectorAll('template[data-places-icon]')].map((one) => [one.dataset.placesIcon, one]));
    const things = new Map(given.things.map((one) => [one.value, one]));
    const board = root.querySelector('[data-places-board]');
    const preview = root.querySelector('[data-places-preview]');
    const status = root.querySelector('[data-places-status]');
    const TOP = 'top', OFF = 'off';
    const make = (tag, props, ...children) => {
      const node = document.createElement(tag);
      for (const [name, value] of Object.entries(props || {}))
        if (name in node && name !== 'form') node[name] = value;
        else node.setAttribute(name, value);
      node.append(...children);
      return node;
    };
    let count = 0;
    let state;
    const take = (from) => {
      state = {
        top: [...from.top],
        groups: from.groups.map((one) => ({ key: 'g' + ++count, group: one.groupId, name: one.label, icon: one.icon || '', entries: [...one.entries] })),
        off: [...from.noLink],
      };
    };
    const known = new Set(given.now.groups.map((one) => one.groupId));
    const listOf = (key) => key === TOP ? state.top : key === OFF ? state.off : state.groups.find((one) => one.key === key).entries;
    const nameOf = (key) => key === TOP ? 'Above the groups' : key === OFF ? 'No link' : (state.groups.find((one) => one.key === key).name.trim() || 'New group');
    const places = () => [TOP, ...state.groups.map((one) => one.key), OFF];
    const write = () => {
      // Only a group the menu has now is known by its ID; a suggested one is new.
      field.value = JSON.stringify({
        top: state.top,
        groups: state.groups.filter((one) => one.entries.length).map((one) => ({
          ...(known.has(one.group) && { group: one.group }), name: one.name.trim(), ...(one.icon && { icon: one.icon }), entries: one.entries,
        })),
        noLink: state.off,
      });
      drawPreview();
    };
    const say = (words) => { status.textContent = words; };
    const focusOn = (selector) => { const at = board.querySelector(selector); if (at) at.focus(); };
    const quote = (value) => CSS.escape(value);
    const button = (words, label, press, props) => make('button', { type: 'button', className: 'secondary-action', 'aria-label': label, onclick: press, ...props }, words);
    const step = (list, at, by, done) => {
      const [one] = list.splice(at, 1);
      list.splice(at + by, 0, one);
      done();
    };
    const row = (key, list, value, at) => {
      const thing = things.get(value);
      const move = (by, way) => () => step(list, at, by, () => {
        draw();
        say(thing.label + ', ' + (at + by + 1) + ' of ' + list.length + ' in ' + nameOf(key));
        // At the end of its way the other button takes over.
        const same = board.querySelector('[data-places-thing="' + quote(value) + '"] [data-way="' + way + '"]');
        if (same && !same.disabled) same.focus();
        else focusOn('[data-places-thing="' + quote(value) + '"] [data-way]:not([disabled]), [data-places-thing="' + quote(value) + '"] select');
      });
      const select = make('select', { 'aria-label': 'Where ' + thing.label + ' stands' }, ...places().map((place) =>
        make('option', { value: place, selected: place === key, disabled: place === OFF && Boolean(thing.stays) }, nameOf(place))));
      select.onchange = () => {
        list.splice(at, 1);
        listOf(select.value).push(value);
        const into = nameOf(select.value);
        draw();
        say(thing.label + ': ' + into);
        focusOn('[data-places-thing="' + quote(value) + '"] select');
      };
      const notes = [thing.note, thing.stays].filter(Boolean).map((words) => make('small', { className: 'muted' }, words));
      return make('li', { 'data-places-thing': value },
        make('span', { className: 'places-name' }, thing.label, ...notes),
        ...(key === OFF ? [] : [
          button('↑', 'Move ' + thing.label + ' up', move(-1, 'up'), { disabled: at === 0, 'data-way': 'up' }),
          button('↓', 'Move ' + thing.label + ' down', move(1, 'down'), { disabled: at === list.length - 1, 'data-way': 'down' }),
        ]),
        select);
    };
    const rows = (key, list) => list.length
      ? make('ol', {}, ...list.map((value, at) => row(key, list, value, at)))
      : make('p', { className: 'muted' }, key === OFF ? 'Everything has a link.' : key === TOP ? 'Nothing stands above the groups.' : 'Empty: this group will not be in the menu.');
    const group = (one, at) => {
      const move = (by, way) => () => step(state.groups, at, by, () => {
        draw();
        say('Group ' + nameOf(one.key) + ', ' + (at + by + 1) + ' of ' + state.groups.length);
        const same = board.querySelector('[data-places-group="' + one.key + '"] [data-group-way="' + way + '"]');
        if (same && !same.disabled) same.focus();
        else focusOn('[data-places-group="' + one.key + '"] input');
      });
      const name = make('input', { value: one.name, maxLength: given.longestName, required: true, autocomplete: 'off' });
      name.oninput = () => {
        one.name = name.value;
        for (const option of board.querySelectorAll('option[value="' + one.key + '"]')) option.textContent = nameOf(one.key);
        write();
      };
      const icon = make('select', {}, make('option', { value: '' }, 'None'), ...given.icons.map((value) => make('option', { value, selected: value === one.icon }, value)));
      icon.onchange = () => { one.icon = icon.value; write(); };
      return make('fieldset', { 'data-places-group': one.key },
        make('legend', {}, 'Group ' + (at + 1)),
        make('div', { className: 'places-head' },
          make('label', {}, 'Name ', name), make('label', {}, 'Picture ', icon),
          button('↑', 'Move this group up', move(-1, 'up'), { disabled: at === 0, 'data-group-way': 'up' }),
          button('↓', 'Move this group down', move(1, 'down'), { disabled: at === state.groups.length - 1, 'data-group-way': 'down' })),
        rows(one.key, one.entries));
    };
    const draw = () => {
      board.replaceChildren(
        make('fieldset', { 'data-places-group': TOP }, make('legend', {}, 'Above the groups'), rows(TOP, state.top)),
        ...state.groups.map(group),
        make('fieldset', { 'data-places-group': OFF }, make('legend', {}, 'No link in the menu'), rows(OFF, state.off)));
      add.disabled = state.groups.length >= given.mostGroups;
      write();
    };
    const line = (value) => make('li', {}, things.get(value).label);
    const drawPreview = () => {
      const had = new Set([...given.now.top, ...given.now.groups.flatMap((one) => one.entries)]);
      const leaves = state.off.filter((value) => had.has(value));
      const picture = (one) => { const icon = icons.get(one.icon); return icon ? [icon.content.cloneNode(true)] : []; };
      preview.replaceChildren(
        make('ul', {},
          ...(given.head ? [make('li', {}, given.head)] : []),
          ...state.top.map(line),
          ...state.groups.filter((one) => one.entries.length).map((one) => make('li', {}, make('strong', {}, ...picture(one), nameOf(one.key)), make('ul', {}, ...one.entries.map(line))))),
        make('p', { 'data-places-leaves': '' }, leaves.length ? 'Leaves the menu: ' + leaves.map((value) => things.get(value).label).join(', ') + '.' : 'Nothing leaves the menu.'));
    };
    const add = root.querySelector('[data-places-add]');
    add.onclick = () => {
      const one = { key: 'g' + ++count, group: '', name: '', icon: '', entries: [] };
      state.groups.push(one);
      draw();
      say('A new group stands last.');
      focusOn('[data-places-group="' + one.key + '"] input');
    };
    for (const press of root.querySelectorAll('[data-places-take]'))
      press.onclick = () => {
        take(given[press.dataset.placesTake]);
        draw();
        say(press.dataset.placesTake === 'now' ? 'The menu as it is now.' : 'A suggestion. Change it as you like.');
      };
    take(given.now);
    draw();
    root.hidden = false;
  }
})();`;

export const PLACES_CSP_HASH = `sha256-${createHash('sha256').update(PLACES_SCRIPT).digest('base64')}`;
