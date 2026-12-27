/**
 * SCREENS-UPGRADE-1: the look of a company's application, as the form, the
 * assistant, the approver, the compiler and the page see it; every accent is
 * measured in light and in dark.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  brandStylesheetHref,
  staticAsset,
} from '../../apps/web/src/surface-assets.js';
import { DESIGN_TOKENS } from '../../apps/web/src/design-tokens.js';
import { brandColours } from '../../packages/canonical-model/src/brand-colour.js';
import {
  COMPANY_LOOK_SURFACE_READER,
  LOOK_ACCENTS,
  LOOK_GROUNDS,
} from '../../packages/canonical-model/src/company-look.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { companyLookSentences } from '../../packages/customization/src/company-look-words.js';
import { companyLookKind } from '../../packages/customization/src/change-kinds/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { pageManifest } from '../helpers/first-page-fixture.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const blue = {
  kind: 'declareCompanyLook',
  accent: 'blue',
  ground: 'grey',
  corners: 'round',
  rows: 'compact',
  mode: 'dark',
};
const standard = {
  kind: 'declareCompanyLook',
  accent: 'teal',
  ground: 'grey',
  corners: 'soft',
  rows: 'comfortable',
  mode: 'device',
};
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (...chain: unknown[]) =>
  customization.applyCustomizationPatches(base, chain.map(parse));
const made = (...chain: unknown[]) => {
  const applied = apply(...chain);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Json }).authored;
};

test('a look stands beside the design, and the standard one leaves the same bytes', () => {
  const { companyLook, ...rest } = made(blue);
  assert.deepEqual(companyLook, {
    schemaVersion: 'v6',
    accent: 'blue',
    ground: 'grey',
    corners: 'round',
    rows: 'compact',
    mode: 'dark',
  });
  // Any change marks the package as the company's own.
  const plain = made();
  (plain.package as Json).provenance = 'tenantAuthored';
  assert.equal(JSON.stringify(rest), JSON.stringify(plain));
  assert.equal(JSON.stringify(made(blue, standard)), JSON.stringify(plain));
  assert.equal(
    (normalizeApplicationPackage(made(blue)) as unknown as Json).companyLook !==
      undefined,
    true,
  );
});

test('no change is refused, and so is a colour of its own', () => {
  for (const chain of [[standard], [blue, blue]]) {
    const same = apply(...chain);
    assert.equal(same.status, 'refused');
    assert.equal(
      (same as { code: string }).code,
      'CUSTOMIZE_COMPANY_LOOK_INVALID',
    );
  }
  for (const wrong of [
    { ...blue, accent: '#1F5FBF' },
    { ...blue, accent: 'own' },
    { ...blue, brand: '#1F5FBF' },
    { ...blue, accent: 'own', brand: 'red' },
    { ...blue, ground: '#FFFFFF' },
    { ...blue, corners: '3px' },
    { ...blue, labels: 'left' },
    { ...blue, css: 'body{}' },
  ])
    assert.notEqual(
      customization.parseCustomizationPatch(wrong).status,
      'parsed',
    );
});

test('the approver reads what changes, by name', () => {
  const [sentence, ...more] = companyLookSentences(base, made(blue));
  assert.equal(more.length, 0);
  assert.match(sentence!, /Colour from “Teal” to “Blue”/u);
  assert.match(sentence!, /colours of a status stay/u);
  assert.deepEqual(companyLookSentences(base, base), []);
});

test('field names stand beside their fields until somebody says above', () => {
  const beside = { ...blue, labels: 'beside' };
  assert.equal((made(beside).companyLook as Json).labels, 'beside');
  // A change that does not speak of it leaves it where it is.
  const plum = { ...blue, accent: 'plum' };
  assert.equal((made(beside, plum).companyLook as Json).labels, 'beside');
  const back = made(beside, { ...blue, labels: 'above' });
  assert.equal('labels' in (back.companyLook as Json), false);
  assert.equal(apply({ ...standard, labels: 'above' }).status, 'refused');
  assert.match(
    companyLookSentences(made(blue), made(beside)).join(),
    /Field names from “Above the field” to “Beside the field”/u,
  );
});

test('the compiled pages carry it, and an older reader refuses it', () => {
  const plain = pageManifest();
  assert.equal('companyLook' in plain.payload, false);
  const { payload, floor } = pageManifest(blue);
  assert.equal((payload.companyLook as Json).accent, 'blue');
  assert.equal(floor, COMPANY_LOOK_SURFACE_READER);
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (one: string, other: string) => {
  const [low, high] = [luminance(one), luminance(other)].sort(
    (a, b) => a - b,
  ) as [number, number];
  return (high + 0.05) / (low + 0.05);
};
test('every accent reads well in light and in dark', () => {
  const chosen = LOOK_ACCENTS.filter(
    (name) => name !== 'teal' && name !== 'own',
  );
  const surfaces = [...DESIGN_TOKENS.matchAll(/--sheet:(#[0-9A-Fa-f]{6})/gu)];
  const [light, dark] = [surfaces[0]![1]!, surfaces[1]![1]!];
  assert.ok(luminance(light) > 0.8 && luminance(dark) < 0.1);
  for (const name of chosen) {
    const both = [
      ...DESIGN_TOKENS.matchAll(
        new RegExp(`data-accent="${name}"\\][^{]*\\{([^}]*)\\}`, 'gu'),
      ),
    ].map((match) => match[1]!.match(/#[0-9A-F]{6}/gu)! as string[]);
    // Light, dark by the device, and dark by choice; both darks are the same.
    assert.equal(both.length, 3, name);
    assert.deepEqual(both[1], both[2]);
    for (const [at, colours] of both.slice(0, 2).entries()) {
      const [accent, hover, on, soft, text] = colours as [
        string,
        string,
        string,
        string,
        string,
      ];
      const surface = at === 0 ? light : dark;
      const where = `${name}, ${at === 0 ? 'light' : 'dark'}`;
      for (const [a, b] of [
        [accent, on],
        [hover, on],
        [accent, surface],
        [text, soft],
        [text, surface],
      ] as const)
        assert.ok(
          contrast(a, b) >= 4.5,
          `${where}: ${a} on ${b} is ${contrast(a, b).toFixed(2)}`,
        );
    }
  }
});

test('any colour of its own gives words that read, in light and in dark', () => {
  const codes = ['#000000', '#FFFFFF', '#FFFF00', '#808080', '#0E6B75'];
  for (let at = 0; at < 4096; at += 7)
    codes.push(
      `#${[at >> 8, (at >> 4) & 15, at & 15].map((part) => (part * 17).toString(16).padStart(2, '0')).join('')}`.toUpperCase(),
    );
  for (const code of codes) {
    const { light, dark } = brandColours(code);
    for (const [mode, colours, sheet, hover] of [
      ['light', light, '#FFFFFF', '#EEF0F3'],
      ['dark', dark, '#17191D', '#24272C'],
    ] as const)
      for (const [a, b] of [
        [colours.accent, colours.on],
        [colours.hover, colours.on],
        [colours.accent, sheet],
        [colours.text, colours.soft],
        [colours.text, sheet],
        [colours.text, hover],
      ] as const)
        assert.ok(
          contrast(a, b) >= 4.5,
          `${code} ${mode}: ${a} on ${b} is ${contrast(a, b).toFixed(2)}`,
        );
  }
  // One that reads already is used to the letter; a pale one is darkened.
  assert.equal(brandColours('#1F5FBF').light.accent, '#1F5FBF');
  assert.notEqual(brandColours('#FFD400').light.accent, '#FFD400');
});

test('a colour of its own is served from its own address, and no other is', () => {
  const href = brandStylesheetHref('#D4502A');
  assert.match(href, /^\/assets\/brand-d4502a-[0-9a-f]{20}\.css$/u);
  assert.match(
    staticAsset(href)!.body.toString('utf8'),
    /^:root\[data-accent="own"\]\{--accent:#/u,
  );
  assert.equal(staticAsset(href.replace('d4502a', 'd4502b')), undefined);
  const own = { ...blue, accent: 'own', brand: '#ffd400' };
  assert.equal((made(own).companyLook as Json).brand, '#FFD400');
  const said = companyLookSentences(base, made(own));
  assert.match(said[0]!, /to “Our own colour, #FFD400”/u);
  assert.match(said[1]!, /hard to read with #FFD400/u);
});

test('words stay readable on every background', () => {
  const token = (name: string) =>
    [
      ...DESIGN_TOKENS.matchAll(
        new RegExp(`--${name}:(#[0-9A-Fa-f]{6})`, 'gu'),
      ),
    ].map((match) => match[1]!);
  const inks = ['ink', 'ink-2', 'muted'].map((name) => token(name));
  const texts = LOOK_ACCENTS.filter((name) => name !== 'own').map((name) =>
    name === 'teal'
      ? token('accent-text').slice(0, 2)
      : [
          ...DESIGN_TOKENS.matchAll(
            new RegExp(
              `data-accent="${name}"\\][^{]*\\{[^}]*--accent-text:(#[0-9A-F]{6})`,
              'gu',
            ),
          ),
        ].map((match) => match[1]!),
  );
  for (const name of LOOK_GROUNDS.filter((one) => one !== 'grey')) {
    const both = [
      ...DESIGN_TOKENS.matchAll(
        new RegExp(
          `data-ground="${name}"\\][^{]*\\{--paper:(#[0-9A-F]{6});--side:(#[0-9A-F]{6});`,
          'gu',
        ),
      ),
    ].map((match) => [match[1]!, match[2]!]);
    assert.equal(both.length, 3, name);
    assert.deepEqual(both[1], both[2]);
    for (const at of [0, 1])
      for (const ground of both[at]!)
        for (const ink of [...inks, ...texts])
          assert.ok(
            contrast(ink[at]!, ground) >= 4.5,
            `${name}: ${ink[at]!} on ${ground} is ${contrast(ink[at]!, ground).toFixed(2)}`,
          );
  }
});

test('the form and the assistant propose the same look', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(made(blue)) as never,
  );
  const [offer, ...more] = customization.changeKindOffers(
    companyLookKind,
    targets,
  );
  assert.equal(more.length, 0);
  // The look it has now is the first choice of every list.
  assert.deepEqual(
    companyLookKind.builder.fields!.flatMap((field) =>
      field.options ? [field.options(offer)[0]!.value] : [],
    ),
    ['blue', 'grey', 'round', 'compact', 'dark', 'above'],
  );
  const form = {
    accent: 'plum',
    // The colour box always sends something; it counts only for "own".
    brand: '#0e6b75',
    ground: blue.ground,
    corners: blue.corners,
    rows: blue.rows,
    mode: blue.mode,
    labels: 'above',
  };
  const input = customization.changeKindFormInput(companyLookKind, offer, form);
  assert.deepEqual(input, { ...blue, accent: 'plum', labels: 'above' });
  const [built] = customization.changeKindMembers(
    companyLookKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareCompanyLook'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-company-look',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Make everything plum',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
