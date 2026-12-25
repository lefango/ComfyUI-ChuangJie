# 创界 · ComfyUI-ChuangJie 0.5.50

本版提供简体中文翻译，以及创界 LoRA 管理器 0.1.9、创界分辨率选择 0.1.0、创界保存图像 0.1.2 和创界加载素材图像。

## 启动器图片库

“创界加载素材图像”从启动器的 `materials/image_library/.library.json` 读取素材索引和原图，不会把图片复制到 ComfyUI 的 `input`。启动器应将图片库绝对路径设置为 `CHUANGJIE_IMAGE_LIBRARY`，也可以在 `extra_model_paths.yaml` 中配置 `image_library` 或 `images` 路径。节点只接受索引中登记的图片，拒绝绝对路径、`..` 路径、重解析点和图片库外的文件。

**旧工作流兼容性**　主插件已移除创界集成控制台和 6 个内部执行节点。含 `CJUnifiedModelLoaderTest` 或其他 `CJUnified*` 节点的工作流打开时会提示缺少节点。需要继续运行原工作流时，可用 0.5.48 打开并另存副本，将相关部分改接模型加载、提示词编码和采样等节点后再升级。

## 安装或升级

1. 关闭 ComfyUI。升级时将原 `ComfyUI-ChuangJie` 文件夹整体移到 `custom_nodes` 外保留，避免旧版前端脚本继续加载。若装有独立控制台、LoRA 管理器、分辨率选择或保存图像包，也先移出以避免重复注册。
2. 核对 `SHA256SUMS.txt`，解压 `ComfyUI-ChuangJie-0.5.50.zip` 到 `ComfyUI/custom_nodes/`，确认入口为 `ComfyUI/custom_nodes/ComfyUI-ChuangJie/__init__.py`。
3. 重启 ComfyUI 并刷新浏览器。在 **设置 → 常规 → 语言**（Settings → General → Locale）选择 **中文**。已选中文时，重启刷新即可加载词库。

## 中文翻译

创界通过 ComfyUI 的本地语言包补充第三方节点标题、分类、说明、输入端口和控件译文，并按实际端口名称补充输出译文。覆盖 KJNodes、SeedVR2、Impact Pack、WanVideoWrapper、Video Helper Suite、EasyUse 和 rgthree 等。设置项和快捷命令按插件实际注册的 ID 匹配。选择其他语言时由 ComfyUI 切换显示。

添加节点窗口会优先显示「创界节点」分类。在简体中文下，内置子图蓝图卡片显示中文标题、简介、分类和类型。蓝图仍按宿主的搜索规则匹配，使用英文关键词可继续查找。

词库随包提供，离线可用。自定义标题、提示词、模型文件名、工作流字段以及提交给后端的选项值按原文保存。新节点、独立绘制的面板和缺少对应条目的文字可能显示原文。多个汉化插件同时启用时，同一字段由宿主合并顺序和插件显示逻辑决定。

## 创界节点

- **模型工具 → 创界 LoRA 管理器**　连接模型和可选的 CLIP，按卡片顺序应用 LoRA，可分别调节模型和 CLIP 强度。主包自带 LoRA 资料服务，沿用原有分类、封面、触发词和本机资料库。
- **图像工具 → 创界分辨率选择**　选择比例或自定义尺寸，输出宽度和高度。
- **图像工具 → 创界加载素材图像**　从启动器登记的图像资料库选择图片。
- **图像工具 → 创界保存图像**　选择输出文件夹，保存 PNG、预览结果，并继续向下游传递图像。

## 回退

关闭 ComfyUI，将新版目录移出 `custom_nodes`，放回之前保留的完整插件目录并重启。保留 ComfyUI 用户目录、工作流及 `unified-model-loader-test`、`lora-manager`、`prompt-manager` 中的个人资料。

## English quick guide

Stop ComfyUI, move the previous plugin directory outside `custom_nodes`, and extract the ZIP into `ComfyUI/custom_nodes/`. Restart ComfyUI and refresh the browser. Select **Settings → General → Locale → 中文** for offline Simplified Chinese translations. Coverage depends on the installed node version and its use of standard ComfyUI controls.

The four ChuangJie nodes manage LoRAs, select a resolution, save images and browse the launcher's image library. Version 0.5.49 removed the Integrated Console and its six internal nodes. Version 0.5.50 localizes blueprint cards in the node picker and places the ChuangJie category first. To roll back, restore the previous plugin directory with ComfyUI stopped and keep your user data.

## 来源与许可

简体中文节点、分类及输出名称词条改编自猪的飞行梦的 ComfyUI-Global-Translation 3.6.0（绘世内目录名为 `ComfyUI-Chinese-Translation`），经筛选、合并、校订并适配 ComfyUI 原生格式。该项目注明参考 AIGODLIKE-ComfyUI-Translation 及 ComfyUI-DD-Translation。词库沿用 MIT 许可。[词库项目](https://github.com/a63976659/ComfyUI-Global-Translation) · [MIT 许可原文](locales/zh/LICENSE.txt)

创界自有内容采用 CC BY-NC-SA 4.0，第三方组件适用其各自的许可和源码声明。[创界许可](LICENSE) · [LoRA 服务许可](modules/unified/LICENSE)

## License / 许可

Licensed under **Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)**. You may use, modify, and redistribute this project for non-commercial purposes with attribution; shared adaptations must use the same or a compatible license. Commercial use requires separate permission. See [LICENSE](LICENSE) and the [full license terms](https://creativecommons.org/licenses/by-nc-sa/4.0/).

This license matches the requested non-commercial and share-alike terms, but it is not an OSI-approved open-source software license. Creative Commons recommends its licenses primarily for content, rather than software.

<details>
<summary>0.5.48 及更早版本的更新记录与历史界面 | Earlier versions</summary>

## 0.5.48 更新

共享 LoRA 服务增加启动器在线/离线同库联动所需的环境身份校验与跨进程文件事务保护。节点启用、排序和双强度仍保存在各自工作流中。

使用创界启动器 0.3.1 或更新版本时，启动器会在所选 ComfyUI 环境停止后自动安装或更新本仓库，无须另外手动安装 LoRA 节点。在线通过本机共享 API、离线通过已安装插件的同一资料服务读取同一 SQLite；更新失败、来源不符或本地代码有改动时会明确报错并保留原文件。主动停用插件的状态保留，需在插件页启用后才能在线使用。移动或重命名模型后，旧工作流需重新选择 LoRA 并保存。

## 0.5.47 更新

LoRA 管理器支持确认后删除模型及专属目录，空分类可删除；节点启动时重新扫描本地文件。

## 0.5.46 更新

- LoRA 管理器自动刷新与整理；已启用入口只显示当前节点启用的 LoRA，分类入口保持原样。
- 自动整理沿用冲突保护；已启用入口仅显示当前节点启用的 LoRA。

## 0.5.45 更新

- 集成控制台的六个内部执行节点在 ComfyUI 普通添加菜单中隐藏；旧工作流和内部任务仍使用原节点类名。
- 安装包与源码见本仓库；Comfy Registry 是否可在 Manager 搜索到，以 Registry 索引状态为准。

## 0.5.44 更新

- 新增创界分辨率选择节点，支持九种画幅比例、自定义宽高、横竖屏和 0.1～8MP，输出宽度与高度两个 INT。
- 分辨率节点与其他模块一起由 `modules.json` 白名单装配；独立模块源码和独立成品仍保留在模块开发目录。

## 0.5.43 更新

- 新LoRA管理器自动移除本地已删除的模型卡片和当前节点选择；打开仓库时每5秒同步。
- 刷新和旧工作流加载不再保留缺失文件卡片；其余模型参数保留，读取失败不清空。
- 仅清理当前节点引用，服务端资料与封面保留，恢复权重后可重新选择。

## 0.5.42 更新

- LoRA资料保存时自动同步模型目录下的触发词.txt与备注.txt，UTF-8保存，清空后保留空文件。
- 已有模型通过整理本地文件补齐文档；预览隐藏无需处理的条目，保留待同步文档与冲突提示。
- 已有同名独立文件及外部修改保留并报告冲突；文档随模型目录移动，写入失败回滚。

## 0.5.41 更新

- LoRA分类/子分类对应本地文件夹，每项LoRA拥有以显示名称命名的独立目录；模型与分类封面各自在对应目录保存为cover.png。
- 保存分类、显示名称后同步移动文件，空闲时自动重扫新路径，无需每次重启；首次安装更新后端仍需重启一次。
- 编辑资料可打开服务端模型文件夹；已有库通过“整理本地文件”预览来源与去向后执行。重名、文件占用或目录越界会拒绝操作并保留文件。
- 旧工作流路径不做自动兼容，需重新选择LoRA。移动日志与恢复资料位于当前用户共享资料目录的migrations，不包含在安装包内。
- 主包内部执行节点统一归入“创界节点/内部执行”，移除正式节点的临时测试分类残留；节点标识和执行功能保持兼容。
- 没有CLIP权重的LoRA在连接CLIP时自动跳过该侧，混合链里其他需要CLIP的LoRA继续正常应用；真正的目标不匹配仍会报错。

## 0.5.40 更新

- LoRA 仓库左侧只显示全部 LoRA、未分类 LoRA、全部分类；模型分类与子分类在中间逐层展示卡片。
- 分类可创建、改名和上传/移除封面，资料从已有分类下拉选择。旧资料与直属条目保留。
- 本版包含管理器分类卡片与共享分类封面支持；具体发布状态以GitHub和Comfy Registry为准。

## 0.5.39 更新

- 创界 LoRA 管理器升级为 0.1.2：复制启用 LoRA 的触发词时自动去除重复词项，保留首次出现的顺序。

## 0.5.38 更新

创界 LoRA 管理器升级为 0.1.1：页面改名 LoRA 仓库，分类与子分类均由用户自由命名，支持层级筛选和资料保存。已有分类保留，未改分类时保留多分类归属。

本地0.5.40：LoRA仓库左侧仅全部LoRA、未分类LoRA、全部分类；中间逐层展示分类卡片，分类可改名和更换封面，资料从已有分类下拉选择。保留触发词去重，控制台更新为0.2.36。

本地0.5.41：LoRA分类、子分类与显示名称同步为本地目录，封面分别保存在对应目录；编辑资料可打开模型文件夹。首次已有库整理先预览再执行，保存分类后自动移动并刷新当前节点路径，历史工作流旧路径不兼容。没有CLIP权重的LoRA自动跳过CLIP，混合链中的其他LoRA仍正常应用。队列空闲时才能移动；安装新版后端首次需要重启，日常目录移动不需要重启。详见随包说明和对应模块README。

## 0.5.37 更新

- 新增“创界 LoRA 管理器”：连接 MODEL 和可选 CLIP，在素材库启用真实 LoRA，分别调整模型/CLIP 强度并排序。名称、分类、备注、触发词及封面与控制台共享。
- 旧示例状态迁移为未关联项，不自动加载同名文件。原有节点类型、内部端口与资料目录保持兼容。
- 安装时将 ZIP 中的 `ComfyUI-ChuangJie` 解压至 `custom_nodes`，替换原主插件目录后重启。此主包已包含新节点，无需另装独立 LoRA 管理器；已有独立包应先移出 custom_nodes，避免重复节点注册。保留 user 中个人资料。
- 独立模块只供使用独立创界集成控制台的环境；该模块不自带资料服务，推荐直接安装此完整主包。
- 本版完成隔离成品验收，详细范围见项目第4批验收记录；CPU 小型真实权重验证不代表 GPU 大模型出图验收。

## 0.5.36 更新

- MOSS 构图改为紧凑工具栏、全高深色网格和右侧属性栏；点击“矩形”拖出方框，支持移动、八向缩放、删除以及对象/文字/人物属性。
- 支持 50 步撤销/重做、可选 16 像素吸附、10%–400% 缩放、准确 100% 比例、鼠标锚点缩放、适配与空格平移。
- 保留原生 JSON、节点端口、连线、参考素材和排队接口。验收范围及真实生成限制见开发项目中的 `主文档/模块节点/集合控制台/验证记录/0.2.35/验收记录.md`。

## 0.5.35 更新

- 创界集成控制台的 MOSS 编辑增加大画布，支持拖拽创建对象框、人物框、文字框，缩放、适配和平移，并可从用户图片素材库上传、保存和复用构图参考图。
- 参考图只显示在编辑画布，不参与 MOSS 提示词或生成条件；原生布局格式、工作流字段及节点端口保持兼容。
- 自动化验收通过情况与未实测的 ComfyUI 实际界面项目见随包 `modules/unified/VALIDATION.md`。

## 0.5.34 更新

- 集合控制台 `CJUnifiedModelLoaderTest` 在 Classic/LiteGraph 与 Nodes 2.0 中分别隐藏 ComfyUI 默认节点外壳，并在控制台主体保留清晰的选中反馈。
- 保留原生 socket、连线、工作流配置、控制台界面、端口与执行行为。自动化回归通过；Classic / Nodes 2.0 界面实测尚未完成。

## 0.5.33 更新

- 集成控制台按 ComfyUI 原生 MODEL/CLIP 键映射和 `add_patches` 接受键报告 LoRA 命中。完全未应用时显示包含文件名与目标的中文错误，部分应用或当前目标明确归属的原始键未匹配时显示数量和少量键名；单侧阶段另一侧权重的原生提示不会误报为当前目标失败。
- 保持 LoRA 配置格式、节点端口、顺序、强度、触发词和资料库兼容。异常保留原始异常链并附带 LoRA 文件名及目标。

## 0.5.32 更新

- 保存图像预览按渲染宽度与图片宽高比动态设置高度；Classic 同步更新节点高度，Nodes 2.0 跟随 DOM 尺寸变化。
- 图片翻页和加载失败时更新预览尺寸，保持完整显示并限制异常极端尺寸；不改变保存、端口或工作流数据。

## 0.5.31 本地更新

- 创界集成控制台增加稳定追加的 INT `种子` 输出，读取首轮内置采样配置实际使用的 seed；旧输出端口顺序保持不变。
- 连接该端口时控制台仍执行其内部生成，以兼容只接 seed 的工作流；完整实现位于独立模块源码，主插件由 `modules.json` 装配。
- 本地构建与测试记录仅代表此项目的开发验收，不代表公开发行版。

## 0.5.30 更新

- 将控制台原“图像编辑”区域替换为 MOSS 边界框布局编辑器；支持添加、选择、移动、缩放、删除框并编辑原生类别、文字、描述和颜色字段，布局随现有工作流状态保存与恢复。
- MOSS 排队时，校验后的原生 `elements` 经 `MOSSImageLayoutPrompt` 生成布局提示词，再由 `CLIPTextEncode` 接入正向条件；布局条件不会传给其他模型族，负向路径保持原样。
- 保留 Qwen Image 2.1 历史图像编辑工作流的配置与执行兼容；画布背景仅供布局预览，不是图像输入、局部修补或蒙版编辑。
- 主插件升至 0.5.30，集成控制台升至 0.2.30，保存图像模块保持 0.1.1。

## 0.5.29 更新

- 修复 MOSS 工作流恢复时隐藏宽高控件仍保留非 16 倍数，造成“latent 宽度需为 16 的倍数”校验失败的问题；控件值会向下对齐并写回工作流，例如 1080×1920 调整为 1072×1920。
- 非 MOSS 模型族分辨率与工作流格式保持不变；主插件版本升至 0.5.29，控制台升至 0.2.29。

## 0.5.28 更新

- 创界集成控制台兼容 MOSS-Image Base/SFT 单文件模型：CLIP 自动匹配 `moss_image`，使用原生 FLUX.2 空 latent 和 16 像素尺寸网格；默认采样为 25 步、CFG 2.5、`er_sde` / `simple`。
- 恢复 MOSS 工作流时，未改动的通用采样初始值同步为 MOSS 默认值；手动自定义参数保留。缺少 ComfyUI 原生 MOSS CLIP 或 FLUX.2 latent 支持时会提示更新核心。
- 已在隔离 GPU host 对 SFT BF16 + Qwen3.5 9B BF16 + FLUX.2 VAE 完成 1024×1024 实际出图。Classic / Nodes 2.0 浏览器手动验收仍待执行。

## 0.5.27 更新

- 修复创界集成控制台入口缺少 `modelFamily` 导入的问题，避免节点原始 JSON 控件显示而自定义 UI 未挂载。
- 0.5.26 移除的 Krea2 风格封面图片参考和“参考强度”页面继续保持移除；风格文字提示词、封面管理和 Qwen 封面参考保持可用。

## 0.5.26 更新

- Krea2 不再把已选风格封面作为生成图片参考，并移除“参考强度”页面；已选风格的文字提示词照常合并。
- 保留风格新建/编辑、封面上传与资料库展示；Qwen Image 2.1 编辑仍可把风格封面作为可选 `image_2`。
- 旧工作流的 Krea2 参考输入继续接收并忽略，现有工作流端口与配置数据保持兼容。

## 0.5.25 更新

- Krea2 单图参考默认将参考 K 强度设为 0，并默认使用快速 RF 计算；参考缓存冷构建约减半模型前向次数。K=0 只关闭空间 K 路径，V 风格参考仍有效；可在风格参考设置中切回高保真模式。
- 关闭风格后不再意外启用、显示或加载已保留的封面；较早排队任务完成时不会覆盖当前任务预览。实时采样预览标注为潜空间估算。
- 旧版参考 K 默认 1.1 自动迁移为 0；其他已保存强度和工作流端口保持不变。

## 0.5.24 更新

- 修复 Krea2 外接二次采样改变 latent 分辨率后，参考 latent 仍保持首轮空间尺寸而触发 spatial mismatch 的问题；每轮 RF 按当前目标 latent 尺寸构建。
- 不改工作流端口、配置字段、默认参考强度或相同尺寸下的参考值。自动回归通过，真实 GPU 放大后二采尚待安装验收。

## 0.5.23 更新

- 修复 Krea2 带封面风格在二次采样时丢失：现有“模型”输出传出首轮实际使用的风格参考模型，外接 KSampler 可以继续沿用参考图。
- 不增加节点端口，不改变工作流端口 ID、类型或顺序；普通模型与文字风格路径保持不变。

## 0.5.22 更新

- 上传、保存和导入风格封面时，长边超过 4096 像素会按比例缩小并转成 JPEG；Krea2、Qwen 入队时也会自动压缩旧风格库中的大图。
- Krea2 70 MB 与 Qwen 20 MB 的入队上限保持不变；工作流端口和内部字段保持兼容。
- 集成控制台升级至 0.2.22，工作流端口和内部字段保持兼容。

## 0.5.21 更新

- 两个节点显示名为“创界保存图像”和“创界集成控制台”；输出端口 `latent` 的界面标签为“潜空间”，内部名称、类型与连接保持兼容。
- 集成控制台封面上限为 70 MB。
- 旧版独立模块 ZIP 曾使用 `ComfyUI-ChuangJie-Visual-Save-Image` 和 `ComfyUI-ChuangJie-Integrated-Console` 安装目录。该集成控制台已退役，当前主插件只保留 `ComfyUI-ChuangJie` 安装目录。
- 隔离实例已检查 Classic 与 Nodes 2.0 下新建节点及页面重载恢复；Nodes 2.0 重载后仍显示“潜空间”。JSON 文件导出/重开、旧连线工作流和实际 GPU 生成尚未实测。

集合控制台仅对 Qwen Image 2.1 开启原生图像编辑；编辑图在 1080×1920 边界内时按 8 像素向下对齐，任一边超出时等比缩至该边界并让宽高各自按 8 像素对齐。普通小图不放大；缩放、对齐或极端比例使任一边不足 16 像素时会提升到 16，以满足 `PromptStage` 的最小尺寸。遮罩同步缩放。Qwen 原生编码器随后按 32 像素步幅处理参考 latent；最终图像的遮罩黑区逐像素保留原图。其它模型忽略编辑图片与遮罩。

提示词界面继续通过 `/prompt-manager/v1` 工作，并沿用 ComfyUI 用户目录下的 `prompt-manager` 资料。已有提示词资料无需迁移。

## 0.5.20 更新

- 放大风格分类封面、扩展分类内图片列表高度；新建和编辑风格改为独立弹窗。
- 不改变风格 API、用户资料和节点配置格式。Classic、Nodes 2.0、工作流重载及执行待用户实测。

## 0.5.19 更新

- 重做集合控制台的分辨率、提示词预设和风格参考二级页面，继续使用真实 API、资料库和封面。
- 分辨率比例卡片自动选择方向范围内的最大尺寸并按 8 像素对齐；保留自定义尺寸与批次数，采样步数和 CFG 仍在“K 采样器”。
- 保留提示词分类/预设/当前节点组合管理，以及风格收藏、导入、编辑、多选排序和 Krea2 参考强度。
- 不修改节点端口、配置格式、后端 API 或用户资料结构。

## 0.5.18 更新

- 修复 Krea2 参考风格 RF 缓存在采样每一步重复识别条件、重复准备参考状态的问题；按稳定条件 UUID 和正/负分支在同一采样轮次复用。
- 保留有容量上限的 CPU 内存缓存与阶段耗时日志；不改画面算法、采样步数和默认强度。首次生成新的提示词/参考条件仍需构建 RF schedule；匹配的后续请求可复用已缓存结果。
- 安装包与 Registry 发布状态以本次版本记录及 GitHub 工作流为准。

## 0.5.17 更新

- Krea2 参考风格增加有容量上限的 CPU 内存缓存，并记录封面读取、参考编码、RF cache 与采样耗时。
- 保留原 `flowturbo_pc` 算法与画面设置；首次遇到新的条件组合时构建 RF schedule。

## 0.5.16 更新

- 集合控制台“选择风格”弹窗的“收藏风格”后新增“参考强度”按钮；点击后显示 Krea2 单图的“风格参考强度”分块，包括“参考强度”（`low_scale_end`）和“风格还原强度”（`ref_k_strength`），默认均为 1.1，支持上下调节。
- 多图风格参考路径保持原样。参数效果受模型及取值影响；调低参考强度可能保留更多生成细节。

## 0.5.15 更新

- 集成集合控制台 0.2.15：Krea2 单图风格参考新增“风格参考强度”分块，可分别调节“参考强度”（`low_scale_end`）与“风格还原强度”（`ref_k_strength`），默认均为 1.1，支持向上或向下调整。
- 多图风格参考路径保持原样。参数效果和出图质量受模型及取值影响；两个参数用于自行平衡风格迁移与画质。

## 0.5.14 历史修复

- 清除旧版集合控制台 0.2.12 的前端入口，避免它先注册同名扩展并让新版 0.2.14 入口加载失败。更新后由唯一的控制台入口生成完整输出端口。
- 控制台自身输出正面条件、负面条件和内部首轮采样后的 Latent；内部首轮采样继续执行，可连接外部 KSampler 二次采样。

## 0.5.13 更新

- 集合控制台新增“正面条件”“负面条件”和首轮采样后的“Latent”输出，端口追加在旧“图像”输出之后，保持已有工作流端口编号。
- 条件输出复用内部首轮 KSampler 实际使用的正负 CONDITIONING；Qwen Image 2.1 图像编辑连接 Qwen 编码器条件。连接新增输出时保留首轮内部采样，Latent 可接外部 KSampler 继续二次采样。
- Classic 与 Nodes 2.0 使用中文端口标签；旧工作流加载与输出连线保留。
- 集合控制台 0.2.14 已装配到主插件 0.5.13；GitHub 与 Comfy Registry 发布状态见项目交付记录。

## 0.5.12 历史更新

- 集合控制台从独立源码更新至 0.2.12；提示词管理 API 和界面随集合控制台装配，避免单独重复注册。
- 补齐集合控制台预览事件与随机种子前端依赖的装配白名单，避免入口模块因缺失依赖加载失败、节点退回原始字段界面。
- 保持集合控制台节点标识、`/cj-unified-loader-test/v1` 路由及 `unified-model-loader-test` 资料目录；保存图片节点保持现有标识、接口和用户资料路径。
- 不再提供独立 `PromptManager` 节点。依赖该节点的旧工作流需要手动替换为集合控制台；不自动改写工作流。冻结的提示词 0.6.2 独立分支不会随主插件安装。
- `prompt-manager` 用户资料路径保持不变，升级不会删除或迁移其中的数据。
- 集成回归、Classic 与 Nodes 2.0 界面、保存重载、旧连线和 Flux2 Klein → 可视化保存图像的隔离出图验收随 0.5.12 记录。
- GitHub 安装包、源码、校验值和说明更新至 0.5.12；本次 GitHub 发布通过现有 Actions 同步发布到 Comfy Registry。

## 0.5.11 历史更新

- 模型预设和风格参考封面等比居中完整显示；封面区适度加高，风格列表缩略图保持原有规则。

- 集成集合控制台 0.2.9。图像编辑自动缩放后的宽高现按 8 像素对齐，修复 2720×1536 等原图得到 1080×610 后触发 `PromptStage` latent 校验错误的问题。
- 内部主模型分支启用但未选择文件时，准备执行会在集合控制台给出一次具体配置错误；失败回退保持有效的动态输出占位类型，不再让“保存图像”节点报 `tuple index out of range`。
- Classic / Nodes 2.0 实际界面、旧工作流重载以及 Qwen Image 2.1 真实生成仍需在用户自己的 ComfyUI 和模型环境中验收；自动化测试不代替这些操作。
- 当时本地安装包为 `ComfyUI-ChuangJie-0.5.11.zip`，尚未同步至 GitHub。

## 本地 0.5.1 历史更新

GGUF 依赖随根目录 `requirements.txt` 提供；如环境缺少依赖，使用 ComfyUI 的 Python 安装此文件。

- 主插件只提供“模型与 LoRA 一体”节点，不再发行拆分的 LoRA 管理器或模型加载器。旧独立源码和安装包已从当前模块目录退役，校验备份保存在 `全部备份`；旧工作流需要手动改接一体节点，不自动迁移。
- 集成一体模块 0.1.2：模型卡片使用启用／关闭切换，主模型和 VAE 单选，CLIP 最多四项并支持排序；配置区使用资料显示名称。
- CLIP 用途默认跟随主模型架构资料或常见名称识别；未知时提示手动选择，手动设置会保留。四项功能默认开启，未选择文件时不会自动加载。
- 完整预设卡片显示封面、名称、备注；编辑窗口可修改名称和备注，并查看保存配置中的组件友好名称。
- 保留 `CJUnifiedModelLoaderTest` 等内部标识及 `/cj-unified-loader-test/v1` 接口以兼容临时版工作流。资料继续使用用户目录 `unified-model-loader-test`，不自动导入其他模块资料库；原 LoRA/model-loader 用户资料不随这次源码清理删除。
- 更新时停用独立 `ComfyUI-Unified-Model-Loader-Test`，避免同名节点与重复接口；旧工作流连线和配置快照保留。
- 本地成品为 `ComfyUI-ChuangJie-0.5.11.zip`；下文 GitHub 链接仍指向已公开的 0.3.3，本次未发布到 GitHub。

## 本地 0.4.2 更新 | Local changes

- 提示词管理器提供可视化比例、尺寸档、自定义宽高及批量数选择，并输出可直接连接 KSampler 的空 latent。
- Prompt Manager adds visual aspect-ratio, resolution, custom-size and batch selection, with an empty LATENT output for KSampler.
- Krea2 开关移至顶部工具栏，主参考封面预览可折叠；连接提示要求使用 `type = krea2` 的 CLIP。
- The Krea2 toggle moves to the toolbar, the primary cover preview is collapsible, and the connection guidance specifies a `type = krea2` CLIP.

## 0.3.2 更新 | Changes

- 新增独立正面文本、负面文本输出，可与自动切换的文本 / CONDITIONING 主输出同时使用，并连接到下游提示词节点。
- 文本输出可按需启用，并选择用户输入、上游补充、预设和风格作为来源；未启用时不影响主输出。
- 保留图片风格选择、收藏持久化、旧工作流兼容、中文端口标签和提示词快照。
- 本地独立提示词模块 0.4.0 已完成其页面与执行验收；主插件 0.3.2 安装包由 modules.json 白名单重新装配并校验。

The prompt node adds separate positive and negative text outputs for downstream prompt nodes. These can run alongside the main outputs, which switch between text and CONDITIONING based on their connections. Choose which prompt sources feed the text outputs. Existing styles, favorites, Chinese labels and saved workflows remain supported. User libraries, favorites and imported covers stay out of the release ZIP.

## 0.3.3 历史界面预览 | Interface preview

**节点入口：在“创界节点”分类下选择管理工具。**

<p align="center"><img src="https://raw.githubusercontent.com/lefango/ComfyUI-ChuangJie/main/docs/images/node-categories.jpg" width="850" alt="创界节点分类入口" /></p>

**LoRA 管理：浏览卡片、分类和当前启用项。**

<p align="center"><img src="https://raw.githubusercontent.com/lefango/ComfyUI-ChuangJie/main/docs/images/lora-manager.jpg" width="850" alt="LoRA 管理器界面" /></p>

**提示词管理：可视化编辑正面与负面提示词、管理预设。**

<p align="center"><img src="https://raw.githubusercontent.com/lefango/ComfyUI-ChuangJie/main/docs/images/prompt-manager.jpg" width="850" alt="提示词管理器界面" /></p>

These are screenshots of the plugin running in ComfyUI. LoRA cards and prompt entries are demo data.

</details>
