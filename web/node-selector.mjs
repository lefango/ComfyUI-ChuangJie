import { blueprintLabels } from "./blueprint-labels.mjs";

const categoryLabels = {
    "Subgraph Blueprints": "子图蓝图", User: "用户蓝图", Blueprint: "蓝图",
    Audio: "音频", "Music generation": "音乐生成",
    "Image Tools": "图像工具", "Image generation": "图像生成", "Image editing": "图像编辑",
    "Video Tools": "视频工具", "Video generation": "视频生成", "Video editing": "视频编辑",
    "Text Tools": "文本工具", Preprocessors: "预处理器",
    "Color adjust": "色彩调整", Crop: "裁切", Blur: "模糊", Sharpen: "锐化", Upscale: "超分",
    "Background Removal": "移除背景", Conditioned: "条件生成",
    "Edit image": "图像编辑", "Image to layers": "图像转图层", "Inpaint image": "图像局部重绘",
    "Outpaint image": "图像扩展", "Text to image": "文生图", "Image to video": "图生视频",
    "Text to video": "文生视频", FLF2V: "首尾帧转视频", "Video Edit": "视频编辑",
    "Inpaint video": "视频局部重绘", "Stitch videos": "视频拼接",
    Albedo: "反照率", Depth: "深度", Face: "人脸", Normal: "法线", Pose: "姿态",
    Segmentation: "分割", "Geometry Estimation": "几何估计", "Image to 3D Model": "图像转三维模型",
    "3d": "3D", Latent: "潜空间", latent: "潜空间", model_state: "模型状态", "comfy cloud": "Comfy 云端",
};
const untranslatedRoots = new Set(["Latent", "latent", "3d", "model_state", "comfy cloud"]);

export const isChuangJieCategory = category => category === "创界节点" || category?.startsWith("创界节点/");

function translateCategory(category) {
    return category.split("/").map(part => Object.hasOwn(categoryLabels, part) ? categoryLabels[part] : part).join("/");
}

export function prioritizeDefinitions(definitions) {
    const [priority, others] = [[], []];
    for (const [name, definition] of Object.entries(definitions)) {
        (isChuangJieCategory(definition.category) ? priority : others).push([name, definition]);
    }
    for (const name of Object.keys(definitions)) delete definitions[name];
    for (const [name, definition] of [...priority, ...others]) definitions[name] = definition;
}

export function prioritizeChuangJie(definitions) {
    const [priority, others] = [[], []];
    for (const definition of definitions) {
        (isChuangJieCategory(definition.category) ? priority : others).push(definition);
    }
    return [...priority, ...others];
}

const pickerSelector = '[role="dialog"] [role="search"]:has([data-testid="toggle-category-sidebar"])';
const treeSelector = '#node-search-category-sidebar [role="tree"]';

export function installNodeSelectorDisplay(isChinese) {
    const style = document.createElement("style");
    style.textContent =
        '#node-search-category-sidebar [role="tree"] > div:has(> [data-testid="category-创界节点"]), ' +
        '#node-search-category-sidebar [role="group"] > div:has(> [data-testid$="/创界节点"]) { order: -1; }' +
        '#node-search-category-sidebar [role="group"]:has(> div > [data-testid$="/创界节点"]) { display: flex; flex-direction: column; }';
    document.head.append(style);

    // Blueprint data is registered outside the regular node-definition hook. Keep its
    // category/ID intact because the native filters and add-node action rely on them.
    // Track original text on Vue's existing nodes, including search highlight spans.
    const translations = new WeakMap();
    function source(node) {
        const saved = translations.get(node);
        return saved?.shown === node.data ? saved.original : node.data;
    }
    function show(node, text) {
        const original = source(node);
        if (node.data !== text) {
            translations.set(node, { original, shown: text });
            node.data = text;
        }
    }
    function textNodes(element) {
        if (!element) return [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) if (source(walker.currentNode)) nodes.push(walker.currentNode);
        return nodes;
    }
    function read(element) {
        return textNodes(element).map(source).join("").trim();
    }
    function render(element, translation) {
        const nodes = textNodes(element);
        if (nodes.length) nodes.forEach((node, index) => show(node, translation === undefined ? source(node) : index ? "" : translation));
    }
    function localize(picker) {
        const chinese = isChinese();
        for (const label of picker.querySelectorAll(treeSelector + ' [role="treeitem"] > span')) {
            const original = read(label);
            const key = label.parentElement.dataset.testid;
            const isBlueprint = key?.includes("Subgraph Blueprints") || key?.includes("子图蓝图");
            render(label, chinese && (isBlueprint || untranslatedRoots.has(original)) ? translateCategory(original) : undefined);
        }
        for (const card of picker.querySelectorAll('#results-list [data-testid="result-item"] > .option-container')) {
            const title = card.querySelector(':scope > div > div:first-child > span.truncate');
            const badge = card.querySelector(':scope > div > div:first-child > .shrink-0 .text-2xs, :scope > div:nth-child(2) > .bg-secondary.px-2');
            const details = card.querySelector(':scope > div > div:nth-child(2)');
            const path = details?.querySelector(':scope > span.truncate');
            const description = details?.querySelector(':scope > div');
            const parts = read(path).split(' / ');
            const hasBlueprintPath = parts[0] === "Subgraph Blueprints" || parts[0] === "子图蓝图";
            const isBlueprint = hasBlueprintPath || read(badge) === "Blueprint";
            if (!isBlueprint) continue;
            const originalTitle = read(title);
            // If the host hides categories, a user blueprint can have the same
            // title as a bundled one. Only translate a confirmed built-in card.
            const labels = chinese && hasBlueprintPath && parts[1] !== "User" && Object.hasOwn(blueprintLabels, originalTitle)
                ? blueprintLabels[originalTitle] : undefined;
            render(title, labels?.[0]);
            render(description, labels?.[1]);
            render(path, chinese ? parts.map(translateCategory).join(' / ') : undefined);
            render(badge, chinese ? "蓝图" : undefined);
        }
    }

    let activePicker;
    let pending = false;
    function schedule() {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => {
            pending = false;
            const picker = activePicker;
            if (!picker?.isConnected) return;
            contentObserver.disconnect();
            try {
                localize(picker);
            } finally {
                contentObserver.observe(picker, { childList: true, characterData: true, subtree: true });
            }
        });
    }
    const contentObserver = new MutationObserver(schedule);
    function updatePicker() {
        if (activePicker?.isConnected) return;
        const picker = document.querySelector(pickerSelector);
        if (picker === activePicker) return;
        contentObserver.disconnect();
        activePicker = picker;
        if (picker) schedule();
    }
    const dialogObserver = new MutationObserver(records => {
        updatePicker();
        // Classic's right-click Add Node menu sorts independently of node registration.
        for (const record of records) {
            for (const menu of record.addedNodes) {
                if (!menu.matches?.('.litegraph.litecontextmenu')) continue;
                const items = [...menu.querySelectorAll(':scope > .litemenu-entry.has_submenu')];
                const priority = items.find(item => item.value?.value === '创界节点/');
                if (priority && priority !== items[0]) menu.insertBefore(priority, items[0]);
            }
        }
    });
    dialogObserver.observe(document.body, { childList: true, subtree: true });
    const languageObserver = new MutationObserver(schedule);
    languageObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    updatePicker();
}
