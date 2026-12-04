import {app} from '../../scripts/app.js';
import {DEFAULTS, localizeInputs} from './resolution_selector/size.mjs';
import {mountView} from './resolution_selector/view.mjs';

const CLASS = 'ChuangJieResolutionSelector';
const views = new WeakMap();

app.registerExtension({
  name: 'chuangjie.resolution-selector',
  nodeCreated(node) {
    if (node.comfyClass !== CLASS) return;
    localizeInputs(node);
    const fields = Object.fromEntries(Object.keys(DEFAULTS).map(name => [name, node.widgets?.find(w => w.name === name)]));
    if (Object.values(fields).some(w => !w)) return;
    const element = document.createElement('div'); element.className = 'chuangjie-resolution-selector';
    const root = element.attachShadow({mode: 'open'});
    for (const event of ['pointerdown', 'mousedown', 'dblclick', 'keydown', 'keyup', 'wheel'])
      element.addEventListener(event, e => e.stopPropagation());
    let height = 410, frame = 0, disposed = false;
    const resize = () => {
      if (frame || disposed) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!element.isConnected) return;
        const next = root.querySelector('.panel')?.offsetHeight || height;
        if (Math.abs(next - height) < 1) return;
        height = next;
        if (globalThis.LiteGraph?.vueNodesMode !== true) node.setSize([Math.max(440, node.size[0]), node.computeSize()[1]]);
        node.setDirtyCanvas?.(true, true);
      });
    };
    const linked = key => node.inputs?.some(input => input.name === key && input.link != null) || false;
    const view = mountView(root,
      () => Object.fromEntries(Object.entries(fields).map(([name, widget]) => [name, widget.value])), linked,
      (key, value) => {
        fields[key].value = value; fields[key].callback?.(value);
        node.graph?.change(); node.setDirtyCanvas?.(true, true);
      }, resize);
    views.set(node, view);
    for (const widget of Object.values(fields)) {
      widget.hidden = true; widget.options ||= {}; widget.options.hidden = true;
      widget.computeSize = () => [0, -4];
      const callback = widget.callback;
      widget.callback = function(...args) { const result = callback?.apply(this, args); view.invalidate(); return result; };
    }
    const dom = node.addDOMWidget('resolution_ui', 'chuangjie-resolution-selector', element, {
      serialize: false, hideOnZoom: false, getMinHeight: () => height, getHeight: () => height,
      afterResize: resize, surfaces: {canvas: 'shown', vueNode: 'shown', panel: 'never'},
    });
    dom.serialize = false;
    const observer = new ResizeObserver(resize); observer.observe(element);
    const remove = dom.onRemove;
    dom.onRemove = function(...args) {
      disposed = true; observer.disconnect(); if (frame) cancelAnimationFrame(frame);
      views.delete(node); return remove?.apply(this, args);
    };
    for (const name of ['onConfigure', 'onConnectionsChange']) {
      const original = node[name];
      node[name] = function(...args) {
        const result = original?.apply(this, args);
        localizeInputs(this); view.invalidate(); return result;
      };
    }
    const executed = node.onExecuted;
    node.onExecuted = function(message, ...args) {
      const result = executed?.call(this, message, ...args);
      if (Array.isArray(message?.resolution) && message.resolution.length === 2) view.executed(message.resolution);
      return result;
    };
    node.setSize([580, node.computeSize()[1]]); resize();
  },
  loadedGraphNode(node) {
    if (node.comfyClass !== CLASS) return;
    localizeInputs(node); views.get(node)?.invalidate();
  },
});
