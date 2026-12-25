import { app } from "../../scripts/app.js";
import { outputLabels } from "./chinese-outputs.mjs";
import { installNodeSelectorDisplay, prioritizeChuangJie, prioritizeDefinitions } from "./node-selector.mjs";

const seedModes = {
    fixed: "固定", increment: "递增", decrement: "递减", randomize: "随机",
};
const resizeMethods = {
    "nearest-exact": "最近邻（精确）", bilinear: "双线性", area: "区域插值",
    bicubic: "双三次", lanczos: "Lanczos 插值", nvidia_rtx_vsr: "NVIDIA RTX 视频超分",
};
const optionLabels = {
    ImageScale: { upscale_method: resizeMethods, crop: { disabled: "关闭", center: "居中" } },
    ImageScaleBy: { upscale_method: resizeMethods },
    ImageResizeKJv2: {
        upscale_method: resizeMethods,
        keep_proportion: {
            stretch: "拉伸", resize: "等比缩放", pad: "填充", pad_edge: "边缘填充",
            pad_edge_pixel: "复制边缘像素", crop: "裁剪", pillarbox_blur: "模糊填充", total_pixels: "按总像素数",
        },
        crop_position: { center: "居中", top: "顶部", bottom: "底部", left: "左侧", right: "右侧" },
    },
    SeedVR2VideoUpscaler: {
        color_correction: {
            lab: "Lab 颜色匹配", wavelet: "小波校正", wavelet_adaptive: "自适应小波校正",
            hsv: "HSV 饱和度匹配", adain: "AdaIN 风格迁移", none: "关闭",
        },
        offload_device: { none: "不卸载", cpu: "CPU（系统内存）" },
    },
};

function isChinese() {
    const locale = app.ui.settings.getSettingValue("Comfy.Locale");
    return locale === "zh" || locale === "zh-CN" || locale === "zh-Hans";
}

function localizeOptions(widget, options) {
    if (widget.type !== "combo" || !widget.options || widget.options.getOptionLabel) return;
    const labels = widget.name === "control_after_generate" || widget.name === "control_before_generate"
        ? seedModes : options?.[widget.name];
    if (!labels || !Array.isArray(widget.options.values)) return;
    // ComfyUI uses this for both the selected text and the menu. Keep the API values intact.
    widget.options.getOptionLabel = (value) => Object.hasOwn(labels, value) ? labels[value] : String(value ?? "");
}

function localizeNode(node) {
    if (!isChinese()) return;
    const type = node.comfyClass || node.type;
    const outputs = outputLabels[type];
    if (outputs) {
        // The native locale indexes outputs by position. Plugins can reorder or add them.
        for (const slot of node.outputs ?? []) {
            if (!Object.hasOwn(outputs, slot.name)) continue;
            slot.localized_name = outputs[slot.name];
            if (slot.label === slot.name) slot.label = undefined;
        }
    }

    // A saved label identical to the raw name masks the host's translated socket and widget.
    for (const slot of node.inputs ?? []) {
        if (slot.label !== slot.name || !slot.localized_name || slot.localized_name === slot.name) continue;
        slot.label = undefined;
        const widget = node.widgets?.find(item => item.name === slot.widget?.name);
        if (widget?.label === slot.name) widget.label = slot.localized_name;
    }
    for (const widget of node.widgets ?? []) localizeOptions(widget, optionLabels[type]);
}

app.registerExtension({
    name: "ChuangJie.Chinese",
    addCustomNodeDefs(definitions) {
        prioritizeDefinitions(definitions);
    },
    beforeRegisterVueAppNodeDefs(definitions) {
        const ordered = prioritizeChuangJie(definitions);
        for (let index = 0; index < ordered.length; index++) definitions[index] = ordered[index];
    },
    nodeCreated: localizeNode,
    loadedGraphNode: localizeNode,
    setup() {
        installNodeSelectorDisplay(isChinese);
    },
});
