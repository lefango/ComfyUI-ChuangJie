import {DEFAULTS, LABELS, RATIOS, planSize} from './size.mjs';

const CSS = `
:host{display:block;width:100%;color:#e4ebf5;font:14px/1.5 'Microsoft YaHei','Segoe UI',sans-serif;color-scheme:dark;--accent:#e0ed59;--muted:#a9bbd0;--line:#34485d}
*{box-sizing:border-box} .panel{padding:14px;background:#151e27;border-radius:14px;container-type:inline-size}
button,input{font:inherit} button{cursor:pointer;color:inherit}button:disabled,input:disabled{opacity:.45;cursor:default}
button:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:3px}::selection{background:var(--accent);color:#17200d}
button{border:1px solid var(--line);border-radius:10px;background:#101923;min-height:40px;padding:7px 12px}button:hover:enabled{border-color:var(--muted)}
button[aria-pressed=true],button[aria-checked=true]{border-color:var(--accent);background:#424d3a;color:var(--accent)}
.controls,.picture{background:#222f3e;border:1px solid var(--line);border-radius:14px}.controls{margin-bottom:12px}
.row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px}.row+.row{border-top:1px solid var(--line)}
strong{font-size:15px;font-weight:700}.hint{display:block;color:var(--muted);font-size:12px}.fields{display:flex;align-items:center;gap:6px}
.number{display:flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid #486079;border-radius:10px;background:#101923;color:var(--muted)}
input{width:64px;min-width:0;padding:0;border:0;background:transparent;color:#e4ebf5;font-variant-numeric:tabular-nums;text-align:right;accent-color:var(--accent);caret-color:var(--accent)}
input::-webkit-inner-spin-button{opacity:.6}.unit{font-size:12px}.picture{padding:12px}.head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;gap:10px}
.switch{display:flex;gap:3px;background:#101923;border-radius:10px;padding:3px}.switch button{border:0;border-radius:8px;min-height:36px}.switch [aria-pressed=true]{color:#17200d;background:var(--accent)}
.ratios{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px}.tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:82px;padding:7px 3px;font-variant-numeric:tabular-nums}
.tile small{color:var(--muted);font-size:11px;min-height:16px}.tile[aria-checked=true] small{color:var(--accent)}.glyph{display:block;width:38px;height:24px;margin-bottom:3px}.glyph rect{stroke:currentColor;stroke-width:1.3;fill:none}.tile[data-ratio=自定义] rect{stroke-dasharray:3 2}
.custom{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap}.custom[hidden]{display:none}
.result{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px;border:1px solid #486079;border-radius:12px;margin-top:12px;background:#101923}
.value{display:block;font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--accent)}
.note{margin:9px 0 0;font-size:12px;color:var(--muted);min-height:18px}.error{color:#ffb6ab}
@container(max-width:450px){.row{flex-wrap:wrap}.fields{margin-left:auto}.value{font-size:16px}.tile{font-size:12px}.picture{padding:10px}}
`;

export function mountView(root, read, linked, change, resize) {
  root.innerHTML = `<style>${CSS}</style><div class="panel">
    <section class="controls" aria-label="分辨率设置">
      <div class="row"><div><strong>像素量</strong><span class="hint">按比例分配总像素面积</span></div>
        <div class="fields"><button data-step="-0.1" aria-label="减少0.1MP">−0.1</button><button data-step="0.1" aria-label="增加0.1MP">+0.1</button>
          <label class="number"><input data-key="megapixels" type="number" min="0.1" max="8" step="0.01" aria-label="像素量"><span class="unit">MP</span></label></div></div>
    </section>
    <section class="picture" aria-label="画幅选择"><div class="head"><strong>画幅</strong><div class="switch" role="group" aria-label="画面方向"><button data-orientation="横">横屏</button><button data-orientation="竖">竖屏</button></div></div>
      <div class="ratios" role="radiogroup" aria-label="画幅比例"></div>
      <div class="custom" hidden><span class="hint">自定义宽高（32 对齐）</span><div class="fields"><label class="number"><input data-key="custom_width" type="number" min="64" max="8192" step="1" aria-label="自定义宽度"><span class="unit">宽</span></label><span>×</span><label class="number"><input data-key="custom_height" type="number" min="64" max="8192" step="1" aria-label="自定义高度"><span class="unit">高</span></label></div></div>
    </section>
    <footer class="result" aria-label="输出尺寸" aria-live="polite"><div><span class="hint" data-title="base">输出分辨率</span><output class="value" data-output="base"></output></div><span class="hint" data-detail="base"></span></footer>
    <p class="note" role="status"></p>
  </div>`;
  const $ = selector => root.querySelector(selector);
  const $$ = selector => [...root.querySelectorAll(selector)];
  const grid = $('.ratios');
  for (const [name, w, h, hint] of [...RATIOS, ['自定义', 4, 3, '宽 × 高']]) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'tile'; button.dataset.ratio = name;
    button.setAttribute('role', 'radio');
    button.innerHTML = `<svg class="glyph" viewBox="0 0 40 26" aria-hidden="true"><rect rx="1"/></svg><b></b><small></small>`;
    button.querySelector('small').textContent = hint;
    button.addEventListener('click', () => commit('ratio', name));
    button.addEventListener('keydown', event => {
      const buttons = [...grid.children]; let index = buttons.indexOf(button);
      if (['ArrowRight', 'ArrowDown'].includes(event.key)) index++;
      else if (['ArrowLeft', 'ArrowUp'].includes(event.key)) index--;
      else if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = buttons.length - 1;
      else return;
      event.preventDefault(); const next = buttons[(index + buttons.length) % buttons.length];
      if (!next.disabled) { next.focus(); commit('ratio', next.dataset.ratio); }
    });
    grid.append(button);
  }
  let executed = null;
  function commit(key, value) {
    try {
      const candidate = {...read(), [key]: value}; planSize(candidate);
      if (linked(key)) return;
      change(key, value); executed = null; sync();
    } catch (error) { $('.note').textContent = error.message; $('.note').classList.add('error'); }
  }
  for (const input of $$('input')) input.addEventListener('change', () => {
    if (!input.reportValidity()) { $('.note').textContent = `${LABELS[input.dataset.key]}超出有效范围，请修正输入。`; $('.note').classList.add('error'); return; }
    commit(input.dataset.key, Number(input.value));
  });
  for (const button of $$('[data-step]')) button.addEventListener('click', () => {
    commit('megapixels', Math.round((Number(read().megapixels) + Number(button.dataset.step)) * 100) / 100);
  });
  for (const button of $$('[data-orientation]')) button.addEventListener('click', () => commit('orientation', button.dataset.orientation));
  function sync() {
    const s = {...DEFAULTS, ...read()}, custom = s.ratio === '自定义', portrait = s.orientation === '竖';
    for (const input of $$('input')) {
      if (root.activeElement !== input) input.value = s[input.dataset.key];
      input.disabled = linked(input.dataset.key) || (input.dataset.key === 'megapixels' && (custom || linked('ratio')));
    }
    for (const button of $$('[data-step]')) button.disabled = custom || linked('ratio') || linked('megapixels') ||
      (Number(button.dataset.step) < 0 ? s.megapixels <= .1 : s.megapixels >= 8);
    for (const button of $$('[data-orientation]')) {
      button.disabled = custom || s.ratio === '1:1' || linked('ratio') || linked('orientation');
      button.setAttribute('aria-pressed', String(s.orientation === button.dataset.orientation));
    }
    for (const button of grid.children) {
      const name = button.dataset.ratio, entry = RATIOS.find(r => r[0] === name) || [name, 4, 3];
      const selected = s.ratio === name, shown = portrait && name !== '自定义' ? name.split(':').reverse().join(':') : name;
      button.disabled = linked('ratio'); button.setAttribute('aria-checked', String(selected)); button.tabIndex = selected ? 0 : -1;
      button.setAttribute('aria-label', name === '自定义' ? name : `比例 ${shown}`); button.querySelector('b').textContent = shown;
      let [w, h] = [entry[1], entry[2]]; if (portrait && !custom) [w, h] = [h, w];
      const scale = Math.min(32 / w, 22 / h); w *= scale; h *= scale;
      const rect = button.querySelector('rect');
      for (const [key, value] of Object.entries({x: (40-w)/2, y: (26-h)/2, width: w, height: h})) rect.setAttribute(key, value);
    }
    $('.custom').hidden = !custom;
    const external = Object.keys(DEFAULTS).some(linked);
    $('.note').classList.remove('error');
    $('.note').textContent = external ? '已连接外部参数，以执行结果为准。' : custom ? '自定义模式使用填写的宽高；像素量和方向不参与计算。' : '32 像素对齐 · 1 MP = 1024 × 1024 像素';
    try {
      const result = external ? executed : planSize(s);
      $('[data-title=base]').textContent = external && result ? '输出分辨率 · 执行结果' : '输出分辨率';
      $('[data-output=base]').textContent = result ? `${result[0]} × ${result[1]}` : '等待执行';
      $('[data-detail=base]').textContent = result ? `实际 ${(result[0]*result[1]/1024**2).toFixed(2)} MP · 32 对齐` : '宽度 / 高度输出';
    } catch (error) { $('.note').textContent = error.message; $('.note').classList.add('error'); }
    resize?.();
  }
  sync();
  return {sync, invalidate() {executed = null; sync();}, executed(values) { executed = values; sync(); }};
}
