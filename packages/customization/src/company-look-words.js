import { brandColours } from '../../canonical-model/src/brand-colour.js';
import { STANDARD_LOOK, companyLookOf, sameLook, } from '../../canonical-model/src/company-look.js';
/** SCREENS-UPGRADE-1: what the form, the author and the approver read. */
export const ACCENT_WORDS = {
    teal: 'Teal',
    blue: 'Blue',
    indigo: 'Indigo',
    green: 'Green',
    plum: 'Plum',
    rust: 'Rust',
    slate: 'Slate grey',
    own: 'Our own colour',
};
export const GROUND_WORDS = {
    grey: 'Light grey',
    white: 'White',
    warm: 'Warm cream',
    sky: 'Soft blue',
    sage: 'Soft green',
    rose: 'Soft rose',
};
export const CORNER_WORDS = {
    soft: 'Rounded',
    square: 'Square',
    round: 'Extra round',
};
export const ROW_WORDS = {
    comfortable: 'Comfortable',
    compact: 'Compact, more on one screen',
};
export const LABEL_WORDS = {
    above: 'Above the field',
    beside: 'Beside the field',
};
export const MODE_WORDS = {
    device: 'As their own device is set',
    light: 'Light',
    dark: 'Dark',
};
const colourWord = (look) => look.brand ? `Our own colour, ${look.brand}` : ACCENT_WORDS[look.accent];
/** What the application does to a colour that text would not read on. */
function brandSentence(brand) {
    const { light, dark } = brandColours(brand);
    return light.accent === brand
        ? `${brand} is used as it is in light, and as the lighter ${dark.accent} in dark.`
        : `Text would be hard to read with ${brand}, so the pages use the darker ${light.accent} in light and ${dark.accent} in dark.`;
}
export function companyLookSentences(from, to) {
    const before = companyLookOf(from) ?? STANDARD_LOOK;
    const after = companyLookOf(to) ?? STANDARD_LOOK;
    if (sameLook(before, after))
        return [];
    const changed = [
        ['Colour', colourWord(before), colourWord(after)],
        ['Background', GROUND_WORDS[before.ground], GROUND_WORDS[after.ground]],
        ['Corners', CORNER_WORDS[before.corners], CORNER_WORDS[after.corners]],
        ['Rows', ROW_WORDS[before.rows], ROW_WORDS[after.rows]],
        ['Light or dark', MODE_WORDS[before.mode], MODE_WORDS[after.mode]],
        [
            'Field names',
            LABEL_WORDS[before.labels ?? 'above'],
            LABEL_WORDS[after.labels ?? 'above'],
        ],
    ].filter(([, was, is]) => was !== is);
    return [
        `Change how the application looks for everybody in it: ${changed.map(([name, was, is]) => `${name} from “${was}” to “${is}”`).join('; ')}. The colours of a status stay. Whoever chose light or dark for themself keeps it.`,
        ...(after.brand && after.brand !== before.brand
            ? [brandSentence(after.brand)]
            : []),
    ];
}
