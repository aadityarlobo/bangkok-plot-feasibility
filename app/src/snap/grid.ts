// A fixed uniform grid in metres, stored compactly (one offsets array and one items array per grid).
// Each item is listed in every cell its bounding box touches; a query visits the cells its box touches,
// so an item can be visited more than once. Visiting order is fixed, so results are deterministic.

export interface Frame {
  x0: number;
  y0: number;
  size: number;
  nx: number;
  ny: number;
}

/** Most cells a frame may have; the cell size grows past `size` to stay under it. */
const MAX_CELLS = 4_000_000;

export function makeFrame(minX: number, minY: number, maxX: number, maxY: number, size: number): Frame {
  if (!(minX <= maxX && minY <= maxY)) return { x0: 0, y0: 0, size, nx: 1, ny: 1 };
  const w = maxX - minX;
  const h = maxY - minY;
  let s = size;
  if ((w / s + 1) * (h / s + 1) > MAX_CELLS) s = Math.sqrt((w * h) / MAX_CELLS) + 1;
  return { x0: minX, y0: minY, size: s, nx: Math.floor(w / s) + 1, ny: Math.floor(h / s) + 1 };
}

export interface Grid {
  frame: Frame;
  /** start[c] .. start[c + 1] index `items` for cell c = iy * nx + ix. */
  start: Int32Array;
  items: Int32Array;
}

function clampCell(v: number, n: number): number {
  return v < 0 ? 0 : v >= n ? n - 1 : v;
}

/** `boxes` holds n boxes as [minX, minY, maxX, maxY]. A box with a non-finite value is left out. */
export function buildGrid(frame: Frame, boxes: Float64Array, n: number): Grid {
  const { x0, y0, size, nx, ny } = frame;
  const cells = nx * ny;
  const start = new Int32Array(cells + 1);
  const range = new Int32Array(n * 4);
  for (let i = 0; i < n; i++) {
    if (!(Number.isFinite(boxes[i * 4]) && Number.isFinite(boxes[i * 4 + 1]) && Number.isFinite(boxes[i * 4 + 2]) && Number.isFinite(boxes[i * 4 + 3]))) {
      // Not listed anywhere: an empty cell range.
      range[i * 4] = 1;
      range[i * 4 + 2] = 0;
      continue;
    }
    const ix0 = clampCell(Math.floor((boxes[i * 4] - x0) / size), nx);
    const iy0 = clampCell(Math.floor((boxes[i * 4 + 1] - y0) / size), ny);
    const ix1 = clampCell(Math.floor((boxes[i * 4 + 2] - x0) / size), nx);
    const iy1 = clampCell(Math.floor((boxes[i * 4 + 3] - y0) / size), ny);
    range[i * 4] = ix0;
    range[i * 4 + 1] = iy0;
    range[i * 4 + 2] = ix1;
    range[i * 4 + 3] = iy1;
    for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) start[iy * nx + ix + 1]++;
  }
  for (let c = 0; c < cells; c++) start[c + 1] += start[c];
  const items = new Int32Array(start[cells]);
  const cursor = start.slice(0, cells);
  for (let i = 0; i < n; i++) {
    for (let iy = range[i * 4 + 1]; iy <= range[i * 4 + 3]; iy++) {
      for (let ix = range[i * 4]; ix <= range[i * 4 + 2]; ix++) items[cursor[iy * nx + ix]++] = i;
    }
  }
  return { frame, start, items };
}

/** Calls `fn` for every item listed in a cell that the box touches. Boxes outside the frame visit nothing. */
export function visit(grid: Grid, minX: number, minY: number, maxX: number, maxY: number, fn: (item: number) => void): void {
  const { x0, y0, size, nx, ny } = grid.frame;
  const fx0 = Math.floor((minX - x0) / size);
  const fy0 = Math.floor((minY - y0) / size);
  const fx1 = Math.floor((maxX - x0) / size);
  const fy1 = Math.floor((maxY - y0) / size);
  if (fx1 < 0 || fy1 < 0 || fx0 >= nx || fy0 >= ny) return;
  const ix0 = Math.max(0, fx0);
  const iy0 = Math.max(0, fy0);
  const ix1 = Math.min(nx - 1, fx1);
  const iy1 = Math.min(ny - 1, fy1);
  const { start, items } = grid;
  for (let iy = iy0; iy <= iy1; iy++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const c = iy * nx + ix;
      for (let k = start[c]; k < start[c + 1]; k++) fn(items[k]);
    }
  }
}
