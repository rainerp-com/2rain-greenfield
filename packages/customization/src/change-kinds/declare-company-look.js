import { z } from 'zod';
import { BRAND_STATED, COMPANY_LOOK_MEMBERS, LABEL_PLACES, LOOK_ACCENTS, LOOK_CORNERS, LOOK_GROUNDS, LOOK_MODES, LOOK_ROWS, STANDARD_LOOK, brandIsStated, companyLookOf, } from '../../../canonical-model/src/company-look.js';
import { applyCompanyLook } from '../apply/declare-company-look.js';
import { defineChangeKind } from './descriptor.js';
import { ACCENT_WORDS, CORNER_WORDS, GROUND_WORDS, LABEL_WORDS, MODE_WORDS, ROW_WORDS, } from '../company-look-words.js';
/** SCREENS-UPGRADE-1. The persisted member: the whole look, each time. */
export const CompanyLookPatch = z
    .strictObject({
    kind: z.literal('declareCompanyLook'),
    ...COMPANY_LOOK_MEMBERS,
    // A colour box and a person both write small letters too.
    brand: z
        .string()
        .transform((code) => code.trim().toUpperCase())
        .pipe(COMPANY_LOOK_MEMBERS.brand.unwrap())
        .optional(),
})
    .refine(brandIsStated, BRAND_STATED);
export const companyLookOffers = (definition) => [{ now: companyLookOf(definition) ?? STANDARD_LOOK }];
const choices = (values, words, of) => (offer) => {
    // The one it has now stands first, so saving without a choice keeps it.
    const now = of(offer.now);
    return [now, ...values.filter((value) => value !== now)].map((value) => ({
        value,
        label: words[value],
    }));
};
export const companyLookKind = defineChangeKind({
    kind: 'declareCompanyLook',
    upgrade: true,
    // It names no record type: a replay refused is one the destination has already.
    replayBlockingId: { expected: (patch) => patch },
    refusal: {
        code: 'CUSTOMIZE_COMPANY_LOOK_INVALID',
        repairable: true,
        rules: [
            'declareCompanyLook states the whole look: accent, ground, corners, rows and mode, each one of its listed words; labels puts every field name above or beside its field, and left out it stays as it is. A colour of its own is accent own with brand, one code like #1F5FBF, and brand is left out for every other accent. It is refused when nothing changes. A font, CSS, a picture, a colour for one page only and other colours for a status are not offered.',
        ],
    },
    targets: { key: 'companyLookOffers', offers: companyLookOffers },
    apply: applyCompanyLook,
    drafter: {
        input: CompanyLookPatch,
        guidance: 'Use declareCompanyLook to restyle the whole application. "Make it blue", "rounder", "tighter rows" and "start in dark" ask for it. State all five, taking what they did not mention from the listed look it has now. accent is teal, blue, indigo, green, plum, rust or slate: choose the nearest to a colour they name in words. When they give a colour code, or ask for exactly their own brand colour and give it, use accent own with that code in brand; the application darkens or lightens it by itself where text would be hard to read. Never invent a code. ground is what lies behind every page: grey (the standard), white, warm (cream), sky (soft blue), sage (soft green) or rose; it is one for the whole application. corners is soft (rounded, the standard), round (extra round) or square. rows is comfortable or compact. mode is what a person sees who has not chosen for themself: device follows their computer, or light, or dark. Set labels only when the owner says where field names (labels) stand on every page: beside their fields, or above them (the standard); left out, it stays as it is. For one page only, use the labels of addPresentationRevision. The standard look is teal, grey, soft, comfortable, device.',
        examples: [
            {
                kind: 'declareCompanyLook',
                accent: 'blue',
                ground: 'grey',
                corners: 'round',
                rows: 'comfortable',
                mode: 'device',
            },
            {
                kind: 'declareCompanyLook',
                accent: 'own',
                brand: '#D4502A',
                ground: 'warm',
                corners: 'soft',
                rows: 'comfortable',
                mode: 'device',
            },
        ],
    },
    builder: {
        reviewLabel: () => 'How the application looks',
        fields: [
            {
                name: 'accent',
                label: 'Colour of buttons, links and what is chosen',
                control: 'select',
                required: true,
                options: choices(LOOK_ACCENTS, ACCENT_WORDS, (look) => look.accent),
            },
            {
                name: 'brand',
                label: 'Our own colour',
                control: 'colour',
                required: true,
                when: { field: 'accent', value: 'own' },
                value: (offer) => offer.now.brand ?? '#0E6B75',
            },
            {
                name: 'ground',
                label: 'Background of every page',
                control: 'select',
                required: true,
                options: choices(LOOK_GROUNDS, GROUND_WORDS, (look) => look.ground),
            },
            {
                name: 'corners',
                label: 'Corners',
                control: 'select',
                required: true,
                options: choices(LOOK_CORNERS, CORNER_WORDS, (look) => look.corners),
            },
            {
                name: 'rows',
                label: 'Rows and buttons',
                control: 'select',
                required: true,
                options: choices(LOOK_ROWS, ROW_WORDS, (look) => look.rows),
            },
            {
                name: 'mode',
                label: 'Light or dark, for whoever has not chosen',
                control: 'select',
                required: true,
                options: choices(LOOK_MODES, MODE_WORDS, (look) => look.mode),
            },
            {
                name: 'labels',
                label: 'Where a field’s name stands',
                control: 'select',
                required: true,
                options: choices(LABEL_PLACES, LABEL_WORDS, (look) => look.labels ?? 'above'),
            },
        ],
        offerLabel: () => 'The whole application',
        listed: true,
    },
});
