import { app } from '../../scripts/app.js';
import { mountView } from './lora_manager-v0.1.2/view.mjs';
import { createState, restoreState, serializeState } from './lora_manager-v0.1.2/live_state.mjs';
import { localizeInputs } from './lora_manager-v0.1.2/labels.mjs';

const CLASS = 'ChuangJieLoRAManager';

class ManagerView {
  constructor(node, state) {
    this.node = node;
    this.state = state;
    this.height = 330;
    this.element = document.createElement('div');
    this.element.className = 'chuangjie-lora-manager';
    this.root = this.element.attachShadow({mode: 'open'});
    for (const name of ['pointerdown', 'mousedown', 'dblclick', 'keydown', 'keyup', 'wheel'])
      this.element.addEventListener(name, event => event.stopPropagation());
    this.ui = mountView(this.root, state.value, value => {
      this.state.value = value;
      this.state.callback?.(value);
      node.graph?.change();
      node.setDirtyCanvas?.(true, true);
    }, () => this.resize());
    this.widget = node.addDOMWidget('lora_manager_ui', 'chuangjie-lora-manager', this.element, {
      serialize: false, hideOnZoom: false,
      getMinHeight: () => this.height, getHeight: () => this.height,
      afterResize: () => this.resize(),
      surfaces: {canvas: 'shown', vueNode: 'shown', panel: 'never'},
    });
    this.widget.serialize = false;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.element);
    const remove = this.widget.onRemove;
    this.widget.onRemove = () => {
      this.disposed = true;
      this.observer.disconnect();
      if (this.frame) cancelAnimationFrame(this.frame);
      this.ui.dispose();
      remove?.call(this.widget);
    };
  }
  resize() {
    if (this.frame || this.disposed) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.element.isConnected) return;
      const children = [...this.root.children].filter(el => !['STYLE', 'DIALOG'].includes(el.tagName));
      this.height = Math.max(140, children.reduce((n, el) => n + el.offsetHeight, 0));
      if (globalThis.LiteGraph?.vueNodesMode !== true) {
        const size = this.node.computeSize();
        this.node.setSize([Math.max(620, this.node.size[0]), size[1]]);
      }
      this.node.setDirtyCanvas?.(true, true);
    });
  }
  restore() {
    this.state.value = serializeState(restoreState(this.state.value));
    this.ui.restore(this.state.value); this.resize();
  }
}

app.registerExtension({
  name: 'chuangjie.lora-manager',
  nodeCreated(node) {
    if (node.comfyClass !== CLASS) return;
    localizeInputs(node);
    const state = node.widgets?.find(widget => widget.name === 'state');
    if (!state) return;
    state.hidden = true;
    state.options ||= {};
    state.options.hidden = true;
    // Initialize the serialized state even when the first action is Save workflow.
    state.value = state.value ? serializeState(restoreState(state.value)) : JSON.stringify(createState());
    const view = new ManagerView(node, state);
    const configure = node.onConfigure;
    node.onConfigure = function(...args) {
      const result = configure?.apply(this, args);
      localizeInputs(this); view.restore(); return result;
    };
    const connections = node.onConnectionsChange;
    node.onConnectionsChange = function(...args) {
      const result = connections?.apply(this, args);
      localizeInputs(this); return result;
    };
    node.setSize([Math.max(660, node.size[0]), 400]);
    view.resize();
  },
  loadedGraphNode(node) { if (node.comfyClass === CLASS) localizeInputs(node); },
});
