# NSH Coding Rules (OneDrive Video Player · NSH 0.12.0)

来源：[Native Shell 编码指南](https://nsh.dev/zh-CN/docs/coding-guides/)，结合本仓库架构与 NSH 0.12.0 实际 API 精炼。

## 1. 架构与依赖方向

- 依赖只向下：`App.tsx` → `src/pages/` → `src/stores/` / `src/components/` / `src/player/` → `nsh/base`、`nsh-ui`、`nsh`。
- `App.tsx` 只负责挂载一次（`mount`）、窗口组合与全局状态初始化，不承载页面逻辑。
- `src/stores/` 中的 `signal` 保持私有，只导出只读 `Accessor` 与动作函数。
- 单文件 ≤800 行；超过时按职责拆分纯函数或独立视图。

## 2. 响应式与生命周期

- 组件函数体只运行一次；变化的部分放在绑定闭包中读取 `signal` 或 `props`。
- 派生值使用 `computed`，跨信号重置使用 `linkedSignal`，不要用 `effect` 复制或同步写入同一个 `signal`。
- 避免在 `effect` 中用 `Promise.resolve().then(...)` 间接写 `signal`；不跟踪读取使用 `untracked(() => sig())`。
- 定时器、监听与副作用必须在 `cleanup` 中释放。
- 避免无条件写入读取它的 `signal` 以防响应式循环。

## 3. 主题 Token 与样式

- 主题颜色统一定义在 `theme.json`（含 `light` 与 `dark`），通过 `token()`、`uiColors()` 或 Tailwind token 类名（`bg-primary`、`text-foreground`）读取。
- 播放器与暗色浮层统一使用 `uiColors().stage*` 语义 token（如 `stageSurface`、`stagePanel`、`stageBorder`、`stageText`、`stageAccentTint`），禁止在新增 UI 代码中硬编码 hex / `rgb()` / `rgba()` / `hsl()`。
- 例外：用户自选数据色（如 `src/models/subtitle.ts` 字幕预设色）和主题源本身。
- 新增样式优先使用 Tailwind 类名与刻度，减少内联 `style={{...}}`。
- 禁止在 DirectComposition 视频表面上方使用 `backdropFilter`（由 `ext/odvp-native/src/arch_guards.rs` 强制校验）。

## 4. 列表、标识与测试

- 可能超过小型有界集合的数据（目录、播放列表等）必须使用虚拟化 `<List>`，并提供稳定的 `keyExtractor={(item) => item.id}` 与 `estimatedItemSize`。
- `<Each>` 必须使用领域 `id` 作为 `key`，禁止使用数组索引或随机数。
- 交互控件使用语义角色（`role="button"`）与 `accessibilityLabel`；关键控件与列表提供稳定的 `testID`。
- 行为变更前先查 `.nsh/types/` 中的精确签名，不从 React / React Native / CSS 类比猜测。

## 5. 权限、存储与原生边界

- `nsh.json` 的 `capabilities.network.hosts` 列出允许访问的主机（NSH 0.12.0 必须为对象 `{ "hosts": [...] }`，不能使用 `allow`）。
- 所有持久化读写必须经过 `src/services/storageAdapter.ts`，禁止直接调用 `Storage.setItem` / `Storage.removeItem`（Windows `os error 5`）。
- `Window` 保持 `restoreBounds={false}`。
- 不在 UI 层直接调用原始 `fetch`；请求统一走 `src/services/graphService.ts` / `httpClient.ts`。
- 禁止残留 `console.log`；遵循 Rust 架构守卫测试（`ext/odvp-native/src/arch_guards.rs`）。

## 6. NSH 0.12.0 API 差异备忘

- `untracked()` 可用，`Signal.prototype.peek()` 不存在。
- `reduceMotion()` 尚未在 NSH 0.12.0 `.nsh/types` 中导出；`nsh-ui` 原生组件已内建 reduced-motion 行为。

## 7. 提交前检查清单

1. 状态与副作用归属清晰，无 `effect` 微任务写 `signal`。
2. 无新增硬编码 hex/rgba（数据色与 `theme.json` 除外）。
3. 长列表使用 `<List>` + `keyExtractor` + `estimatedItemSize`。
4. 关键控件有 `accessibilityLabel` 与 `testID`。
5. 单文件 ≤800 行，新文件含 GEB L3 文件头注释。
6. 运行并全部通过：
   ```powershell
   $env:CARGO_TARGET_DIR = "D:\.nsh\target"; nsh check; nsh test
   ```
