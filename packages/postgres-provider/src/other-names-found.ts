/**
 * OTHER-NAMES-1 in the search over everything and in the lookup of a scan or a
 * written text: which other name a record was found by. The lists of the types
 * find the records by themselves; here stands the name that is told, and that
 * one typed exactly is exactly the record.
 */
import { FITS } from '../../canonical-model/src/find-source.js';
import {
  normalizeSearchText,
  parseSearchText,
} from '../../canonical-model/src/search-key.js';
import { registerNamedPlace } from '../../runtime/src/named-records.js';
import {
  otherNamesIn,
  recordsCalled,
  typesOfOtherNames,
} from '../../runtime/src/other-names.js';
import { searchKeyServesText } from './search-key-predicate.js';
import { registerFindPlace, type FoundAt } from './search-places.js';

registerFindPlace({
  placeId: 'northstar.otherNames',
  async find({ view, company, queryGateway }, entityIds, text) {
    const found: FoundAt[] = [];
    const more: string[] = [];
    const { compact } = parseSearchText(text);
    const at = { view, company, queries: queryGateway };
    for (const type of typesOfOtherNames(view)) {
      if (!entityIds.includes(type.thing.entityId)) continue;
      // What is exactly the words is never lost among many that hold them.
      const looks = [
        await otherNamesIn(at, type, text, 'exactly'),
        await otherNamesIn(
          at,
          type,
          text,
          searchKeyServesText(text) ? 'substring' : 'begins',
        ),
      ];
      if (looks.some((look) => look.more)) more.push(type.thing.entityId);
      for (const one of looks.flatMap((look) => look.found)) {
        const name = normalizeSearchText(one.name);
        found.push({
          entityId: one.entityId,
          recordId: one.recordId,
          where: `Other name: ${one.name}`,
          fit:
            name === compact
              ? FITS.exact
              : name.startsWith(compact)
                ? FITS.begins
                : FITS.holds,
        });
      }
    }
    return { found, more };
  },
});

registerNamedPlace({
  placeId: 'northstar.otherNames',
  group: 'numbers',
  find: async ({ shared, ...ask }, text) =>
    (
      await recordsCalled(
        { ...ask, ...(shared !== undefined && { shared }) },
        text,
      )
    ).called.map(({ by }) => ({
      entityId: by.entityId,
      recordId: by.recordId,
      said: by.name,
    })),
});
