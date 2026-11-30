# 致谢与素材许可

本仓库代码采用 MIT 许可证发布（见 `LICENSE`）。以下第三方素材分别遵循各自的许可证。

## 可驾驶船只与船型预览

近岸渔船基于 [dgreenheck/tidewater](https://github.com/dgreenheck/tidewater) 的 MIT 程序化造船代码。新增远海渔船由本项目扩建：13.12 × 3.915 米船体、遮阳棚、护栏、救生圈、防碰垫和鱼竿插座；同步适配浮力、碰撞、人物锚点与尾流。船型卡片 `public/images/boats/` 是游戏模型的原生 WebGPU 渲染图。

设计时参考了 [BENETEAU Antares 12 官方尺寸与甲板布局](https://www.beneteau.com/antares-outboard/antares-12)，也考察了 [Kenney Watercraft Kit（CC0）](https://kenney.nl/assets/watercraft-kit)。最终实现使用本项目程序化几何，未导入上述网站的模型、照片或品牌标识。

## 音频：`public/audio/`

共 42 段来自 [Freesound](https://freesound.org) 的环境录音，全部采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 发布。CC0 不要求署名，但每个文件的作者和来源链接仍列于 [`public/audio/CREDITS.md`](public/audio/CREDITS.md)。

录音作者：YevgVerh、straget、Alex_hears_things、chris_dagorne、bruno.auzet、felix.blume、hdfreema、richardemoore、KaleidacousticsAudio、AugustSandberg、kyles、Pfannkuchn、200221-WeanBekker、florianreichelt、Nox_Sound、ryansitz、SilentStrikeZ、SecureSubset、tbsounddesigns、qubodup、blaukreuz、wormer2、roboroo、squashy555、Soojay、coalcon、dubminister、nathankwright、SorenF109、LaScienceMusicale、KEVOY、mikewest、tosha73、paulprit、Mrthenoronha、mwchristian95、MrFossy、BranndyBottle、JoelMcDaniel、khenshom、ramattahatta、RatBird 和 Anthousai。

## 沙滩杂物扫描模型：`public/models/debris/`

来自 [Poly Haven](https://polyhaven.com) 的摄影测量模型，采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 发布：

- Dead Quiver Trunk
- Dead Quiver Branch 01
- Dead Quiver Branch 02
- Lambis Shell

模型网格经过简化，以生成不同细节层级；纹理保持原样。详见 [`public/models/debris/CREDITS.md`](public/models/debris/CREDITS.md)。

## 商贩摊位：`public/models/props/`

乔（Joe）的鱼摊和玛尔塔（Marta）的船具店使用了 [Poly Haven](https://polyhaven.com) 的纹理和模型，均采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 发布：

- 纹理：Weathered Brown Planks、Weathered Planks、Worn Corrugated Iron、Weathered Peeling Timber
- 模型：Wooden Crate 01 and 02、Wooden Bucket 01、Fish Knife、Wooden Cutting Board、Lifebuoy、Wooden Lantern 01、Fisherman's Hat、Wooden Table 03、Metal Jerrycan (green)、Plastic Jerrycan、Life Jacket、Metal Toolbox、Wooden Display Shelves 01

## 港湾与航海实扫模型：`public/models/harbor-cc0/`

港口鱼王标本墙、乔的鱼市行情黑板、航道灯浮筒、漂流瓶与远海 AI 双桅古木帆船「信风号」使用了 [Poly Haven](https://polyhaven.com) 的 PBR 模型与纹理，全部采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 发布（经 `scripts/fetch-harbor-cc0.mjs` 将 1K 贴图缩放至 512px JPEG 并打包为紧凑单文件 GLB，异步懒加载并保留离线回退）：

- `ocean_buoy.glb`：Ocean Buoy（港湾与珊瑚礁航道夜间闪光灯浮筒）
- `standing_chalkboard.glb`：Standing Chalkboard 01（乔鱼摊旁立式鱼市行情黑板）
- `brass_lantern.glb`：Lantern 01（港口鱼王标本墙双侧古铜防风马灯）
- `bronze_whale_statue.glb`：Bronze Whale Statue（港口青铜巨鲸纪念雕塑）
- `drift_bottle.glb`：Wine Bottles 01（提取单只写实玻璃酒瓶用于海面 8 只漂流瓶）
- `sailing_ship.glb`：Dutch Ship Medium（远海自主巡航双桅木帆船「信风号」）
- `stone_fire_pit.glb`：Stone Fire Pit（西滩渔夫篝火营地石砌火塘）
- `wooden_bench.glb`：Painted Wooden Bench（篝火旁海滩长椅）
- `vintage_oil_lamp.glb`：Vintage Oil Lamp（篝火桩顶与码头尽头防风油灯）
- `bronze_shark_statue.glb`：Bronze Shark Statue（玛尔塔船具店旁港口青铜鲨鱼纪念雕塑）

模型通过 `tools/props/` 简化，纹理也经过缩小。原版招牌使用了 [Permanent Marker](https://fonts.google.com/specimen/Permanent+Marker)（Apache 2.0）、[Cabin Sketch](https://fonts.google.com/specimen/Cabin+Sketch)（SIL OFL 1.1）及 [Oswald](https://fonts.google.com/specimen/Oswald)（SIL OFL 1.1）字体；字体文件及其许可证位于 `tools/props/fonts/`。本地中文版招牌图集由 `tools/props/build-signs-zh.ps1` 使用系统中文字体重绘。详见 [`public/models/props/CREDITS.md`](public/models/props/CREDITS.md)。

中文版加载背景 `public/ui/keyart-zh.png` 使用图像生成工具参照原版截图制作，去除了画面中的英文招牌字样；原版截图仍保留在 `public/ui/`。

## 鱼类近景模型：`public/models/fish-realistic/`

当前游戏的全部十八种可钓鱼均有近景模型，分四批使用 Lux3D 的 **Lux G1** 分别独立生成，再通过 **Blender 5.2.2** 处理、导出为游戏使用的 GLB。原始生成任务记录如下：

| 资源 | 物种 | Lux3D 原始 taskId |
|---|---|---|
| `grunt.glb` | 蓝纹石鲈（*Haemulon sciurus*） | `3796961` |
| `yellowtail.glb` | 黄尾笛鲷（*Ocyurus chrysurus*） | `3796966` |
| `tuna.glb` | 黑鳍金枪鱼（*Thunnus atlanticus*） | `3797040` |
| `grouper.glb` | 拿骚石斑鱼（*Epinephelus striatus*） | `3942289` |
| `mahi.glb` | 鬼头刀（*Coryphaena hippurus*，成年雄鱼） | `3942441` |
| `wrasse.glb` | 猪齿鱼（*Lachnolaimus maximus*，成年雄鱼） | `3942891` |
| `angel.glb` | 皇后神仙鱼（*Holacanthus ciliaris*） | `3942896` |
| `redSnapper.glb` | 红笛鲷（*Lutjanus campechanus*） | `3942950` |
| `barracuda.glb` | 大魣鱼（*Sphyraena barracuda*） | `3942955` |
| `tarpon.glb` | 大海鲢（*Megalops atlanticus*） | `3943018` |
| `silverside.glb` | 硬头银汉鱼（*Atherinomorus stipes*） | `4223562` |
| `mullet.glb` | 条纹鲻鱼（*Mugil cephalus*） | `4223568` |
| `needlefish.glb` | 鳄针鱼（*Tylosurus crocodilus*） | `4223571` |
| `sergeant.glb` | 岩豆娘鱼（*Abudefduf saxatilis*） | `4223580` |
| `chromis.glb` | 蓝色光鳃鱼（*Chromis cyanea*） | `4223585` |
| `tang.glb` | 蓝刺尾鱼（*Acanthurus coeruleus*） | `4223760` |
| `parrot.glb` | 红绿鹦嘴鱼（*Sparisoma viride*，终末期雄鱼） | `4223764` |
| `jack.glb` | 大西洋鲹（*Caranx hippos*） | `4223770` |

鬼头刀的首次任务 `3942366` 生成失败且无模型文件；经确认后仅重试一次，使用上表中的成功结果。两次任务记录均保留在本地交付包中。

红绿鹦嘴鱼的第二批候选任务 `3942284` 因嘴部、鱼鳍与整体真实感未通过视觉验收，没有启用；原始文件和修形候选保留。2026-10-20 的第四批重新独立生成鹦嘴鱼任务 `4223764`，经 Blender 整理与原生渲染检查后启用本次新模型。第四批八种均各提交一次，没有付费重试或四视图增强。

这十八种近景模型只为当前上钩的鱼种按需准备，在渔获卡片中显示；图鉴缩略图、水下鱼群和鱼摊继续使用原有轻量程序化模型。加载期间显示准备提示，模型就绪后才开始入场动画、飞溅与完整展示倒计时，不先显示旧模型；加载失败后仍有可用的程序化回退。第四批每种约 1.4 万三角、四骨尾摆、两张内嵌 2048×2048 PNG，完整保留源模型、源包与可编辑 `.blend`；使用实际 WebGPU 渲染核对两侧、斜侧与尾摆，并检查普通画幅和 2.4:1 钓获卡边界。

程序化鱼的共享材质降低了鳞片与鳃盖的过强凹凸；近景摄影场景改在坐标原点渲染，消除高坐标精度不足导致的砂粒噪点，并保留完整鳍膜与透光效果。

外形和配色核对参考 Florida Museum of Natural History 的物种资料：

- [Bluestriped Grunt — 蓝纹石鲈](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/bluestriped-grunt/)：水平蓝纹、黄色棘背鳍、深色软背鳍与尾鳍，以及浅色胸鳍和腹鳍。
- [Yellowtail Snapper — 黄尾笛鲷](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/yellowtail-snapper/)：向尾部加宽的黄色侧条纹、黄色深叉尾和背部黄斑。
- [Blackfin Tuna — 黑鳍金枪鱼](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/blackfin-tuna/)：暗色背部、暗铜色且带浅色边缘的背部小离鳍，以及灰色腹部小离鳍。
- [Stoplight Parrotfish — 红绿鹦嘴鱼](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/stoplight-parrotfish/)：喙状牙板、大鳞片，终末期雄鱼绿色体色及鳃盖后上方的黄色斑点。
- [Nassau Grouper — 拿骚石斑鱼](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/nassau-grouper/)：厚实的大头与大嘴、褐色竖带、尾柄黑色鞍状斑和成年鱼圆凸的尾缘。
- [Dolphinfish — 鬼头刀](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/dolphinfish/)：雄鱼陡直的额头、贯穿背部的长背鳍、深叉尾与金绿蓝色体色。
- [Hogfish — 猪齿鱼](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/hogfish/)：长鱼吻、红色虹膜和前三根延长的背鳍棘；近景按游戏学名制作。
- [Queen Angelfish — 皇后神仙鱼](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/queen-angelfish/)：蓝绿底色、金黄鳞缘、额头皇冠斑与全黄色尾鳍。
- [Northern Red Snapper — 红笛鲷](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/northern-red-snapper/)：成年鱼红色体表、红眼与连续背鳍；尾缘近截形至浅凹，另参考 [Smithsonian 物种资料](https://biogeodb.stri.si.edu/caribbean/en/thefishes/species/3686)。
- [Great Barracuda — 大魣鱼](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/great-barracuda/)：细长体型、前突下颌、分离的双背鳍，以及银色体侧下方的不规则黑斑。
- [Tarpon — 大海鲢](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/tarpon/)：大片银鳞、上翘的嘴、背鳍末端长丝和深叉尾。
- [Sergeant Major — 岩豆娘鱼](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/sergeant-major/)：压扁的卵圆体形、五道黑色竖带和背部黄色区域。
- [Crevalle Jack — 大西洋鲹](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/crevalle-jack/)：成年鱼蓝绿至金银体色，以及深叉尾轮廓。

本节登记生成素材的来源与加工过程，不为其额外声明第三方素材许可证。原项目的 `LICENSE`、程序化模型代码及既有第三方素材许可和署名保持原样。

## 海龟与鹰鳐近景模型：`public/models/creatures/`

2026-10-17 通过用户授权的 Aholo Lux3D 国内 API 文本建模：绿海龟任务 `4169673`，斑点鹰鳐任务 `4169678`。各生成一次，下载原始 GLB 和服务源包；未输入第三方模型或照片。F 盘 Blender 减面、整理为 1K 嵌入贴图，保留 UV，并把鹰鳐的错误分叉尾局部修为单根细长鞭尾。游戏保留原有动物数量、游泳、避让和海龟换气行为，仅在近景按需替换模型，远处和加载失败时保留程序化模型。生成模型和贴图按 Aholo 服务条款使用，代码沿用项目 MIT 许可证。

外形核对参考 [NOAA 绿海龟资料](https://www.fisheries.noaa.gov/species/green-turtle/conservation-management?page=1) 中的小头、中央与侧甲片等特征，以及 [Florida Museum 的斑点鹰鳐资料](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/spotted-eagle-ray/) 中的菱形鳍盘、前突吻部、背部白斑与细长尾部。这些资料仅用于核对文字提示和生成结果，未下载或打包照片。模型为参考真实外形的游戏资产，未作为实物扫描或精确生物测量复原。

## 座头鲸：`public/models/whale/`

这是原项目作者用自编脚本生成的原创程序化模型。模型比例参考已发表的座头鲸解剖资料，侧面轮廓描摹自 NOAA Fisheries 的插图；该插图是属于公共领域的美国政府作品。建模时参考的照片未包含在本仓库中。

## 角色：`public/models/characters/`

商贩（`joe.glb`、`marta.glb`）使用了 [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) 中的 `Wood_Male_01` 和 `Female_Adult_04` 角色，以及待机、交谈、挥手和耸肩动画（© Microsoft Corporation，MIT 许可证，许可证文件为 `LICENSE-Rocketbox.md`）。素材通过 `tools/characters/` 转换，包括缩小纹理、重定向动画和烘焙动画。相关论文：M. Gonzalez-Franco 等，*The Rocketbox Library and the Utility of Freely Available Rigged Avatars*，Frontiers in Virtual Reality，2020。

## 归潮号探索、岩洞与水母

`public/models/expedition/` 三个模型由用户授权的 Aholo Lux3D 国内文本建模任务生成：沉船 `4172919`、水母 `4172924`、旧船锚 `4172929`，没有输入第三方照片或模型。F 盘 Blender 完成减面、嵌入贴图和沉船通道切口；模型及贴图按 Aholo 服务条款使用，新增代码沿用项目 MIT 许可证。

方案查阅 [patrick-morrison/below-wrecksploration](https://github.com/patrick-morrison/below-wrecksploration) 的沉船潜水展示，以及 [holtsetio/aurelia](https://github.com/holtsetio/aurelia) 的水母脉动造型与触手表现。仅作为场景与动画设计参考，未复制其源码、模型或纹理。岩洞、珊瑚海草及动画使用本项目现有引擎与几何工具实现；「归潮号的最后一程」文本与摄影记录交互为本次新增。

## 海湾七号观测站、海燕号、船员与打捞船钟

`public/models/voyage/` 四个模型由用户直接调用授权的 Aholo Lux3D 国内文本建模任务生成：观测舱 `4178301`、补给小艇 `4178306`、旧船钟 `4178310`、写实坐姿船员 `4178542`，各提交一次，没有付费重试。未输入第三方照片或模型。F 盘 Blender 完成减面、轴向、尺寸和嵌入贴图，另在本机修复观测舱敞开的屋顶；生成模型和贴图按 Aholo 服务条款使用，新增代码沿用项目 MIT 许可证。

平台与支柱、浮标、记录器、绞盘和绳索、罗盘、观测仪器、收藏架及鱼群使用本项目已有几何工具构建。船载文字电台、海上遭遇、「失联的海洋观测站」故事与驾驶舱照片陈列为本次新增。船体起伏、打捞位置和陈列变换在游戏中执行，源 GLB 不包含离线动画。

## 字体

[Inter](https://rsms.me/inter/) 和 [JetBrains Mono](https://www.jetbrains.com/lp/mono/) 均采用 SIL Open Font License 1.1。运行时会从 Google Fonts 加载，这些字体文件不包含在本仓库中。

## 库

SMAA 区域纹理和搜索纹理（`public/textures/smaa/`）来自 three.js（MIT）；three.js 收录的这些纹理源于 J. Jimenez 等人的 SMAA 参考实现（MIT）。

[Vite](https://vite.dev)（MIT）是 npm 依赖，本仓库未包含其源码副本。

## 技术与参考资料

以下是已发表的技术；本仓库未收录论文中的代码。

| 技术 | 来源 |
|---|---|
| FFT 海洋频谱 | J. Tessendorf，*Simulating Ocean Water* |
| 大气渲染 | S. Hillaire，*A Scalable and Production Ready Sky and Atmosphere Rendering Technique*（2020） |
| 体积云建模 | A. Schneider（Guerrilla Games）的 *Nubis* 系列演讲 |
| 运动模糊 | M. McGuire 等，*A Reconstruction Filter for Plausible Motion Blur*（2012）；J. Jimenez，*Next Generation Post Processing in Call of Duty: Advanced Warfare*（2014） |
| 泛光 | J. Jimenez（2014） |
| 锐化（RCAS） | AMD FidelityFX Super Resolution 1 |
| SMAA／FXAA | J. Jimenez 等，*SMAA: Enhanced Subpixel Morphological Antialiasing*（2012）；T. Lottes，*FXAA*（2009）；从 three.js 的 SMAANode／FXAANode（MIT）移植 |
| 栅格化焦散 | Evan Wallace 的 *WebGL Water* 方法 |
| 碎浪 | Guerrilla Games 的 *Horizon Forbidden West* 水体技术（SIGGRAPH 2022） |

云层噪声、光照和采样方案（`src/sky/Clouds.js`）改编自 DRG Software Solutions 自有的 *Sky Pro WebGPU*。该部分由版权所有者按本仓库的 MIT 许可证发布。

## 船坞改装设计参考

开发船坞界面时查阅了 [RendercodeNinja/automotive-configurator](https://github.com/RendercodeNinja/automotive-configurator)（MIT，Copyright 2018 Sethu）以及其 [`src/app/interface.js`](https://github.com/RendercodeNinja/automotive-configurator/blob/main/src/app/interface.js)，参考分部件选色、分类配置与即时预览的交互组织。未导入该项目的模型、纹理、库或源码；船体涂装着色、附件几何体与存档逻辑均在本项目现有 WebGPU 引擎中实现。

## 沉睡古神：深海巨章

`src/world/DeepBeast.js`、导出脚本及几何体为本次新增的原创程序化模型，沿用本项目 MIT 许可证。原始模型、回退材质及动作由代码创建。2026-10-17 通过用户授权的 Aholo Lux3D 国内 API（任务 `4163910`）处理现有模型材质；参考图由内置 imagegen 根据原模型预览生成，未使用第三方照片作为输入。`public/models/creatures/abyssal-elder.glb` 为 Blender 整理后的带贴图资源，保留八臂、吸盘和原始动画权重映射。生成材质按 Aholo 服务条款使用，不将服务条款归为项目 MIT 代码许可证。

造型查阅了 [SeaDoc Society 的大太平洋章鱼资料及 Jacqueline Winter、Bruce Kerwin 的照片](https://www.seadocsociety.org/giant-pacific-octopus-facts)，参考头胴部、卷曲腕足、水平瞳孔及双排吸盘；照片未下载或打包。发光纹路、巨型比例与冠状突起是幻想设计，不作为真实物种复原。

还查阅了 [Nathan-ZigGameDev/OctopusTeacher](https://github.com/Nathan-ZigGameDev/OctopusTeacher)（MIT）的建模与触手动画记录，以及 [ScottieFox/caustic-volume](https://github.com/ScottieFox/caustic-volume)（MIT）的浏览器海洋生物场景说明；仅作为方案参考，未复制其模型、纹理或源码。触手曲线、框架运输和批处理使用本项目已有几何工具实现。

`src/world/AbyssScene.js` 的裂谷、门廊、碎石与生物群落复用本项目几何工具及珊瑚海草生成器；章鱼巡游及场景接入代码沿用项目 MIT 许可证。`public/models/abyss/vent.glb`、`arch.glb`、`coral.glb` 分别通过用户授权的 Aholo Lux3D 国内文本建模任务 `4168824`、`4168829`、`4168834` 生成，再经本机 Blender 整理；未输入第三方模型或照片。生成模型和贴图按 Aholo 服务条款使用，不将服务条款归为本项目 MIT 代码许可证。每个模型复用多个实例，保留原始 GLB、服务源包及可编辑 Blender 工程。
