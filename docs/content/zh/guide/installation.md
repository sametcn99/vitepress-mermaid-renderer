---
sidebarDepth: 2
---

# 安装与设置

本章会安装 `vitepress-mermaid-renderer`，将它接入 `.vitepress`
主题，并确认 Mermaid 图表可以使用本地化工具栏控件。

## 选择包管理器

此仓库使用 Bun。不使用 Bun 的项目也可以参考其他包管理器命令。

::: code-group

```bash [bun]
bun add vitepress-mermaid-renderer@^1.3.0 mermaid@12
```

```bash [npm]
npm install vitepress-mermaid-renderer@^1.3.0 mermaid@12
```

```bash [yarn]
yarn add vitepress-mermaid-renderer@^1.3.0 mermaid@12
```

```bash [pnpm]
pnpm add vitepress-mermaid-renderer@^1.3.0 mermaid@12
```

:::

Renderer 1.3 支持 Vue 3 和 Mermaid 11、12、13。示例使用 VitePress
1.6.4 和 Mermaid 12.4.1。对 VitePress 2 alpha 的支持仍在实验中。

升级至 Mermaid 13 时，请移除单独安装的 `@mermaid-js/mermaid-zenuml`
依赖。该插件的 1.0.1 版本只支持 Mermaid 10–12。使用 Mermaid
11 或 12 的项目可以保留该插件来渲染 ZenUML。

## 在 `.vitepress/theme` 中接入 renderer

创建或编辑 `.vitepress/theme/index.ts`。下面的示例会把当前 VitePress
locale 接入工具栏 i18n API。

```typescript
import { h, defineComponent, onMounted, watch } from 'vue';
import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import { useData } from 'vitepress';
import { createMermaidRenderer } from 'vitepress-mermaid-renderer';

const toolbarLocales = {
  tr: {
    tooltips: {
      zoomIn: 'Yakınlaştır',
      zoomOut: 'Uzaklaştır',
      resetView: 'Görünümü sıfırla',
      copyCode: 'Kodu kopyala',
      copyCodeCopied: 'Kopyalandı',
      download: 'Diyagramı indir',
      toggleFullscreen: 'Tam ekranı aç/kapa',
    },
  },
  zh: {
    tooltips: {
      zoomIn: '放大',
      zoomOut: '缩小',
      resetView: '重置视图',
      copyCode: '复制代码',
      copyCodeCopied: '已复制',
      download: '下载图表',
      toggleFullscreen: '切换全屏',
    },
  },
};

export default {
  extends: DefaultTheme,
  Layout: defineComponent({
    setup() {
      const { isDark, localeIndex } = useData();

      const initMermaid = () => {
        const mermaidRenderer = createMermaidRenderer({
          theme: isDark.value ? 'dark' : 'forest',
        });

        mermaidRenderer.setToolbar({
          showLanguageLabel: false,
          downloadFormat: 'svg',
          fullscreenMode: 'browser',
          desktop: {
            copyCode: 'enabled',
            toggleFullscreen: 'enabled',
            resetView: 'enabled',
            zoomOut: 'enabled',
            zoomIn: 'enabled',
            zoomLevel: 'enabled',
            download: 'enabled',
          },
          fullscreen: {
            copyCode: 'disabled',
            toggleFullscreen: 'enabled',
            resetView: 'disabled',
            zoomLevel: 'disabled',
            download: 'enabled',
          },
          i18n: {
            localeIndex: localeIndex.value,
            locales: toolbarLocales,
          },
        });
      };

      onMounted(initMermaid);
      watch([isDark, localeIndex], initMermaid, { flush: 'post' });
      return () => h(DefaultTheme.Layout);
    },
  }),
} satisfies Theme;
```

Renderer 在服务端渲染期间保持空操作。VitePress 在浏览器中完成 hydration 后，它会接管 Mermaid 代码块，并在当前 locale 改变时发送工具栏更新。

## 运行本地预览

```bash
bun run docs:dev
```

预览服务器中，所有标记为 `mermaid` 的代码块都会使用配置好的工具栏渲染。访问
`/`、`/tr/` 和 `/zh/`，确认导航、侧边栏、搜索标签和工具栏文本都匹配当前语言。

> 如果 `vitepress build` 时图表无法渲染，请删除 `.vitepress/cache`
> 和构建输出后重新运行。
