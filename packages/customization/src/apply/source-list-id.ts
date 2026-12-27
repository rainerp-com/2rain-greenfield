import { slug } from './shared.js';

/** The page of a list a company makes over an engine's source, by its name. */
export const sourceListSurfaceId = (namespace: string, name: string): string =>
  `${namespace}:surface.custom_${slug(name)}_list`;
