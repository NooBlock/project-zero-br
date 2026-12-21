# Project Zero（《绝境零点》）工程规范与防坑规则

## 1. 工具链与工作空间约束
- 本项目位于 Windows PowerShell 5.1 环境，ExecutionPolicy 拦截 `npm.ps1` / `npx.ps1`；执行脚本与测试时**必须**使用 `npm.cmd` / `npx.cmd`，并使用 `;` 而非 `&&` 连接命令。
- 所有新增依赖、生成的纹理贴图（`public/textures/`）和项目资源必须保存在 `e:\pubg like` 工作空间内，不要写入 C 盘临时或全局目录。

## 2. 游戏文案沉浸感约束
- UI 提示、图鉴说明、武器/物品描述、HUD 标签及面向玩家的 `WIKI.md` 正文中，**严禁**回显用户开发指令或元设定口吻（例如“按你要求”“一枪秒杀 2 级甲”等内部设计备注）。
- 所有游戏内说明必须保持自然、客观、战术沉浸的风格。

## 3. 3D 物理、地形与渲染高频防坑约束
- **人物卧倒与跳伞姿态**：Three.js 默认 `'XYZ'` 欧拉序会导致 `yaw != 0` 时俯仰翻转成仰躺。必须保持 `root.rotation.order = 'YXZ'` 并仅通过子级 `bodyPivot` 执行俯卧/俯冲旋转。
- **地形高度递归、压平顺序与三角网格一致**：`TerrainHeightfield.getHeight()` **禁止**调用 `this.isInWater()`（会触发栈溢出递归）；公路平滑（`getRoadFactor`）必须在 POI 平地压平**之前**执行，确保建筑地基绝对水平。`TerrainHeightfield` 预烘焙 `gridHeights` 供 `getHeight()` 三角形重心插值与 `WorldRenderer` 地形顶点共用（与 `PlaneGeometry.rotateX(-PI/2)` 对角线一致），禁止渲染与物理使用不同步的地形采样。
- **地图同源着色**：3D 地形网格、右上角小地图与 `M` 战术大地图必须统一复用 `TerrainHeightfield.getTerrainMapColor()`。
- **多层建筑楼梯**：新建或修改多层建筑时统一使用 `MapGenerator.addStaircase()`（平滑坡道碰撞体 + 视觉台阶 + 宽大无缝过渡平台），确保每层均可通畅直达天台。其中视觉台阶必须使用 `kind: 'stair'`（**严禁**使用 `kind: 'ramp'`，否则会被 `WorldRenderer` 当作斜板大幅旋转），且台阶高低步进方向必须与 `SpatialCollision.getRampSurfaceY()` 严格同向（`z-` 为 `minZ` 高、`z+` 为 `maxZ` 高）。
- **载具轮胎受击优先级**：`BallisticsSystem` 中轮胎球体命中判定必须优先于车身外包 AABB，防止打胎子弹被车身判定吞掉。
- **天气即时反馈**：手动切换天气时 `WeatherSystem.getActiveWeather()` 立即返回目标天气以便 HUD 即时更新，视觉雾距与粒子仍平滑过渡。

## 4. 交付验证与 Wiki 同步
- 每次功能迭代、Bug 修复或数值调整后，必须依次通过：
  1. `npm.cmd test`（全量 Vitest 用例通过）
  2. `npm.cmd run build`（`tsc --noEmit && vite build` 0 错误）
- **强制文档同步**：每次涉及武器/配件/地图/建筑/载具/天气/按键/拾取/作弊台等任何玩家可见变更或问题修复后，**必须**激活 `update-game-wiki` 技能，同步更新 `WIKI.md` 正文对应表格，并在文末版本更新日志顶部倒序追加新版本记录（同时更新 `WIKI.md` 顶部版本号与测试总数）。

## 5. Git 版本管理与云端同步规范
- 工具位置：Antigravity 根目录已内置 `gh`（`C:\Users\A\AppData\Roaming\Antigravity\bin\gh.exe`）与 `git`（`C:\Users\A\.gemini\antigravity\tools\mingit\cmd\git.exe`），已配置到 `PATH` 可直接调用。
- **自动本地提交**：往后每次功能迭代、Bug 修复、数值调整或文档更新，在完成 `npm.cmd test`、`npm.cmd run build` 并同步 `WIKI.md`（正文 + 版本更新日志）后，**必须自动执行本地 Git 提交**（`git add -A; git commit -m "<type>(vX.Y): <简洁中文或英文摘要>"`，包含代码改动与 `WIKI.md` 更新）。
- **推送云端前必须询问**：在执行 `git push` 将提交同步至 GitHub 远程仓库**之前，必须先向用户汇报本次提交摘要并征求明确确认**，未经用户同意严禁自动执行 `git push`。
