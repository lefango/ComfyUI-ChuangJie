// Geometry stays in the native MOSS [ymin,xmin,ymax,xmax] coordinate space.
const clamp = (value, min = 0, max = 1000) => Math.max(min, Math.min(max, value));
const copy = value => JSON.parse(JSON.stringify(value));
const edge = (value, pixels, snap) => Math.round(clamp(snap
  ? Math.round(value * pixels / 16000) * 16000 / pixels : value));

export function canvasPoint(clientX, clientY, rect) {
  return [clamp((clientX - rect.left) * 1000 / rect.width), clamp((clientY - rect.top) * 1000 / rect.height)];
}

export function drawBox(start, end, size, snap = false) {
  const [ax, ay] = start, [bx, by] = end;
  return [edge(Math.min(ay, by), size.height, snap), edge(Math.min(ax, bx), size.width, snap),
    edge(Math.max(ay, by), size.height, snap), edge(Math.max(ax, bx), size.width, snap)];
}

export function moveBox(box, dx, dy, size, snap = false) {
  const [y0, x0, y1, x1] = box;
  const x = clamp(edge(x0 + dx, size.width, snap), 0, 1000 - (x1 - x0));
  const y = clamp(edge(y0 + dy, size.height, snap), 0, 1000 - (y1 - y0));
  return [y, x, y + y1 - y0, x + x1 - x0];
}

export function resizeBox(box, handle, dx, dy, size, snap = false) {
  let [y0, x0, y1, x1] = box;
  if (handle.includes('n')) y0 = clamp(edge(y0 + dy, size.height, snap), 0, y1 - 1);
  if (handle.includes('s')) y1 = clamp(edge(y1 + dy, size.height, snap), y0 + 1, 1000);
  if (handle.includes('w')) x0 = clamp(edge(x0 + dx, size.width, snap), 0, x1 - 1);
  if (handle.includes('e')) x1 = clamp(edge(x1 + dx, size.width, snap), x0 + 1, 1000);
  return [y0, x0, y1, x1];
}

export class LayoutHistory {
  constructor(initial, limit = 50) { this.limit = limit; this.reset(initial); }
  reset(value) { this.entries = [copy(value)]; this.index = 0; }
  get canUndo() { return this.index > 0; }
  get canRedo() { return this.index < this.entries.length - 1; }
  push(value) {
    if (JSON.stringify(value) === JSON.stringify(this.entries[this.index])) return false;
    this.entries.splice(this.index + 1);
    this.entries.push(copy(value));
    if (this.entries.length > this.limit + 1) this.entries.shift();
    this.index = this.entries.length - 1;
    return true;
  }
  undo() { return this.canUndo ? copy(this.entries[--this.index]) : null; }
  redo() { return this.canRedo ? copy(this.entries[++this.index]) : null; }
}
