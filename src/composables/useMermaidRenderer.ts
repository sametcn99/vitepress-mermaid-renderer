/**
 * @module useMermaidRenderer
 *
 * Vue 3 composable that handles the **Mermaid rendering lifecycle** for
 * a single diagram: library initialisation, diagram rendering with
 * retry support, SVG sizing adjustments, error handling, and config
 * hot-reloading.
 *
 * Consumed by `MermaidDiagram.vue` which pairs this composable with
 * {@link useMermaidNavigation} to create a fully interactive diagram.
 *
 * **Rendering pipeline:**
 * A global promise chain (`renderPipeline`) serialises all `mermaid.run()`
 * calls across every diagram instance on the page to prevent concurrent
 * Mermaid renders that can corrupt the global state.
 *
 * @example
 * ```ts
 * import { useMermaidRenderer } from "./composables/useMermaidRenderer";
 *
 * const { mounted, isRendered, renderError, renderMermaidDiagram, detectDiagramType }
 *   = useMermaidRenderer({ config: { theme: "dark" } });
 * ```
 *
 * @see {@link useMermaidNavigation} for the navigation counterpart.
 * @see {@link MermaidDiagram}    for the consuming component.
 */
import { ref, onMounted, onUnmounted, nextTick, type Ref } from 'vue';
import { mergeConfig, type MermaidConfig } from '../mergeConfig.js';

type Mermaid = (typeof import('mermaid'))['default'];

/** Only request the engine when a diagram actually enters the viewport. */
const loadEngine = async (): Promise<Mermaid> =>
  (await import('mermaid')).default;
/**
 * Global promise chain that serialises all `mermaid.run()` invocations
 * across every `useMermaidRenderer` instance on the page.
 *
 * Each call to {@link enqueueMermaidRender} appends a new task to this
 * chain. Because the chain always resolves (`.catch(() => {})` between
 * tasks), a failure in one diagram does not block subsequent ones.
 */
let renderPipeline: Promise<void> = Promise.resolve();
let externalDiagramRegistration: Promise<boolean> | null = null;

/**
 * Matches diagrams handled by the optional ZenUML plugin (`zenuml` prefix).
 */
const isZenUMLDiagram = (code: string): boolean =>
  /^zenuml\b/i.test(
    code
      .trimStart()
      .replace(/^---\r?\n[\s\S]*?\r?\n---\s*/, '')
      .replace(/^(?:%%[^\n]*\n\s*)*/, ''),
  );

/**
 * Registers optional Mermaid diagram plugins (currently ZenUML).
 *
 * The plugin stays external to this package's bundle and is imported
 * lazily — only when a `zenuml` diagram is actually rendered. When the
 * consumer has not installed `@mermaid-js/mermaid-zenuml`, the import
 * fails and resolves silently so all other diagram types keep working.
 */
const registerExternalDiagrams = (
  mermaid: Mermaid,
  code: string,
): Promise<boolean> => {
  if (!isZenUMLDiagram(code)) return Promise.resolve(true);
  // Mermaid 13 ships ZenUML. Respect plugins already installed by the host too.
  if (
    mermaid.getRegisteredDiagramsMetadata?.().some(({ id }) => id === 'zenuml')
  )
    return Promise.resolve(true);
  externalDiagramRegistration ??= (async () => {
    try {
      const { default: zenuml } =
        (await import('@mermaid-js/mermaid-zenuml')) as unknown as {
          default: Parameters<Mermaid['registerExternalDiagrams']>[0][number];
        };
      if (!zenuml) return false;
      await mermaid.registerExternalDiagrams([zenuml]);
      return true;
    } catch {
      // Let the engine try any plugins registered directly by the host.
      return false;
    }
  })();
  return externalDiagramRegistration;
};

/** Resets the cached external-diagram registration (test helper). */
export const resetExternalDiagramRegistration = (): void => {
  externalDiagramRegistration = null;
};

/** Reset the shared task queue in isolated tests only. */
export const resetRenderPipeline = (): void => {
  renderPipeline = Promise.resolve();
};

/**
 * Appends a rendering task to the global {@link renderPipeline} chain.
 *
 * This ensures that only one `mermaid.run()` call executes at any given
 * time, preventing the Mermaid library’s internal DOM ID counter from
 * producing duplicate ids when multiple diagrams initialise in parallel.
 *
 * @param task - An async function that performs a single diagram render.
 * @returns A promise that resolves (or rejects) when *this* task
 *   completes, regardless of earlier tasks’ outcomes.
 *
 * @example
 * ```ts
 * await enqueueMermaidRender(async () => {
 *   await mermaid.run({ nodes: [element] });
 * });
 * ```
 */
const enqueueMermaidRender = (task: () => Promise<void>): Promise<void> => {
  const nextTask = renderPipeline.catch(() => {}).then(() => task());
  renderPipeline = nextTask.catch(() => {});
  return nextTask;
};

/**
 * Reactive state exposed by the {@link useMermaidRenderer} composable.
 *
 * All values are Vue `Ref` objects that components can bind to in
 * templates for conditional rendering (e.g. showing a spinner while
 * `isRendered` is `false`, or displaying an error via `MermaidError`).
 */
export interface MermaidRendererState {
  /** `true` once the component is mounted in the DOM (client-side only). */
  mounted: Ref<boolean>;
  /** `true` after `mermaid.run()` completes — even if rendering failed. */
  isRendered: Ref<boolean>;
  /** `true` when the most recent render attempt threw an error. */
  renderError: Ref<boolean>;
  /** Human-readable error string from the last failed render. */
  renderErrorDetails: Ref<string>;
  /** Width / height of the rendered SVG before any user zoom is applied. */
  originalDiagramSize: Ref<{ width: number; height: number }>;
}

/**
 * Action callbacks exposed by the {@link useMermaidRenderer} composable.
 */
export interface MermaidRendererActions {
  /** Create a temporary SVG with text labels for PNG and JPEG. */
  rasterSource?: () => Promise<SVGElement>;
  /**
   * Renders a Mermaid diagram into the DOM element identified by `id`.
   *
   * @param id - The DOM id of the target container element.
   * @param code - Raw Mermaid source code to render.
   * @param retryCount - Current retry attempt (starts at 0).
   * @param maxRetries - Maximum retries before giving up.
   */
  renderMermaidDiagram: (
    id: string,
    code: string,
    retryCount?: number,
    maxRetries?: number,
  ) => Promise<void>;
  /**
   * Inspects the leading keyword of a Mermaid source string to determine
   * the diagram type (e.g. `"flowchart"`, `"sequence"`, `"gantt"`).
   *
   * @param code - Raw Mermaid source code.
   * @returns A lowercase diagram type identifier, or `"unknown"`.
   */
  detectDiagramType: (code: string) => string;
}

/**
 * Waits for the browser to complete its next repaint cycle by wrapping
 * `requestAnimationFrame` in a promise. Calling this twice in succession
 * gives the renderer a reliable signal that layout and paint have settled.
 *
 * @returns A promise that resolves after the next animation frame.
 */
const waitForPaint = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Vue 3 composable that handles the **Mermaid rendering lifecycle** for
 * a single diagram: library initialisation, diagram rendering with
 * retry support, SVG sizing adjustments, error handling, and config
 * hot-reloading.
 *
 * Consumed by `MermaidDiagram.vue` which pairs this composable with
 * {@link useMermaidNavigation} to create a fully interactive diagram.
 *
 * **Rendering pipeline:**
 * A global promise chain (`renderPipeline`) serialises all `mermaid.run()`
 * calls across every diagram instance on the page to prevent concurrent
 * Mermaid renders that can corrupt the global state.
 *
 * @example
 * ```ts
 * import { useMermaidRenderer } from "./composables/useMermaidRenderer";
 *
 * const { mounted, isRendered, renderError, renderMermaidDiagram, detectDiagramType }
 *   = useMermaidRenderer({ config: { theme: "dark" } });
 * ```
 *
 * @see {@link useMermaidNavigation} for the navigation counterpart.
 * @see {@link MermaidDiagram}    for the consuming component.
 */
export interface UseMermaidRendererOptions {
  /** Optional Mermaid configuration merged into the defaults. */
  config?: MermaidConfig;
  /** Invoked after the target is found but before Mermaid renders into it. */
  onBeforeRender?: (payload: {
    id: string;
    code: string;
  }) => void | Promise<void>;
  /**
   * Callback invoked after each render attempt (success or failure).
   * Used by `MermaidDiagram.vue` to emit the `renderComplete` event.
   */
  onRenderComplete?: (payload: {
    id: string;
    success: boolean;
    error?: unknown;
  }) => void;
}

/**
 * Creates reactive state and action callbacks for rendering a single
 * Mermaid diagram.
 *
 * The first render loads Mermaid and applies merged defaults.
 * Mounting registers a listener for the
 * `vitepress-mermaid:config-updated` custom event so that runtime
 * config changes (e.g. theme switch) automatically re-render the
 * diagram.
 *
 * @param options - Optional configuration and callbacks.
 * @returns A merged object of {@link MermaidRendererState} and
 *   {@link MermaidRendererActions}.
 *
 * @example
 * ```vue
 * <script setup>
 * import { useMermaidRenderer } from "./composables/useMermaidRenderer";
 *
 * const { mounted, isRendered, renderError, renderMermaidDiagram } =
 *   useMermaidRenderer({ config: { theme: "forest" } });
 * </script>
 * ```
 */
export function useMermaidRenderer(
  options: UseMermaidRendererOptions = {},
): MermaidRendererState & MermaidRendererActions {
  // State
  const mounted = ref(false);
  const isRendered = ref(false);
  const renderError = ref(false);
  const renderErrorDetails = ref('');
  const originalDiagramSize = ref({ width: 0, height: 0 });
  const lastRenderContext = ref<{ id: string; code: string } | null>(null);

  /** Handle for the component-scoped retry timeout, cleared on unmount. */
  let retryTimeoutHandle: ReturnType<typeof setTimeout> | null = null;

  /**
   * Sensible default Mermaid configuration used as the base layer.
   *
   * Consumer-provided options (via `options.config`) are recursively merged
   * on top of these defaults, and runtime config updates received
   * through the `vitepress-mermaid:config-updated` event are merged
   * last.
   *
   * Notable defaults:
   * - `startOnLoad: false` — rendering is controlled explicitly.
   * - `securityLevel: "strict"` — disallows inline HTML in diagrams
   *   by default to prevent XSS when rendering user-controlled or
   *   external Markdown content.  Set `securityLevel: "loose"` only
   *   if you trust all diagram sources and need advanced HTML features.
   * - `useMaxWidth: false` on most diagram types to enable natural
   *   sizing and user-controlled zooming.
   */
  const defaultConfig: MermaidConfig = {
    theme: 'default',
    securityLevel: 'strict',
    startOnLoad: false,
    flowchart: {
      useMaxWidth: false,
      htmlLabels: true,
    },
    swimlane: {
      useMaxWidth: false,
    },
    sequence: {
      diagramMarginX: 50,
      diagramMarginY: 10,
      actorMargin: 50,
      width: 150,
      height: 65,
      boxMargin: 10,
      boxTextMargin: 5,
      noteMargin: 10,
      messageMargin: 35,
      mirrorActors: true,
      bottomMarginAdj: 1,
      useMaxWidth: false,
      rightAngles: false,
      showSequenceNumbers: false,
    },
    gantt: {
      useMaxWidth: false,
      topPadding: 50,
      leftPadding: 50,
      rightPadding: 50,
      gridLineStartPadding: 35,
      barHeight: 50,
      barGap: 40,
      displayMode: 'compact',
      axisFormat: '%Y-%m-%d',
      topAxis: false,
      tickInterval: 'day',
      useWidth: 2048,
    },
    class: {
      arrowMarkerAbsolute: false,
      useMaxWidth: false,
    },
    journey: {
      useMaxWidth: false,
    },
    timeline: {
      useMaxWidth: false,
    },
    state: {
      useMaxWidth: false,
    },
    er: {
      useMaxWidth: false,
    },
    pie: {
      useMaxWidth: false,
    },
    quadrantChart: {
      useMaxWidth: false,
    },
    xyChart: {
      useMaxWidth: false,
    },
    requirement: {
      useMaxWidth: false,
    },
    architecture: {
      useMaxWidth: false,
    },
    mindmap: {
      useMaxWidth: false,
    },
    ishikawa: {
      useMaxWidth: false,
    },
    kanban: {
      useMaxWidth: false,
    },
    c4: {
      useMaxWidth: false,
      diagramMarginX: 20,
      diagramMarginY: 20,
    },
    gitGraph: {
      useMaxWidth: false,
      rotateCommitLabel: false,
      showBranches: true,
      showCommitLabel: true,
      mainBranchName: 'main',
    },
    sankey: {
      useMaxWidth: false,
    },
    packet: {
      useMaxWidth: false,
    },
    block: {
      useMaxWidth: false,
    },
    eventmodeling: {
      useMaxWidth: false,
    },
    treeView: {
      useMaxWidth: false,
    },
    radar: {
      useMaxWidth: false,
    },
    venn: {
      useMaxWidth: false,
    },
    'wardley-beta': {
      useMaxWidth: false,
    },
    cynefin: {
      useMaxWidth: false,
    },
    railroad: {
      useMaxWidth: false,
    },
  };

  let config = mergeConfig(defaultConfig, options.config ?? {});
  let disposed = false;

  // Keep dark edge text legible on its background. Explicit theme
  // variables always win and this default never leaks into lighter themes.
  const engineConfig = () =>
    config.theme === 'dark' && !config.themeVariables?.edgeLabelBackground
      ? mergeConfig(config, {
          themeVariables: { edgeLabelBackground: '#343434' },
        })
      : config;
  const svgLabelConfig = () =>
    mergeConfig(engineConfig(), {
      htmlLabels: false,
      flowchart: { htmlLabels: false },
    });

  /** Re-render HTML labels as SVG text without mutating the visible diagram. */
  const rasterSource = async (): Promise<SVGElement> => {
    const context = lastRenderContext.value;
    if (!context || disposed) throw new Error('Diagram unavailable');
    let svg: SVGElement | undefined;
    await enqueueMermaidRender(async () => {
      if (disposed) return;
      const mermaid = await loadEngine();
      if (disposed) return;
      const plain = svgLabelConfig();
      const sandbox = document.createElement('div');
      sandbox.style.cssText =
        'position:absolute;left:-100000px;visibility:hidden';
      document.body.appendChild(sandbox);
      try {
        mermaid.initialize(plain);
        const result = await mermaid.render(
          context.id + '-export',
          context.code,
          sandbox,
        );
        const root = new DOMParser().parseFromString(
          result.svg,
          'image/svg+xml',
        ).documentElement;
        if (root.localName !== 'svg') throw new Error('Invalid SVG');
        svg = root as unknown as SVGElement;
      } finally {
        sandbox.remove();
        mermaid.initialize(engineConfig());
      }
    });
    if (!svg) throw new Error('Failed to prepare SVG');
    return svg;
  };

  /**
   * Listener for the `vitepress-mermaid:config-updated` custom event.
   *
   * When the global Mermaid configuration is changed at runtime (e.g.
   * via `MermaidRenderer.setConfig()`), this handler re-initialises
   * the library and re-renders the current diagram so that the new
   * settings take effect immediately.
   *
   * @param event - The custom event carrying the updated config in `detail`.
   */
  const handleConfigUpdated = (event: Event) => {
    const customEvent = event as CustomEvent<MermaidConfig | undefined>;
    config = mergeConfig(config, customEvent.detail ?? {});

    const context = lastRenderContext.value;
    if (!context) return;

    isRendered.value = false;

    nextTick(() => {
      void renderMermaidDiagram(context.id, context.code);
    });
  };

  /**
   * Inspects the leading keyword(s) of a Mermaid source string to
   * determine the diagram type.
   *
   * The detected type is used to apply diagram-specific CSS classes
   * and SVG sizing adjustments (e.g. C4 and GitGraph diagrams are
   * forced to `width: 100%`).
   *
   * @param code - Raw Mermaid source code.
   * @returns A lowercase identifier such as `"flowchart"`, `"sequence"`,
   *   `"gantt"`, `"c4"`, `"gitgraph"`, or `"unknown"`.
   *
   * @example
   * ```ts
   * detectDiagramType("flowchart LR\n  A --> B"); // "flowchart"
   * detectDiagramType("gantt\n  title A Gantt");   // "gantt"
   * detectDiagramType("pie title Pets");            // "unknown"
   * ```
   */
  const detectDiagramType = (code: string): string => {
    const trimmedCode = code.trim().toLowerCase();

    if (
      trimmedCode.startsWith('c4context') ||
      trimmedCode.startsWith('c4container') ||
      trimmedCode.startsWith('c4component') ||
      trimmedCode.startsWith('c4dynamic') ||
      trimmedCode.startsWith('c4deployment')
    ) {
      return 'c4';
    }

    if (
      trimmedCode.startsWith('gitgraph') ||
      trimmedCode.includes('gitgraph:')
    ) {
      return 'gitgraph';
    }

    if (
      trimmedCode.startsWith('flowchart') ||
      trimmedCode.startsWith('graph')
    ) {
      return 'flowchart';
    }

    if (
      trimmedCode.startsWith('sequencediagram') ||
      trimmedCode.startsWith('sequenceDiagram')
    ) {
      return 'sequence';
    }

    if (trimmedCode.startsWith('gantt')) {
      return 'gantt';
    }

    return 'unknown';
  };

  /**
   * Renders a Mermaid diagram into the DOM element identified by `id`.
   *
   * The function includes a retry mechanism with exponential backoff
   * to accommodate elements that may not be present in the DOM
   * immediately (e.g. during async component mounting or hydration).
   *
   * **Post-render adjustments** for C4 and GitGraph diagrams:
   * - SVG `width` / `height` attributes are removed.
   * - `viewBox` and `preserveAspectRatio` are added for responsive sizing.
   * - A reflow is forced to ensure correct layout.
   *
   * On failure, a production-environment retry is attempted once after
   * 1 second. The error state is stored in the reactive refs
   * (`renderError`, `renderErrorDetails`) and the
   * `onRenderComplete` callback is invoked.
   *
   * @param id - The DOM id of the container element.
   * @param code - Raw Mermaid source code.
   * @param retryCount - Current retry iteration (default `0`).
   * @param maxRetries - Maximum retries before giving up (default `3`).
   */
  const renderMermaidDiagram = async (
    id: string,
    code: string,
    retryCount = 0,
    maxRetries = 3,
  ): Promise<void> => {
    try {
      if (disposed) return;
      const element = document.getElementById(id);
      if (!element) {
        console.warn(
          `[Mermaid] Diagram container element not found, attempt ${retryCount + 1}/${maxRetries + 1}`,
        );
        if (retryCount < maxRetries) {
          // Add a progressive delay before retrying
          const delay = 100 * Math.pow(2, retryCount);
          await new Promise((resolve) => setTimeout(resolve, delay));
          return renderMermaidDiagram(id, code, retryCount + 1, maxRetries);
        }
        throw new Error('Failed to find diagram container element');
      }

      lastRenderContext.value = { id, code };
      const beforeRender = options.onBeforeRender?.({ id, code });
      if (beforeRender) {
        await beforeRender;
      }

      if (disposed) return;
      renderError.value = false;
      renderErrorDetails.value = '';
      isRendered.value = false;
      element.classList.add('mermaid-rendering');

      await enqueueMermaidRender(async () => {
        let pluginAvailable = true;
        try {
          if (disposed || !element.isConnected) return;
          const mermaid = await loadEngine();
          if (disposed) return;
          mermaid.initialize(engineConfig());
          pluginAvailable = await registerExternalDiagrams(mermaid, code);
          if (disposed) return;
          const run = () => {
            element.textContent = code;
            element.removeAttribute('data-processed');
            return mermaid.run({ nodes: [element], suppressErrors: false });
          };
          await run();

          // Early Mermaid 11 can leave empty, measured HTML labels after
          // sanitization. Retry once with SVG text inside the same queue slot.
          if (
            !disposed &&
            element.isConnected &&
            Array.from(
              element.querySelectorAll('.node .label foreignObject'),
            ).some(
              (label) =>
                !label.hasChildNodes() &&
                Number(label.getAttribute('width')) > 0 &&
                Number(label.getAttribute('height')) > 0,
            )
          ) {
            try {
              mermaid.initialize(svgLabelConfig());
              await run();
            } finally {
              mermaid.initialize(engineConfig());
            }
          }

          // Wait for the browser to paint the SVG before measuring sizes.
          await waitForPaint();

          if (disposed || !element.isConnected) return;
          // Store original diagram size and apply container size adjustments
          if (element.firstElementChild) {
            const svgElement = element.querySelector('svg');
            if (svgElement) {
              // Mermaid 13 can emit an unnamed image. Keep author-supplied
              // names and reuse the host's label only when one is missing.
              if (
                svgElement.matches('[role="img"]') &&
                !svgElement.getAttribute('aria-label')?.trim() &&
                !svgElement.getAttribute('aria-labelledby')?.trim() &&
                !svgElement.querySelector(':scope > title')?.textContent?.trim()
              ) {
                const label = element
                  .closest('[aria-label]')
                  ?.getAttribute('aria-label');
                if (label) svgElement.setAttribute('aria-label', label);
              }

              // Wait for SVG layout to settle before reading dimensions.
              await waitForPaint();

              if (disposed || !element.isConnected) return;
              // Get the container dimensions
              const containerElement = element.closest('.diagram-wrapper');
              if (containerElement) {
                // Apply container-based sizing for C4 and GitGraph diagrams
                const diagramType = detectDiagramType(code);

                // Add diagram type class to the element for CSS targeting
                element.classList.add(`mermaid-${diagramType}`);

                if (diagramType === 'c4' || diagramType === 'gitgraph') {
                  // For C4 and GitGraph, ensure they use the full container width
                  svgElement.style.width = '100%';
                  svgElement.style.height = 'auto';
                  svgElement.style.maxWidth = '100%';
                  svgElement.style.display = 'block';

                  // Remove any fixed width/height attributes that might constrain the diagram
                  svgElement.removeAttribute('width');
                  svgElement.removeAttribute('height');

                  // Set viewBox to maintain aspect ratio if not already set
                  if (!svgElement.getAttribute('viewBox')) {
                    try {
                      const bbox = svgElement.getBBox();
                      if (bbox.width && bbox.height) {
                        svgElement.setAttribute(
                          'viewBox',
                          `0 0 ${bbox.width} ${bbox.height}`,
                        );
                        svgElement.setAttribute(
                          'preserveAspectRatio',
                          'xMidYMid meet',
                        );
                      }
                    } catch (error) {
                      console.warn('Could not set viewBox for diagram:', error);
                    }
                  }
                }
              }

              originalDiagramSize.value = {
                width: svgElement.getBoundingClientRect().width,
                height: svgElement.getBoundingClientRect().height,
              };
            }
          }

          isRendered.value = true;
          renderError.value = false;

          // Emit an event when rendering is complete
          options.onRenderComplete?.({ id, success: true });
        } catch (error) {
          if (disposed) return;
          console.error('Failed to render mermaid diagram:', error);
          renderError.value = true;
          renderErrorDetails.value =
            error instanceof Error
              ? error.toString()
              : 'Unknown error rendering diagram';

          if (!pluginAvailable) {
            renderErrorDetails.value +=
              ' · Mermaid 11/12 requires @mermaid-js/mermaid-zenuml.';
          }
          // Still mark as rendered to display the error message
          isRendered.value = true;

          // Emit error event
          options.onRenderComplete?.({ id, success: false, error });

          if (
            pluginAvailable &&
            typeof window !== 'undefined' &&
            retryCount === 0
          ) {
            if (retryTimeoutHandle) clearTimeout(retryTimeoutHandle);
            retryTimeoutHandle = setTimeout(() => {
              retryTimeoutHandle = null;
              void renderMermaidDiagram(id, code, retryCount + 1, maxRetries);
            }, 1000);
          }
        } finally {
          element.classList.remove('mermaid-rendering');
        }
      });
    } catch (error) {
      console.error('Error in diagram initialization:', error);
      renderError.value = true;
      renderErrorDetails.value =
        error instanceof Error
          ? error.toString()
          : 'Unknown error initializing component';

      // Emit error event
      options.onRenderComplete?.({ id, success: false, error });
    }
  };

  // Defer engine loading until the first render.
  onMounted(() => {
    // Set mounted to true only in client environment
    mounted.value = true;

    document.addEventListener(
      'vitepress-mermaid:config-updated',
      handleConfigUpdated,
    );
  });

  onUnmounted(() => {
    disposed = true;
    mounted.value = false;
    if (retryTimeoutHandle) {
      clearTimeout(retryTimeoutHandle);
      retryTimeoutHandle = null;
    }
    document.removeEventListener(
      'vitepress-mermaid:config-updated',
      handleConfigUpdated,
    );
  });

  return {
    // State
    mounted,
    isRendered,
    renderError,
    renderErrorDetails,
    originalDiagramSize,

    // Actions
    rasterSource,
    renderMermaidDiagram,
    detectDiagramType,
  };
}
