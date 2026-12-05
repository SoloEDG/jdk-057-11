import type { Filter, Observation } from "../../../shared/document";
import { filterSpectrum } from "../lib/filter";
import { cancelWithReference, type CancellationResult } from "../lib/cancellation";

export function averageSpectrum(observation: Observation, filter: Filter) {
  const output = Array(observation.rows[0].bins.length).fill(0) as number[];
  for (const row of observation.rows)
    filterSpectrum(row, filter).forEach(
      (value, index) => (output[index] += value / observation.rows.length),
    );
  return output;
}

export function filteredObservation(
  observation: Observation,
  filter: Filter,
): { bins: number[]; reference: CancellationResult | null } {
  if (!filter.reference) return { bins: averageSpectrum(observation, filter), reference: null };
  const result = cancelWithReference(observation, filter);
  return { bins: result.bins, reference: result };
}
