/**
 * RETRACE Deterministic Event Sorter
 * Step 6 Section 3: Deterministic Sorting & Identical Timestamp Handling
 */

import { HistoricalEvent, TimeDimension, SortDirection } from './timelineTypes';

export interface SortOptions {
  timeDimension?: TimeDimension; // 'source_time' | 'observation_time'
  direction?: SortDirection; // 'oldest_first' | 'newest_first'
}

/**
 * Sorts historical events deterministically.
 * Guarantees that identical timestamps never lose events or produce non-deterministic order.
 */
export function sortHistoricalEvents(
  events: HistoricalEvent[],
  options: SortOptions = {}
): HistoricalEvent[] {
  const { timeDimension = 'source_time', direction = 'oldest_first' } = options;
  const isAscending = direction === 'oldest_first';
  const multiplier = isAscending ? 1 : -1;

  // Make a shallow copy to prevent mutating the original array
  const list = [...events];

  list.sort((a, b) => {
    if (timeDimension === 'source_time') {
      const hasA = a.sourceTime !== null && a.sourceTime !== undefined;
      const hasB = b.sourceTime !== null && b.sourceTime !== undefined;

      // Both have known source timestamps
      if (hasA && hasB) {
        const timeA = new Date(a.sourceTime!).getTime();
        const timeB = new Date(b.sourceTime!).getTime();

        if (timeA !== timeB) {
          return (timeA - timeB) * multiplier;
        }

        // TIE-BREAKER FOR IDENTICAL TIMESTAMPS:
        // 1. Source Event ID
        const srcEventA = a.sourceEventId || '';
        const srcEventB = b.sourceEventId || '';
        if (srcEventA !== srcEventB) {
          return srcEventA.localeCompare(srcEventB) * multiplier;
        }

        // 2. Observation time
        const obsA = new Date(a.observationTime).getTime();
        const obsB = new Date(b.observationTime).getTime();
        if (obsA !== obsB) {
          return (obsA - obsB) * multiplier;
        }

        // 3. Unique event ID (deterministic invariant)
        return a.id.localeCompare(b.id);
      }

      // One has source timestamp, the other does not
      if (hasA && !hasB) {
        // Events with known source timestamps take precedence
        return -1;
      }
      if (!hasA && hasB) {
        return 1;
      }

      // Neither has a source timestamp: fall back to observation time deterministically
      const obsA = new Date(a.observationTime).getTime();
      const obsB = new Date(b.observationTime).getTime();
      if (obsA !== obsB) {
        return (obsA - obsB) * multiplier;
      }

      return a.id.localeCompare(b.id);
    }

    // Observation time sorting
    const obsA = new Date(a.observationTime).getTime();
    const obsB = new Date(b.observationTime).getTime();

    if (obsA !== obsB) {
      return (obsA - obsB) * multiplier;
    }

    // Identical observation time tie-breaker
    return a.id.localeCompare(b.id);
  });

  return list;
}
