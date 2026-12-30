import assert from 'node:assert/strict';
import test from 'node:test';

import { fieldsNamingRecords } from '../../packages/canonical-model/src/named-records.js';

const at = 'made.up:';
const reads = (type: string) => ({
  queryId: `${at}query.${type}_list`,
  sourceEntityId: `${at}entity.${type}`,
});

// DOOR-2: a design says which of its fields hold another record's ID.
test('a field names a record where the design says so, and nowhere else', () => {
  const found = fieldsNamingRecords({
    surface: {
      surfaces: [
        {
          list: {
            columns: [
              {
                field: `${at}field.quib_owner`,
                reference: {
                  query: { targetId: `${at}query.zibbet_list` },
                  labelField: { targetId: `${at}field.zibbet_name` },
                },
              },
              // A link is a link, and a text only a text.
              {
                field: `${at}relation.quib_place`,
                reference: { query: { targetId: `${at}query.zibbet_list` } },
              },
              { field: `${at}field.quib_note` },
            ],
          },
          documentEditor: {
            headerFields: [
              {
                fieldId: `${at}field.quib_place_id`,
                reference: { queryId: `${at}query.place_list` },
              },
            ],
          },
          composition: {
            references: [
              {
                field: `${at}field.quib_maker`,
                query: { targetId: `${at}query.zibbet_list` },
              },
              {
                field: `${at}field.quib_gone`,
                query: { targetId: `${at}query.not_there` },
              },
            ],
          },
        },
      ],
    },
    queries: [reads('zibbet'), reads('place')],
    relations: [
      {
        relationId: `${at}relation.quib_place`,
        targetEntityId: `${at}entity.place`,
      },
      {
        relationId: `${at}field.quib_stored_at#inventory-reference`,
        targetEntityId: `${at}entity.place`,
      },
    ],
  });
  assert.deepEqual(Object.fromEntries(found), {
    [`${at}field.quib_owner`]: `${at}entity.zibbet`,
    [`${at}field.quib_place_id`]: `${at}entity.place`,
    [`${at}field.quib_maker`]: `${at}entity.zibbet`,
    [`${at}field.quib_stored_at`]: `${at}entity.place`,
  });
});
