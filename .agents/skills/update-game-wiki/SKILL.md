---
name: update-game-wiki
description: >-
  Use this skill when updating WIKI.md or writing version changelog entries
  for Project Zero after gameplay, weapon, attachment, map, vehicle, weather,
  keybind, or cheat-console changes.
---

# 更新《绝境零点》游戏 Wiki 与版本更新日志

## 1. 数据真源核对清单

更新 `WIKI.md` 前，先核对以下源码文件中的真实数值，禁止凭记忆猜测或沿用旧文档：

- 武器与弹药：`src/data/weapons.ts`、`src/combat/DamageModel.ts`
- 配件、护甲、背包、医疗、投掷、辅助、芯片与异象：`src/data/items.ts`、`src/combat/ThrowableSystem.ts`
- 地图配置与大型建筑：`src/data/maps.ts`、`src/world/MapGenerator.ts`
- 毒圈阶段：`src/core/SafeZoneSystem.ts`
- 载具耐久、爆胎衰减与冲撞：`src/world/VehicleSystem.ts`
- 动态天气倍率与天气池：`src/world/WeatherSystem.ts`
- 默认键位与设置默认值：`src/input/KeybindManager.ts`
- 作弊台开关与回调：`src/cheat/CheatSystem.ts`

## 2. 更新步骤

1. **核对差异**：用 `read_file` 或 `batch_search` 读取本次变更涉及的真源文件，比对 `WIKI.md` 对应表格和数值。
2. **同步正文表格**：保持既有章节编号与中文 Markdown 表格结构；所有数字、倍率、重量、冷却、半径与伤害必须与源码严格一致。
3. **倒序追加更新日志**：在 `WIKI.md` 文末 `## 12. 附：版本更新日志` 顶部插入新版本小节（如 `### v5.1（YYYY-MM-DD）`），每条以 **新增 / 重制 / 优化 / 调整 / 修复** 开头。
4. **沉浸式文案检查**：确认无任何开发提示词、内部需求编号或元口吻文本泄漏到文档正文。
5. **收尾验证**：若同时改动了代码，执行 `npm.cmd test` 与 `npm.cmd run build` 并在更新日志顶部注明当前版本与验证通过状态。
