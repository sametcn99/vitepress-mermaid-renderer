# 测试指南

本项目包含分层测试套件，为 VitePress Mermaid Renderer 插件提供回归保障。

## 命令

| 命令                    | 说明                                                 |
| ----------------------- | ---------------------------------------------------- |
| `bun run test`          | 以 headless 模式运行 Vitest unit 和 component 测试。 |
| `bun run test:watch`    | 在本地开发时以 watch 模式运行 Vitest。               |
| `bun run test:coverage` | 运行 Vitest 并输出 V8 coverage 报告。                |
| `bun run test:e2e`      | 构建测试项目并运行 Playwright smoke suite。          |
| `bun run typecheck`     | 检查 Vue 组件和 TypeScript 类型。                    |
| `bun run test:docs`     | 文档构建后检查 HTML 和 Markdown 响应。               |
| `bun run test:consumer` | 在独立项目中验证打包后的插件。                       |
| `bun run lint`          | 在整个 workspace 中运行 ESLint。                     |
| `bun run build`         | 生成可发布 bundle 和 `.d.ts` 输出。                  |

## 源码与测试对应关系

- `src/toolbar.ts` → `tests/toolbar.test.ts`
- `src/styleManager.ts` → `tests/styleManager.test.ts`
- `src/MermaidRenderer.ts` → `tests/MermaidRenderer.test.ts`
- `src/composables/useMermaidRenderer.ts` →
  `tests/composables/useMermaidRenderer.test.ts`
- `src/composables/useMermaidNavigation.ts` →
  `tests/composables/useMermaidNavigation.test.ts`
- `src/MermaidDiagram.vue` → `tests/components/MermaidDiagram.test.ts`
- `src/components/MermaidControls.vue` →
  `tests/components/MermaidControls.test.ts`
- `src/components/MermaidError.vue` → `tests/components/MermaidError.test.ts`

集成 VitePress 行为的端到端测试位于 `tests/e2e`。Locale
navigation 和 toolbar 测试会验证土耳其语 route 下翻译是否正确应用。

## 回归处理流程

1. 先用 unit test 复现问题。
2. 在相关 source 文件中完成修复。
3. 目标测试通过后运行 `bun run test`。
4. 检查受影响模块的 coverage 输出。
5. 使用 Playwright smoke suite 验证 VitePress 集成体验。
6. merge 前确保 lint 和 build 都通过。

## 新测试注意事项

- 使用 `vi.hoisted` 和 `vi.mock` mock `mermaid` 包，避免加载真实 renderer。
- 对 singleton 模块使用 `vi.resetModules()`，然后 dynamic import。
- 使用 `@vue/test-utils` 的 `mount` 和 host
  wrapper 组件暴露 composable 内部状态。
- 在 Playwright specs 中将 toolbar selector 限定到
  `.desktop-controls`，避免 strict-mode 冲突。

## 兼容性检查

先构建归档，再安装到临时项目中。参数依次指定包管理器、Mermaid、VitePress、
Vue 版本和安装场景。`standalone` 场景不安装 VitePress，单独验证最低 Vue 版本。

```sh
bun run smoke:prepare
bunx playwright install chromium firefox webkit
bun run test:install npm 11.0.0 1.6.4 3.5.48 fresh
bun run test:install npm 12.4.1 1.6.4 3.5.48 upgrade-1.2.3
bun run test:install npm 13.0.0 1.6.4 3.5.48 workspace
bun run test:install npm 11.17.2 none 3.0.0 standalone
bunx playwright test --workers=1
```

安装测试检查生成的 HTML、SVG 文本、浏览器异常和缩放按钮。可选的包管理器有
`npm`、`bun`、`pnpm`、`yarn1`、`yarn4` 和 `yarn-pnp`。将相应的命令放在
PATH 中，或用 `PM_CLI` 指定 JavaScript 入口文件。使用 Turbo 时，请设置
`TURBO_BIN` 或安装 Turbo CLI。`init` 场景从 `INIT_PROJECT`
复制 VitePress 初始项目。

行、语句和函数覆盖率下限为 90%，分支覆盖率下限为 85%。Playwright 在 Chromium、
Firefox 和 WebKit 上运行通用测试。Chromium 使用原生剪贴板，Firefox 和 WebKit
使用内存适配器。Chromium 还会运行 axe 检查、缩放还原后的像素比较、触摸模拟、
100 次客户端导航、延迟渲染，以及 30 种图表在两种主题下的三种格式导出测试。

手动预览工作流检查已有的公开 Vercel 地址。可选设备测试需要可信的自托管运行器，
标签为 `vmr-device` 和 `safari`、`ios` 或
`android`。请在端口 4444 启动 SafariDriver，
或在端口 4723 启动 Appium。移动设备需要对应的驱动和运行器环境变量
`DEVICE_UDID`。此工作流不会部署网站。
