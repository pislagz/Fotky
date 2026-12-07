// #601: the Library grid is as tall as the whole library, from counts, so the
// scrollbar is faithful. Only a window of rows (the loaded pages) holds photos;
// every other row is a grey placeholder of the same size. Rows are numbered
// from the OLDEST photo, so older or newer pages never renumber a row.

export interface CountBucket {
  key: string;
  count: number;
}

// Browsers cap an element's height (Chrome ~33.5M px, Firefox ~17.8M px). Stay
// well under; `WINDOW_RESERVE` is room for the loaded window at full row height
// when the placeholders had to be squeezed to fit.
export const MAX_GRID_HEIGHT = 15_000_000;
const WINDOW_RESERVE = 3_000_000;

// Rows of the whole list, and where the loaded rows sit in it. `total` counts
// all photos of the view, `newerLeft` those newer than the loaded window.
export function windowOf(total: number, newerLeft: number, loadedItems: number, columns: number) {
  const rowCount = Math.ceil(total / columns);
  const first = Math.max(0, total - newerLeft - loadedItems);
  return { rowCount, start: Math.floor(first / columns) };
}

// Key of the bucket (oldest first) holding photo number `index` counted from
// the oldest. When the view is filtered the buckets (always the whole library)
// do not add up to `total`; they are scaled to it, which is approximate: the
// window is then corrected from what actually loads.
export function bucketAtIndex(buckets: readonly CountBucket[], total: number, index: number): string | null {
  const sum = buckets.reduce((acc, bucket) => acc + bucket.count, 0);
  if (sum <= 0 || total <= 0) return null;
  const target = Math.min(Math.max(0, index), total - 1) * (sum / total);
  let seen = 0;
  for (const bucket of buckets) {
    seen += bucket.count;
    if (target < seen) return bucket.key;
  }
  return buckets[buckets.length - 1].key;
}

// Offsets of every row. Placeholder rows are `placeholder` tall; the loaded
// rows (`windowSizes`, from row `start`) keep their real heights.
export interface GridLayout {
  rowCount: number;
  start: number;
  windowSizes: readonly number[];
  placeholder: number;
  inset: number;
  total: number;
  sizeOf: (row: number) => number;
  offsetOf: (row: number) => number;
  rowAt: (offset: number) => number;
}

export function placeholderSize(rowCount: number, rowHeight: number): number {
  if (rowCount * rowHeight <= MAX_GRID_HEIGHT) return rowHeight;
  return Math.max(1, (MAX_GRID_HEIGHT - WINDOW_RESERVE) / rowCount);
}

export function makeLayout(rowCount: number, start: number, windowSizes: readonly number[], placeholder: number, inset = 0): GridLayout {
  const windowEnd = Math.min(rowCount, start + windowSizes.length);
  // prefix[i] = height of the first i loaded rows
  const prefix = [0];
  for (let i = 0; i < windowEnd - start; i++) prefix.push(prefix[i] + windowSizes[i]);
  const windowHeight = prefix[prefix.length - 1];
  const sizeOf = (row: number) => (row >= start && row < windowEnd ? windowSizes[row - start] : placeholder);
  const offsetOf = (row: number) => {
    const clamped = Math.min(Math.max(0, row), rowCount);
    if (clamped <= start) return inset + clamped * placeholder;
    if (clamped <= windowEnd) return inset + start * placeholder + prefix[clamped - start];
    return inset + start * placeholder + windowHeight + (clamped - windowEnd) * placeholder;
  };
  const rowAt = (offset: number) => {
    const y = offset - inset;
    if (y < start * placeholder) return Math.max(0, Math.floor(y / placeholder));
    const inWindow = y - start * placeholder;
    if (inWindow < windowHeight) {
      let low = 0;
      let high = prefix.length - 2;
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        if (prefix[mid] <= inWindow) low = mid;
        else high = mid - 1;
      }
      return start + low;
    }
    return Math.min(rowCount - 1, windowEnd + Math.floor((inWindow - windowHeight) / placeholder));
  };
  return { rowCount, start, windowSizes, placeholder, inset, total: offsetOf(rowCount), sizeOf, offsetOf, rowAt };
}

// Photo number (from the oldest) at the middle of the viewport.
export function itemAtViewportMiddle(layout: GridLayout, scrollTop: number, viewport: number, columns: number): number {
  return layout.rowAt(scrollTop + viewport / 2) * columns;
}

// True when the visible rows (plus `margin`) touch the loaded rows: ordinary
// paging fetches the pages next to the window; only a viewport clear of it
// needs a jump.
export function touchesWindow(layout: GridLayout, scrollTop: number, viewport: number, margin: number): boolean {
  if (layout.windowSizes.length === 0) return false;
  const first = layout.rowAt(scrollTop);
  const last = layout.rowAt(scrollTop + viewport);
  return last >= layout.start - margin && first <= layout.start + layout.windowSizes.length - 1 + margin;
}
