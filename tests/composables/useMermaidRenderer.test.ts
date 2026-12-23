import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import {
  resetExternalDiagramRegistration,
  useMermaidRenderer,
} from '../../src/composables/useMermaidRenderer';

const mermaidMocks = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(),
  run: vi.fn(),
  registerExternalDiagrams: vi.fn(),
  getRegisteredDiagramsMetadata: vi.fn(() => [] as { id: string }[]),
}));

vi.mock('mermaid', () => ({
  default: {
    initialize: mermaidMocks.initialize,
    getRegisteredDiagramsMetadata: mermaidMocks.getRegisteredDiagramsMetadata,
    render: mermaidMocks.render,
    run: mermaidMocks.run,
    registerExternalDiagrams: mermaidMocks.registerExternalDiagrams,
  },
}));

vi.mock('@mermaid-js/mermaid-zenuml', () => ({
  default: { id: 'zenuml' },
}));

interface HostExpose {
  detectDiagramType: (code: string) => string;
  renderMermaidDiagram: (
    id: string,
    code: string,
    retryCount?: number,
    maxRetries?: number,
  ) => Promise<void>;
  state: ReturnType<typeof useMermaidRenderer>;
}

/**
 * Mounts a tiny host component that exercises the composable inside a real
 * Vue lifecycle so that onMounted / onUnmounted hooks fire as in production.
 */
const mountHost = (
  options: Parameters<typeof useMermaidRenderer>[0] = {},
  diagramId = 'mermaid-host',
) => {
  const Host = defineComponent({
    setup(_, { expose }) {
      const state = useMermaidRenderer(options);
      expose({
        state,
        detectDiagramType: state.detectDiagramType,
        renderMermaidDiagram: state.renderMermaidDiagram,
      });
      return () =>
        h('div', { class: 'mermaid-host' }, [
          h('div', { id: diagramId, class: 'mermaid' }, ''),
        ]);
    },
  });
  return mount(Host, { attachTo: document.body });
};

describe('useMermaidRenderer', () => {
  beforeEach(() => {
    resetExternalDiagramRegistration();
    mermaidMocks.initialize.mockReset();
    mermaidMocks.run.mockReset();
    mermaidMocks.registerExternalDiagrams.mockReset();
    mermaidMocks.registerExternalDiagrams.mockResolvedValue(undefined);
    mermaidMocks.run.mockImplementation(
      async ({ nodes }: { nodes: Element[] }) => {
        const [element] = nodes;
        element.innerHTML = '<svg viewBox="0 0 100 50"></svg>';
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it.each([
    ['', 42, 2],
    ['Label', 42, 1],
    ['', 0, 1],
  ] as const)(
    'recovers stripped HTML labels (%s, width %i) without relaxing security',
    async (content, width, count) => {
      const wrapper = mountHost({
        config: { htmlLabels: true, securityLevel: 'strict' },
      });
      mermaidMocks.run.mockImplementationOnce(({ nodes }) => {
        nodes[0].innerHTML =
          '<svg><g class="node"><g class="label"><foreignObject width="' +
          width +
          '" height="20">' +
          content +
          '</foreignObject></g></g></svg>';
        nodes[0].setAttribute('data-processed', 'true');
      });
      const host = wrapper.vm as unknown as HostExpose;
      await host.renderMermaidDiagram('mermaid-host', 'flowchart LR; A-->B');
      expect(mermaidMocks.run).toHaveBeenCalledTimes(count);
      if (count === 2) {
        expect(mermaidMocks.initialize.mock.calls[1][0]).toMatchObject({
          htmlLabels: false,
          securityLevel: 'strict',
          flowchart: { htmlLabels: false },
        });
        expect(
          document
            .getElementById('mermaid-host')
            ?.hasAttribute('data-processed'),
        ).toBe(false);
      }
      expect(mermaidMocks.initialize).toHaveBeenLastCalledWith(
        expect.objectContaining({ htmlLabels: true, securityLevel: 'strict' }),
      );
      wrapper.unmount();
    },
  );

  it.each([
    ['<svg role="img"></svg>', 'Order flow'],
    ['<svg role="img" aria-label="Checkout"></svg>', 'Checkout'],
    ['<svg role="img"><title>Order status</title></svg>', null],
    ['<svg role="img" aria-labelledby="heading"></svg>', null],
    ['<svg role="presentation"></svg>', null],
  ])('only names unlabelled SVG images (%s)', async (markup, expected) => {
    const wrapper = mountHost();
    const host = wrapper.vm as unknown as HostExpose;
    const element = document.getElementById('mermaid-host')!;
    element.setAttribute('aria-label', 'Order flow');
    mermaidMocks.run.mockImplementationOnce(() => {
      element.innerHTML = markup;
    });
    await host.renderMermaidDiagram('mermaid-host', 'flowchart LR; A-->B');
    expect(element.querySelector('svg')?.getAttribute('aria-label')).toBe(
      expected,
    );
    wrapper.unmount();
  });

  describe('detectDiagramType', () => {
    it.each([
      ['flowchart LR\nA-->B', 'flowchart'],
      ['graph TD; A-->B', 'flowchart'],
      ['sequenceDiagram\n A->>B: hi', 'sequence'],
      ['gantt\n  title sample', 'gantt'],
      ['C4Context\n  title C4', 'c4'],
      ['C4Container\n  title', 'c4'],
      ['gitGraph:\n  commit', 'gitgraph'],
      ['gitGraph\n  commit', 'gitgraph'],
      ['pie title Pets\n  Dogs : 1', 'unknown'],
      ['', 'unknown'],
    ])('classifies %j as %s', (code, expected) => {
      const wrapper = mountHost();
      const expose = wrapper.vm as unknown as HostExpose;
      expect(expose.detectDiagramType(code)).toBe(expected);
      wrapper.unmount();
    });
  });

  it('defers mermaid.initialize until the first render and merges defaults with user config', async () => {
    const wrapper = mountHost({ config: { theme: 'dark' } });
    await nextTick();

    expect(mermaidMocks.initialize).not.toHaveBeenCalled();
    await (wrapper.vm as unknown as HostExpose).renderMermaidDiagram(
      'mermaid-host',
      'graph LR;A-->B',
    );
    expect(mermaidMocks.initialize).toHaveBeenCalledTimes(1);
    const arg = mermaidMocks.initialize.mock.calls[0]![0];
    expect(arg.theme).toBe('dark');
    expect(arg.startOnLoad).toBe(false);
    expect(arg.securityLevel).toBe('strict');
    wrapper.unmount();
  });

  it('defines natural sizing defaults for every supported diagram type', async () => {
    const wrapper = mountHost();
    await nextTick();

    await (wrapper.vm as unknown as HostExpose).renderMermaidDiagram(
      'mermaid-host',
      'graph LR;A-->B',
    );
    const config = mermaidMocks.initialize.mock.calls[0]![0];
    const diagramConfigKeys = [
      'flowchart',
      'swimlane',
      'sequence',
      'gantt',
      'journey',
      'timeline',
      'class',
      'state',
      'er',
      'pie',
      'quadrantChart',
      'xyChart',
      'requirement',
      'architecture',
      'mindmap',
      'ishikawa',
      'kanban',
      'gitGraph',
      'c4',
      'sankey',
      'packet',
      'block',
      'eventmodeling',
      'treeView',
      'radar',
      'venn',
      'wardley-beta',
      'cynefin',
      'railroad',
    ];

    for (const key of diagramConfigKeys) {
      expect(config[key]).toMatchObject({ useMaxWidth: false });
    }
    wrapper.unmount();
  });

  it('renders the diagram successfully and invokes onRenderComplete with success=true', async () => {
    const onRenderComplete = vi.fn();
    const wrapper = mountHost({ onRenderComplete }, 'mermaid-success');
    const expose = wrapper.vm as unknown as HostExpose;

    await expose.renderMermaidDiagram('mermaid-success', 'flowchart LR\nA-->B');

    expect(mermaidMocks.run).toHaveBeenCalledTimes(1);
    expect(onRenderComplete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'mermaid-success', success: true }),
    );
    expect(expose.state.isRendered.value).toBe(true);
    expect(expose.state.renderError.value).toBe(false);
    wrapper.unmount();
  });

  it('retries with exponential backoff when the target element is missing then succeeds', async () => {
    vi.useFakeTimers();
    const onRenderComplete = vi.fn();
    const wrapper = mountHost({ onRenderComplete }, 'mermaid-existing');
    const expose = wrapper.vm as unknown as HostExpose;

    const renderPromise = expose.renderMermaidDiagram(
      'missing-element-id',
      'flowchart LR\nA-->B',
      0,
      2,
    );

    // First retry delay = 100, second = 200, third throws
    await vi.advanceTimersByTimeAsync(100);
    await vi.advanceTimersByTimeAsync(200);
    await vi.advanceTimersByTimeAsync(400);
    await renderPromise;

    expect(expose.state.renderError.value).toBe(true);
    expect(expose.state.renderErrorDetails.value).toContain(
      'Failed to find diagram container element',
    );
    expect(onRenderComplete).toHaveBeenCalledWith(
      expect.objectContaining({ success: false }),
    );
    wrapper.unmount();
  });

  it('captures rendering failures and exposes them through reactive refs', async () => {
    const onRenderComplete = vi.fn();
    mermaidMocks.run.mockRejectedValueOnce(new Error('boom'));
    const wrapper = mountHost({ onRenderComplete }, 'mermaid-failure');
    const expose = wrapper.vm as unknown as HostExpose;

    await expose.renderMermaidDiagram('mermaid-failure', 'flowchart LR\nA-->B');

    expect(expose.state.renderError.value).toBe(true);
    expect(expose.state.renderErrorDetails.value).toContain('boom');
    expect(expose.state.isRendered.value).toBe(true);
    expect(onRenderComplete).toHaveBeenCalledWith(
      expect.objectContaining({ success: false }),
    );
    wrapper.unmount();
  });

  it('re-initialises mermaid and re-renders on vitepress-mermaid:config-updated event', async () => {
    const wrapper = mountHost(
      { config: { theme: 'default' } },
      'mermaid-update',
    );
    const expose = wrapper.vm as unknown as HostExpose;

    await expose.renderMermaidDiagram('mermaid-update', 'flowchart LR\nA-->B');
    const initialInitCount = mermaidMocks.initialize.mock.calls.length;
    const initialRunCount = mermaidMocks.run.mock.calls.length;

    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:config-updated', {
        detail: { theme: 'forest' },
      }),
    );
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect(mermaidMocks.initialize.mock.calls.length).toBeGreaterThan(
      initialInitCount,
    );
    const initializeCalls = mermaidMocks.initialize.mock.calls;
    const lastInit = initializeCalls[initializeCalls.length - 1]![0];
    expect(lastInit.theme).toBe('forest');
    expect(mermaidMocks.run.mock.calls.length).toBeGreaterThan(initialRunCount);
    wrapper.unmount();
  });

  it('removes the config-updated listener on unmount', async () => {
    const wrapper = mountHost({}, 'mermaid-cleanup');
    const expose = wrapper.vm as unknown as HostExpose;
    await expose.renderMermaidDiagram('mermaid-cleanup', 'flowchart LR\nA-->B');
    // Allow any pending requestAnimationFrame callbacks to flush
    await new Promise((resolve) => setTimeout(resolve, 50));
    const beforeUnmount = mermaidMocks.initialize.mock.calls.length;

    wrapper.unmount();

    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:config-updated', {
        detail: { theme: 'neutral' },
      }),
    );
    await nextTick();

    expect(mermaidMocks.initialize.mock.calls.length).toBe(beforeUnmount);
  });

  it('serialises concurrent renders through the shared pipeline', async () => {
    const order: string[] = [];
    mermaidMocks.run.mockImplementation(
      async ({ nodes }: { nodes: Element[] }) => {
        const [element] = nodes;
        order.push(element.id + ':start');
        await new Promise((resolve) => setTimeout(resolve, 5));
        order.push(element.id + ':end');
        element.innerHTML = '<svg></svg>';
      },
    );
    const wrapper = mountHost({}, 'diagram-a');
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="diagram-b" class="mermaid"></div>',
    );
    const expose = wrapper.vm as unknown as HostExpose;

    await Promise.all([
      expose.renderMermaidDiagram('diagram-a', 'flowchart LR\nA-->B'),
      expose.renderMermaidDiagram('diagram-b', 'flowchart LR\nC-->D'),
    ]);

    // Each render must finish before the next starts (no interleaving).
    expect(order).toEqual([
      'diagram-a:start',
      'diagram-a:end',
      'diagram-b:start',
      'diagram-b:end',
    ]);
    wrapper.unmount();
  });

  it('skips the optional external-diagram import for non-zenuml diagrams', async () => {
    const wrapper = mountHost({}, 'mermaid-no-zenuml');
    const expose = wrapper.vm as unknown as HostExpose;

    await expose.renderMermaidDiagram(
      'mermaid-no-zenuml',
      'flowchart LR\nA-->B',
    );

    expect(mermaidMocks.registerExternalDiagrams).not.toHaveBeenCalled();
    expect(mermaidMocks.run).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('registers the ZenUML plugin only for zenuml diagrams', async () => {
    const wrapper = mountHost({}, 'mermaid-zenuml');
    const expose = wrapper.vm as unknown as HostExpose;

    await expose.renderMermaidDiagram(
      'mermaid-zenuml',
      'zenuml\nCustomer->Service: Place order',
    );

    expect(mermaidMocks.registerExternalDiagrams).toHaveBeenCalledTimes(1);
    expect(
      mermaidMocks.registerExternalDiagrams.mock.calls[0]![0],
    ).toMatchObject([{ id: 'zenuml' }]);
    expect(mermaidMocks.run).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('still renders when the optional plugin registration fails', async () => {
    const onRenderComplete = vi.fn();
    mermaidMocks.registerExternalDiagrams.mockRejectedValueOnce(
      new Error('missing optional plugin'),
    );
    const wrapper = mountHost({ onRenderComplete }, 'mermaid-optional-fail');
    const expose = wrapper.vm as unknown as HostExpose;

    await expose.renderMermaidDiagram(
      'mermaid-optional-fail',
      'zenuml\nCustomer->Service: Place order',
    );

    expect(mermaidMocks.run).toHaveBeenCalledTimes(1);
    expect(onRenderComplete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'mermaid-optional-fail', success: true }),
    );
    wrapper.unmount();
  });

  it('uses built-in ZenUML without registering a second renderer', async () => {
    mermaidMocks.getRegisteredDiagramsMetadata.mockReturnValueOnce([
      { id: 'zenuml' },
    ]);
    const wrapper = mountHost();
    const expose = wrapper.vm as unknown as HostExpose;
    await expose.renderMermaidDiagram(
      'mermaid-host',
      '---\ntitle: Test\n---\n%% Comment\nzenuml\nA->B: order',
    );
    expect(mermaidMocks.getRegisteredDiagramsMetadata).toHaveBeenCalled();
    expect(mermaidMocks.registerExternalDiagrams).not.toHaveBeenCalled();
    expect(mermaidMocks.run).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('drops queued work when a component is removed before loading the engine', async () => {
    const onRenderComplete = vi.fn();
    const wrapper = mountHost({ onRenderComplete });
    const expose = wrapper.vm as unknown as HostExpose;
    const pending = expose.renderMermaidDiagram(
      'mermaid-host',
      'graph LR\n A-->B',
    );
    wrapper.unmount();
    await pending;
    expect(mermaidMocks.run).not.toHaveBeenCalled();
    expect(onRenderComplete).not.toHaveBeenCalled();
  });

  it('isolates the raster render and restores the engine after invalid SVG', async () => {
    const wrapper = mountHost({ config: { theme: 'forest' } });
    const api = (wrapper.vm as unknown as HostExpose).state;
    await expect(api.rasterSource!()).rejects.toThrow('unavailable');
    await api.renderMermaidDiagram('mermaid-host', 'flowchart LR\n A-->B');
    const count = document.body.children.length;
    mermaidMocks.render.mockResolvedValueOnce({
      svg: '<svg xmlns="http://www.w3.org/2000/svg"><text>Ready</text></svg>',
    });
    expect((await api.rasterSource!()).textContent).toContain('Ready');
    expect(mermaidMocks.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ htmlLabels: false }),
    );
    mermaidMocks.render.mockResolvedValueOnce({ svg: '<broken/>' });
    await expect(api.rasterSource!()).rejects.toThrow('Invalid SVG');
    expect(document.body.children).toHaveLength(count);
    expect(mermaidMocks.initialize).toHaveBeenLastCalledWith(
      expect.objectContaining({ theme: 'forest' }),
    );
    wrapper.unmount();
  });
  it.each(['gitGraph', 'C4Context'])(
    'sets a responsive viewBox on %s',
    async (code) => {
      const wrapper = mountHost();
      wrapper.element.classList.add('diagram-wrapper');
      mermaidMocks.run.mockImplementationOnce(async ({ nodes }) => {
        nodes[0].innerHTML = '<svg width="300" height="100"></svg>';
        nodes[0].firstElementChild.getBBox = () => ({
          width: 300,
          height: 100,
        });
      });
      await (wrapper.vm as unknown as HostExpose).renderMermaidDiagram(
        'mermaid-host',
        code,
      );
      const svg = wrapper.get('svg');
      expect(svg.attributes('viewBox')).toBe('0 0 300 100');
      expect(svg.attributes('width')).toBeUndefined();
      wrapper.unmount();
    },
  );
});
