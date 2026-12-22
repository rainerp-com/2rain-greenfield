import assert from 'node:assert/strict';
import test from 'node:test';

import { renderEnumControl } from '../../apps/web/src/component-registry.js';
import { enumChoiceFromWords } from '../../apps/web/src/surface-runtime.js';

// OWNER-JOURNEYS-5: a closed list of more than five options is a box with
// suggestions; a person picks and reads the option's words, never its id,
// and the form reader turns the words back into the option.
const options = [
  'Warehouse',
  'Store',
  'Storage',
  'Receiving',
  'Shipping',
  'In transit',
].map((label) => ({
  label,
  optionId: 'northstar.app:option.' + label.toLowerCase().replace(' ', '_'),
}));
const typeField = {
  fieldId: 'type',
  kind: 'enumFieldType' as const,
  required: false,
  options,
};
const surface = {
  fields: [
    typeField,
    { fieldId: 'name', kind: 'textFieldType' as const, required: false },
  ],
};

test('a long list suggests words and shows the chosen option by its words', () => {
  const html = renderEnumControl(
    options,
    'value:type',
    '',
    3,
    'northstar.app:option.in_transit',
  );
  assert.match(html, /^<input name="value:type" value="In transit" list=/u);
  assert.ok(html.includes('<option value="Warehouse"></option>'));
  assert.ok(!html.includes('northstar.app:option'), 'an option id is shown');
  // Five or fewer stay a menu whose values are the ids.
  assert.match(
    renderEnumControl(options.slice(0, 5), 'value:type', '', 3, undefined),
    /^<select name="value:type"[^>]*><option value=""><\/option><option value="northstar.app:option.warehouse">Warehouse<\/option>/u,
  );
});

test('the words of exactly one option become that option; anything else is kept', () => {
  assert.equal(
    enumChoiceFromWords(surface, 'type', 'In transit'),
    'northstar.app:option.in_transit',
  );
  assert.equal(
    enumChoiceFromWords(surface, 'type', ' Warehouse '),
    'northstar.app:option.warehouse',
  );
  // An id posted by an older page is kept; unknown words go on to the
  // provider, which refuses them by name.
  assert.equal(
    enumChoiceFromWords(surface, 'type', 'northstar.app:option.store'),
    'northstar.app:option.store',
  );
  assert.equal(enumChoiceFromWords(surface, 'type', 'warehouse'), 'warehouse');
  assert.equal(enumChoiceFromWords(surface, 'type', ''), '');
  assert.equal(enumChoiceFromWords(surface, 'type', undefined), undefined);
  // Not an enumeration: the text is kept as typed.
  assert.equal(enumChoiceFromWords(surface, 'name', 'Warehouse'), 'Warehouse');
  // Two options with the same words: neither is guessed.
  assert.equal(
    enumChoiceFromWords(
      {
        fields: [
          {
            ...typeField,
            options: [...options, { label: 'Store', optionId: 'x:option.b' }],
          },
        ],
      },
      'type',
      'Store',
    ),
    'Store',
  );
});
