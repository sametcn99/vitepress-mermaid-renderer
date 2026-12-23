import './diagram-layout.css';
import { h, defineComponent, onMounted, watch } from 'vue';
import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import { useData } from 'vitepress';
import { createMermaidRenderer } from '../../../src/index';

const toolbarTooltipsByLocale = {
  tr: {
    diagramLabel: 'Etkileşimli Mermaid diyagramı',
    loading: 'Diyagram yükleniyor…',
    loaded: 'Diyagram yüklendi',
    copyFailed: 'Kod kopyalanamadı.',
    downloadFailed: 'İndirme başarısız oldu. SVG biçimini deneyin.',
    closeDialog: 'Kapat',
    renderErrorText: 'Diyagram oluşturulamadı',
    toggleErrorDetailsText: 'Ayrıntıları göster',
    toggleErrorDetailsHideText: 'Ayrıntıları gizle',
    toggleToolbarExpand: 'Araç çubuğunu aç',
    toggleToolbarCollapse: 'Araç çubuğunu katla',
    zoomIn: 'Yakınlaştır',
    zoomOut: 'Uzaklaştır',
    resetView: 'Görünümü sıfırla',
    copyCode: 'Kodu kopyala',
    copyCodeCopied: 'Kopyalandı',
    download: 'Diyagramı indir',
    toggleFullscreen: 'Tam ekranı aç/kapa',
  },
  zh: {
    diagramLabel: '交互式 Mermaid 图表',
    loading: '正在加载图表…',
    loaded: '图表已加载',
    copyFailed: '复制失败。',
    downloadFailed: '下载失败，请尝试 SVG。',
    closeDialog: '关闭',
    renderErrorText: '图表渲染失败',
    toggleErrorDetailsText: '显示详情',
    toggleErrorDetailsHideText: '隐藏详情',
    toggleToolbarExpand: '展开工具栏',
    toggleToolbarCollapse: '折叠工具栏',
    zoomIn: '放大',
    zoomOut: '缩小',
    resetView: '重置视图',
    copyCode: '复制代码',
    copyCodeCopied: '已复制',
    download: '下载图表',
    toggleFullscreen: '切换全屏',
  },
} as const;

const toolbarLocales = Object.fromEntries(
  Object.entries(toolbarTooltipsByLocale).map(([locale, tooltips]) => [
    locale,
    { tooltips },
  ]),
);

export default {
  extends: DefaultTheme,
  Layout: defineComponent({
    setup() {
      const { isDark, localeIndex } = useData();

      /** Applies the active VitePress theme and locale to Mermaid diagrams. */
      const initMermaid = () => {
        const mermaidRenderer = createMermaidRenderer({
          theme: isDark.value ? 'dark' : 'forest',
          startOnLoad: false,
          securityLevel: 'strict',
        });
        mermaidRenderer.setToolbar({
          showLanguageLabel: false,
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
          downloadFormat: 'svg',
          fullscreenMode: 'browser',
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
