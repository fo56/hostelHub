import { useState } from 'react';

export type SortDirection = 'asc' | 'desc';
export type SortConfig = { key: string; direction: SortDirection } | null;

/** Column sort state: the first click on a column sorts it ascending, the next flips it. */
export function useSort() {
  const [sortConfig, setSortConfig] = useState<SortConfig>(null);

  const handleSort = (key: string) => {
    const direction = sortConfig?.key === key && sortConfig.direction === 'asc' ? 'desc' : 'asc';
    setSortConfig({ key, direction });
  };

  return { sortConfig, handleSort };
}

/** Compares two cell values. Text sorts alphabetically and missing values count as empty. */
export function compareValues(a: any, b: any, direction: SortDirection = 'asc'): number {
  const valA = a ?? '';
  const valB = b ?? '';

  let result = 0;
  if (typeof valA === 'string' && typeof valB === 'string') result = valA.localeCompare(valB);
  else if (valA < valB) result = -1;
  else if (valA > valB) result = 1;

  return direction === 'asc' ? result : -result;
}
