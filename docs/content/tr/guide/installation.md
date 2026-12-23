---
sidebarDepth: 2
---

# Kurulum ve Ayarlar

Bu bölüm `vitepress-mermaid-renderer` paketini kurar, `.vitepress` temasına
bağlar ve Mermaid diyagramlarının yerelleştirilmiş araç çubuğu kontrolleriyle
yüklendiğini doğrular.

## Paket yöneticisini seçin

Bu repoda Bun kullanın. Bun kullanmayan projeler için diğer paket yöneticileri
de gösterilmiştir.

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

Renderer 1.3, Vue 3 ile Mermaid 11, 12 ve 13 sürümlerini destekler. Örnekler
VitePress 1.6.4 ve Mermaid 12.4.1 ile çalışır. VitePress 2 alpha desteği
deneyseldir.

Mermaid 13’e geçerken ayrı `@mermaid-js/mermaid-zenuml` bağımlılığını kaldırın.
Bu eklentinin 1.0.1 sürümü yalnızca Mermaid 10–12 ile uyumludur. Mermaid 11 ve
12 kullanan projeler ZenUML için eklentiyi koruyabilir.

## Renderer'ı `.vitepress/theme` içine bağlayın

`.vitepress/theme/index.ts` dosyasını oluşturun veya düzenleyin. Aşağıdaki örnek
aktif VitePress locale değerini araç çubuğu i18n API’sine bağlar.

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

Renderer server-side rendering sırasında pasif kalır. VitePress tarayıcıda
hydrate olduktan sonra Mermaid bloklarına bağlanır ve aktif locale değiştiğinde
araç çubuğu güncellemeleri gönderir.

## Yerel önizlemeyi çalıştırın

```bash
bun run docs:dev
```

Önizleme sunucusunda `mermaid` olarak işaretlenen her kod bloğu yapılandırılmış
araç çubuğuyla render edilir. `/`, `/tr/` ve `/zh/` adreslerini ziyaret ederek
navigasyon, kenar çubuğu, arama etiketleri ve araç çubuğu metinlerinin aktif
dille eşleştiğini doğrulayın.

> `vitepress build` sırasında diyagramlar render edilmezse `.vitepress/cache` ve
> build çıktısını silip tekrar çalıştırın.
