const labels = {model: '模型', clip: 'CLIP（可选）', state: 'LoRA 配置'};

export function localizeInputs(node) {
  for (const input of node.inputs || []) {
    if (Object.hasOwn(labels, input.name)) input.label = labels[input.name];
  }
  node.setDirtyCanvas?.(true, true);
}
