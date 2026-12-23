# VitePress Mermaid Renderer

Transform static Mermaid diagrams into interactive visualizations in VitePress.
Enable smooth zooming, panning, fullscreen dialogs, and dynamic theme
adaptations.

_Stay up to date with new releases in the
[CHANGELOG](https://github.com/sametcn99/vitepress-mermaid-renderer/blob/main/CHANGELOG.md)._

## Quick start

In a Vue 3 / VitePress site, run `npm install vitepress-mermaid-renderer mermaid@13`.
Mermaid 11 and 12 remain supported. For ZenUML on those versions install
`@mermaid-js/mermaid-zenuml@1` as well. Mermaid 13 includes it.
Existing Mermaid 11 projects can keep ZenUML 0.2.3 when upgrading.

```ts
// .vitepress/theme/index.ts
import DefaultTheme from 'vitepress/theme';
import { createMermaidRenderer } from 'vitepress-mermaid-renderer';

export default {
  extends: DefaultTheme,
  enhanceApp() {
    createMermaidRenderer({ securityLevel: 'strict' });
  },
};
```

Use a fenced `mermaid` block in Markdown. For reactive themes, see the
[installation guide](https://vitepress-mermaid-renderer.vercel.app/guide/installation).
VitePress 1.6.4 is the stable target. VitePress 2 alpha is experimental.
The renderer injects its stylesheet automatically. The full stylesheet is
also available at `vitepress-mermaid-renderer/css`.
For an external stylesheet, serve the built CSS and load it before the app
with a link whose id is `vitepress-mermaid-renderer-styles`. That prevents
duplicate style injection. Mermaid itself can still generate inline styles.

## Key Features

- **Smooth Zooming:** Incrementally zoom in/out with reactive percentage
  readouts.
- **Intuitive Panning:** Drag to navigate and explore complex, multi-layered
  diagrams.
- **Single-Click Code Copy:** Extract raw Mermaid source code instantly.
- **Instant View Reset:** Restore zoom, pan, and transform coordinates to
  default in one click.
- **Flexible Fullscreen Modes:** Choose between native browser Fullscreen API or
  custom inline modal overlays.
- **Vibrant Adaptive Themes:** Smoothly matches Light/Dark mode transitions.
- **Static SVG Mode:** Render theme-aware diagrams without controls, navigation,
  fullscreen, or downloads.
- **High-Quality Downloads:** Export and download diagrams as SVG, PNG, or JPG.
- **Complete Customization:** Selectively toggle toolbar buttons per display
  mode (desktop, mobile, fullscreen).
- **Collapsible Toolbar:** Optionally collapse toolbar controls per diagram and
  per display mode.
- **i18n Support:** Easily localize all tooltips and states dynamically using
  VitePress locale data.

## Documentation & Examples

For full configuration guidelines, advanced security options, custom toolbar
settings, multilinguality (i18n) setups, and live sandbox demonstrations, please
visit official website:

**[vitepress-mermaid-renderer.vercel.app](https://vitepress-mermaid-renderer.vercel.app)**

---

## Contributing & Development

Please refer to
[CONTRIBUTING.md](https://github.com/sametcn99/vitepress-mermaid-renderer/blob/main/CONTRIBUTING.md)
for more details.

---

_If you found this project helpful, please consider giving it a star on
[GitHub](https://github.com/sametcn99/vitepress-mermaid-renderer)!_

## License

[MIT](LICENSE)
