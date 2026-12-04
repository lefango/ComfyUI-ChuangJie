// Resolution semantics from ximiao H3 refs_state.js; see THIRD_PARTY.md.
// SPDX-License-Identifier: GPL-3.0-only
export const RATIOS = [
  ['1:1', 1, 1, '方形'], ['5:4', 5, 4, ''], ['4:3', 4, 3, '传统'],
  ['3:2', 3, 2, '相机'], ['16:9', 16, 9, '常用'], ['1.85:1', 1.85, 1, '电影'],
  ['2:1', 2, 1, ''], ['21:9', 21, 9, '超宽'], ['2.39:1', 2.39, 1, '宽银幕'],
];
export const DEFAULTS = {ratio: '16:9', orientation: '横', megapixels: 2,
  custom_width: 1344, custom_height: 768};
export const LABELS = {ratio: '画幅比例', orientation: '画面方向', megapixels: '像素量',
  custom_width: '自定义宽度', custom_height: '自定义高度'};

export function snap(value) {
  const units = value / 32, floor = Math.floor(units), fraction = units - floor;
  const rounded = fraction === 0.5 ? (floor % 2 === 0 ? floor : floor + 1) : Math.round(units);
  return Math.max(32, rounded * 32);
}
export function planSize(values) {
  const s = {...DEFAULTS, ...values};
  if (!['横', '竖'].includes(s.orientation)) throw Error('请选择有效方向');
  for (const [key, low, high] of [['megapixels', .1, 8],
    ['custom_width', 64, 8192], ['custom_height', 64, 8192]]) {
    const n = Number(s[key]);
    if (s[key] === '' || typeof s[key] === 'boolean' || !Number.isFinite(n) || n < low || n > high ||
      (key.startsWith('custom_') && !Number.isInteger(n))) throw Error(`${LABELS[key]}须在 ${low}～${high} 之间${key.startsWith('custom_') ? '且为整数' : ''}`);
  }
  let w, h;
  if (s.ratio === '自定义') [w, h] = [snap(s.custom_width), snap(s.custom_height)];
  else {
    const entry = RATIOS.find(([name]) => name === s.ratio);
    if (!entry) throw Error('请选择有效画幅比例');
    const scale = Math.sqrt(Number(s.megapixels) * 1024 * 1024 / (entry[1] * entry[2]));
    [w, h] = [snap(entry[1] * scale), snap(entry[2] * scale)];
    if (s.orientation === '竖') [w, h] = [h, w];
  }
  return [w, h];
}
export function localizeInputs(node) {
  for (const input of node.inputs || []) if (LABELS[input.name]) input.label = LABELS[input.name];
  for (const widget of node.widgets || []) if (LABELS[widget.name]) widget.label = LABELS[widget.name];
}
