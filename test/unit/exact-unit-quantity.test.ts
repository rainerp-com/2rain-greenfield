import assert from 'node:assert/strict';
import test from 'node:test';
import { exactUnitQuantity } from '../../packages/postgres-provider/src/exact-unit-quantity.js';

const storage = { enteredPlaces: 18, basePlaces: 18, precision: 38, scale: 18 };
test('A reciprocal must divide exactly even at eighteen places', () => {
  assert.deepEqual(exactUnitQuantity('3', '1', '3', storage), { base: '1' });
  assert.deepEqual(
    exactUnitQuantity('1', '1', '3', storage),
    { refusal: 'UNIT_CONVERSION_NOT_EXACT' },
    'a recurring quotient was saved',
  );
});
test('Zero cannot supply an absent conversion', () => {
  assert.deepEqual(exactUnitQuantity('0', '1', '1', storage), { base: '0' });
  for (const member of [
    undefined,
    null,
    '',
    '0',
    '-1',
    '1.5',
    '1'.repeat(39),
  ]) {
    assert.deepEqual(
      exactUnitQuantity('0', member, '1', storage),
      { refusal: 'UNIT_CONVERSION_UNAVAILABLE' },
      'zero hid an unavailable conversion',
    );
    assert.deepEqual(exactUnitQuantity('0', '1', member, storage), {
      refusal: 'UNIT_CONVERSION_UNAVAILABLE',
    });
  }
});
test('A converted quantity must fit the destination and stock precision', () => {
  assert.deepEqual(
    exactUnitQuantity('5000000000000000000', '24', '1', storage),
    { refusal: 'UNIT_QUANTITY_OUT_OF_RANGE' },
    'an overflowing quantity reached storage',
  );
  assert.deepEqual(
    exactUnitQuantity('99.99', '1', '1', {
      ...storage,
      precision: 4,
      scale: 2,
    }),
    { base: '99.99' },
  );
  assert.deepEqual(
    exactUnitQuantity('100', '1', '1', { ...storage, precision: 4, scale: 2 }),
    { refusal: 'UNIT_QUANTITY_OUT_OF_RANGE' },
  );
});
test('Entered and base units each constrain exact places', () => {
  assert.deepEqual(
    exactUnitQuantity('0.125', '8', '1', { ...storage, enteredPlaces: 2 }),
    { refusal: 'UNIT_CONVERSION_NOT_EXACT' },
    'an entered precision violation was converted',
  );
  assert.deepEqual(
    exactUnitQuantity('0.125', '1', '1', { ...storage, basePlaces: 2 }),
    { refusal: 'UNIT_CONVERSION_NOT_EXACT' },
    'the base unit lost precision',
  );
  assert.deepEqual(
    exactUnitQuantity('-2.000', '3', '2', {
      ...storage,
      enteredPlaces: 0,
      basePlaces: 0,
    }),
    { base: '-3' },
  );
});
