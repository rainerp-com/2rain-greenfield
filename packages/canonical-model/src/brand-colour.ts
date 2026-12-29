/**
 * SCREENS-UPGRADE-1: what the application makes of a company's own colour.
 * The company states one colour; the five the pages use are worked out from
 * it here, in light and in dark, each made only as much darker or lighter as
 * text on it or in it needs (4.5 to 1, WCAG AA). Pure and total: any
 * `#RRGGBB` gives five readable colours, a white and a black included.
 */
export const BRAND_COLOUR = /^#[0-9A-F]{6}$/u;

export interface AccentColours {
  readonly accent: string;
  readonly hover: string;
  readonly on: string;
  readonly soft: string;
  readonly text: string;
}
export interface BrandColours {
  readonly light: AccentColours;
  readonly dark: AccentColours;
}

/** OKLCH: how light, how strong, which hue; equal steps look equal. */
type Shade = readonly [light: number, strong: number, hue: number];
type Triple = readonly [number, number, number];

const linear = (part: number) =>
  part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
const gamma = (part: number) =>
  part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055;
const parts = (hex: string) =>
  [1, 3, 5].map((at) =>
    linear(parseInt(hex.slice(at, at + 2), 16) / 255),
  ) as unknown as Triple;

const luminance = (hex: string) => {
  const [r, g, b] = parts(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** How far apart two colours read, from 1 (the same) to 21 (black on white). */
export const colourContrast = (one: string, other: string): number => {
  const a = luminance(one);
  const b = luminance(other);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

function shadeOf(hex: string): Shade {
  const [r, g, b] = parts(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    Math.hypot(a, bb),
    Math.atan2(bb, a),
  ];
}

function linearOf([light, strong, hue]: Shade): Triple {
  const a = strong * Math.cos(hue);
  const b = strong * Math.sin(hue);
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** The shade as a code; one a screen cannot show is made less strong first. */
function hexOf([light, strong, hue]: Shade): string {
  let shown = linearOf([light, strong, hue]);
  for (
    let left = strong;
    left > 0 && shown.some((part) => part < -0.0005 || part > 1.0005);
  ) {
    left = Math.max(0, left - 0.004);
    shown = linearOf([light, left, hue]);
  }
  return `#${shown
    .map((part) =>
      Math.round(gamma(Math.min(1, Math.max(0, part))) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`.toUpperCase();
}

const READS = 4.5;
/** Light grounds go down to the hover grey, dark ones up to its dark twin. */
const LIGHT_GROUNDS = ['#FFFFFF', '#EEF0F3'];
const DARK_GROUNDS = ['#17191D', '#24272C'];

/** The nearest shade, stepping by `step`, that reads on every one of `on`. */
function readable(
  [light, strong, hue]: Shade,
  step: number,
  on: readonly string[],
): Shade {
  let at = light;
  const reads = () =>
    on.every(
      (ground) => colourContrast(hexOf([at, strong, hue]), ground) >= READS,
    );
  while (!reads() && at + step >= 0 && at + step <= 1) at += step;
  return [reads() ? at : step < 0 ? 0 : 1, strong, hue];
}

const memo = new Map<string, BrandColours>();
export function brandColours(brand: string): BrandColours {
  if (!BRAND_COLOUR.test(brand)) throw new Error('Not a colour code.');
  const known = memo.get(brand);
  if (known) return known;
  const own = shadeOf(brand);
  const [light, strong, hue] = own;

  // In light: white words on it, and it as words on every light ground. A
  // colour that already reads keeps its own code, to the letter.
  const day = readable(own, -0.005, LIGHT_GROUNDS);
  const accent = day[0] === light ? brand : hexOf(day);
  const daySoft = hexOf([0.952, Math.min(strong, 0.028), hue]);
  const result: BrandColours = {
    light: {
      accent,
      // A colour near black has no room below it, so it lightens instead.
      hover: hexOf([day[0] > 0.3 ? day[0] - 0.06 : day[0] + 0.1, day[1], hue]),
      on: '#FFFFFF',
      soft: daySoft,
      text: hexOf(
        readable([day[0] - 0.02, day[1], hue], -0.005, [
          daySoft,
          ...LIGHT_GROUNDS,
        ]),
      ),
    },
    dark: night(light, Math.min(strong, 0.13), hue),
  };
  if (memo.size >= 64) memo.clear();
  memo.set(brand, result);
  return result;
}

/** In dark: a lighter, calmer version, with nearly black words on it. */
function night(light: number, strong: number, hue: number): AccentColours {
  const on = hexOf([0.19, Math.min(strong, 0.035), hue]);
  const soft = hexOf([0.3, Math.min(strong, 0.05), hue]);
  const [from] = readable([Math.max(light, 0.74), strong, hue], 0.005, [
    on,
    ...DARK_GROUNDS,
  ]);
  const at = Math.min(from, 0.9);
  return {
    accent: hexOf([at, strong, hue]),
    hover: hexOf([at + 0.05, strong * 0.85, hue]),
    on,
    soft,
    text: hexOf(
      readable([at + 0.06, strong * 0.75, hue], 0.005, [soft, ...DARK_GROUNDS]),
    ),
  };
}
