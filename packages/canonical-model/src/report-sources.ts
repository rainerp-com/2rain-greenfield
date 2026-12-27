/**
 * BOOKS-REPORT-1: what engines list for a report. An engine registers its
 * sources when its own module loads, as it does its facts (`engine-facts.ts`);
 * the report block reads this catalogue and never an engine.
 *
 * PROVISIONAL: SMART-LIST-1 owns 'contract(ENGINE-SOURCES)'. When that is
 * merged this register goes, and the entries move there.
 */
import type { EngineSource } from './source-report.js';

export interface EngineSourceProvider {
  /** A stable key; one provider for each. */
  readonly provider: string;
  /** What the engine lists in a company whose design is this one. */
  sources(definition: unknown): readonly EngineSource[];
}

const providers = new Map<string, EngineSourceProvider>();

export function registerReportSources(provider: EngineSourceProvider): void {
  const prior = providers.get(provider.provider);
  if (prior && prior !== provider)
    throw new Error(`Report sources ${provider.provider} are registered twice`);
  providers.set(provider.provider, provider);
}

/** Every source of a design, in a stable order. */
export function reportSources(definition: unknown): readonly EngineSource[] {
  const found = [...providers.keys()]
    .sort()
    .flatMap((key) => providers.get(key)!.sources(definition));
  for (const source of found) {
    const columns = new Set(source.columns.map((c) => c.columnId));
    const named = [
      source.dayColumnId,
      source.bundleColumnId,
      source.takenBackColumnId,
      ...source.columns.map((c) => c.per),
    ].filter((id) => id !== undefined);
    if (
      columns.size !== source.columns.length ||
      named.some((id) => !columns.has(id)) ||
      (source.stoodAt !== undefined &&
        !found.some((one) => one.sourceId === source.stoodAt))
    )
      throw new Error(`Report source ${source.sourceId} is not well formed`);
  }
  if (new Set(found.map((one) => one.sourceId)).size !== found.length)
    throw new Error('Two report sources have one ID');
  return found;
}
