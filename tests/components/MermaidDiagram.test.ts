import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MermaidDiagram from '../../src/MermaidDiagram.vue';
import { resolveToolbarConfig } from '../../src/toolbar';
import { _resetFullscreenManager } from '../../src/composables/useFullscreenManager';

const mermaidMocks = vi.hoisted(() => ({
  initialize: vi.fn(),
  run: vi.fn(),
  registerExternalDiagrams: vi.fn(),
}));

vi.mock('mermaid', () => ({
  default: {
    initialize: mermaidMocks.initialize,
    run: mermaidMocks.run,
    registerExternalDiagrams: mermaidMocks.registerExternalDiagrams,
  },
}));

vi.mock('@mermaid-js/mermaid-zenuml', () => ({
  default: { id: 'zenuml' },
}));

const flushDiagramRender = async () => {
  await nextTick();
  await vi.runAllTimersAsync();
  await nextTick();
};

describe('MermaidDiagram', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.className = '';
    _resetFullscreenManager();
    mermaidMocks.initialize.mockReset();
    mermaidMocks.run.mockReset();
    mermaidMocks.registerExternalDiagrams.mockReset();
    mermaidMocks.registerExternalDiagrams.mockResolvedValue(undefined);
    mermaidMocks.run.mockImplementation(
      async ({ nodes }: { nodes: Element[] }) => {
        const [element] = nodes;
        element.innerHTML = '<svg viewBox="0 0 120 60"></svg>';
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.className = '';
  });

  it('renders a diagram, emits renderComplete, and reacts to toolbar updates', async () => {
    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        toolbar: resolveToolbarConfig({ fullscreenMode: 'browser' }),
      },
    });

    await flushDiagramRender();

    expect(mermaidMocks.initialize).toHaveBeenCalled();
    expect(mermaidMocks.run).toHaveBeenCalledTimes(1);
    expect(wrapper.find('.diagram-wrapper .mermaid > svg').exists()).toBe(true);
    expect(wrapper.emitted('renderComplete')?.[0]?.[0]).toMatchObject({
      success: true,
    });

    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:toolbar-updated', {
        detail: { fullscreenMode: 'dialog' },
      }),
    );
    await nextTick();

    await wrapper
      .get('.desktop-controls [data-mermaid-control="toggleFullscreen"]')
      .trigger('click');
    await nextTick();

    expect(wrapper.find('.mermaid-dialog-backdrop').exists()).toBe(true);
    expect(document.body.classList.contains('mermaid-dialog-open')).toBe(true);

    await wrapper.get('.mermaid-dialog-backdrop').trigger('click');
    await nextTick();

    expect(wrapper.find('.mermaid-dialog-backdrop').exists()).toBe(false);

    wrapper.unmount();
    expect(document.body.classList.contains('mermaid-dialog-open')).toBe(false);
  });

  it('renders a plain SVG without controls or interactive navigation in static mode', async () => {
    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        static: true,
      },
    });
    await flushDiagramRender();

    expect(wrapper.find('.static-mermaid-container').exists()).toBe(true);
    expect(wrapper.find('.mermaid > svg').exists()).toBe(true);
    expect(wrapper.find('.controls').exists()).toBe(false);
    expect(wrapper.find('.diagram-error').exists()).toBe(false);
    expect(
      wrapper.get('.diagram-wrapper').attributes('tabindex'),
    ).toBeUndefined();
    expect(wrapper.get('.diagram-wrapper').attributes('role')).toBeUndefined();

    await wrapper.get('.diagram-wrapper').trigger('wheel', { ctrlKey: true });
    expect(wrapper.find('.mermaid').attributes('style')).not.toContain('scale');

    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:config-updated', {
        detail: { theme: 'dark' },
      }),
    );
    await flushDiagramRender();

    const initializeCalls = mermaidMocks.initialize.mock.calls;
    expect(initializeCalls[initializeCalls.length - 1]?.[0]).toMatchObject({
      theme: 'dark',
    });
    expect(wrapper.find('.mermaid > svg').exists()).toBe(true);
    wrapper.unmount();
  });

  it('keeps the zoom transform outside the Mermaid render target during theme updates', async () => {
    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
      },
    });

    await flushDiagramRender();
    await wrapper.get('[data-mermaid-control="zoomIn"]').trigger('click');
    const viewport = wrapper.get('.mermaid-viewport');

    expect(viewport.attributes('style')).toContain('scale(1.2)');
    expect(viewport.classes()).toContain('mermaid-zooming');
    await vi.advanceTimersByTimeAsync(300);
    expect(viewport.classes()).not.toContain('mermaid-zooming');

    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:config-updated', {
        detail: { theme: 'dark' },
      }),
    );
    await flushDiagramRender();

    expect(viewport.attributes('style')).toContain('scale(1.2)');
    expect(wrapper.find('.mermaid > svg').exists()).toBe(true);
    wrapper.unmount();
  });

  it('anchors fullscreen wheel zoom to the cursor position', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains('diagram-wrapper')) {
          return new DOMRect(0, 0, 400, 200);
        }
        if (this.classList.contains('mermaid-viewport')) {
          return new DOMRect(0, 0, 400, 200);
        }
        if (this.classList.contains('mermaid')) {
          return new DOMRect(0, 0, 400, 200);
        }
        return new DOMRect(20, 30, 100, 40);
      },
    );

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        toolbar: resolveToolbarConfig({ fullscreenMode: 'dialog' }),
      },
    });
    await flushDiagramRender();

    await wrapper
      .get('[data-mermaid-control="toggleFullscreen"]')
      .trigger('click');
    await vi.runAllTimersAsync();
    await wrapper.get('.diagram-wrapper').trigger('wheel', {
      deltaY: -120,
      clientX: 50,
      clientY: 30,
    });
    await vi.runAllTimersAsync();

    const transform =
      wrapper.get('.mermaid-viewport').attributes('style') ?? '';
    expect(transform).toContain('scale(1.1)');
    const translate = transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);
    expect(translate).not.toBeNull();
    expect(Number(translate?.[1])).toBeCloseTo(13.63636363636364);
    expect(Number(translate?.[2])).toBeCloseTo(6.363636363636366);
    wrapper.unmount();
  });

  it('anchors fullscreen toolbar zoom to the SVG center', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains('diagram-wrapper')) {
          return new DOMRect(0, 0, 400, 200);
        }
        if (this.classList.contains('mermaid-viewport')) {
          return new DOMRect(0, 0, 400, 200);
        }
        if (this.classList.contains('mermaid')) {
          return new DOMRect(0, 0, 400, 200);
        }
        return new DOMRect(20, 30, 100, 40);
      },
    );
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(20, 30, 100, 40),
    );

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        toolbar: resolveToolbarConfig({
          fullscreenMode: 'dialog',
          fullscreen: { zoomIn: 'enabled', zoomOut: 'enabled' },
        }),
      },
    });
    await flushDiagramRender();

    await wrapper
      .get('[data-mermaid-control="toggleFullscreen"]')
      .trigger('click');
    await vi.runAllTimersAsync();
    await wrapper.get('[data-mermaid-control="zoomIn"]').trigger('click');

    const transform =
      wrapper.get('.mermaid-viewport').attributes('style') ?? '';
    expect(transform).toContain('scale(1.2)');
    const translate = transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);
    expect(translate).not.toBeNull();
    expect(Number(translate?.[1])).toBeCloseTo(21.666666666666668);
    expect(Number(translate?.[2])).toBeCloseTo(8.333333333333334);
    wrapper.unmount();
  });

  it('anchors normal toolbar zoom to the SVG center', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains('diagram-wrapper')) {
          return new DOMRect(0, 0, 400, 200);
        }
        if (this.classList.contains('mermaid-viewport')) {
          return new DOMRect(0, 0, 400, 200);
        }
        if (this.classList.contains('mermaid')) {
          return new DOMRect(0, 0, 400, 200);
        }
        return new DOMRect(20, 30, 100, 40);
      },
    );
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(20, 30, 100, 40),
    );

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: { code: 'flowchart LR\nA-->B' },
    });
    await flushDiagramRender();

    await wrapper.get('[data-mermaid-control="zoomIn"]').trigger('click');

    const transform =
      wrapper.get('.mermaid-viewport').attributes('style') ?? '';
    const translate = transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);
    expect(transform).toContain('scale(1.2)');
    expect(translate).not.toBeNull();
    expect(Number(translate?.[1])).toBeCloseTo(21.666666666666668);
    expect(Number(translate?.[2])).toBeCloseTo(8.333333333333334);
    wrapper.unmount();
  });

  it('keeps the transform origin aligned with the container center', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains('diagram-wrapper')) {
          return new DOMRect(0, 0, 400, 200);
        }
        if (this.classList.contains('mermaid-viewport')) {
          return new DOMRect(0, 0, 400, 200);
        }
        return new DOMRect(20, 30, 100, 40);
      },
    );

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        toolbar: resolveToolbarConfig({ fullscreenMode: 'dialog' }),
      },
    });
    await flushDiagramRender();

    await wrapper
      .get('[data-mermaid-control="toggleFullscreen"]')
      .trigger('click');

    expect(wrapper.get('.mermaid-viewport').attributes('style')).toContain(
      'transform-origin: 50% 50%',
    );
    wrapper.unmount();
  });

  it('preserves the fitted zoom level when the theme rerenders the diagram', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains('diagram-wrapper')) {
          return new DOMRect(0, 0, 400, 200);
        }
        if (this.classList.contains('mermaid')) {
          return new DOMRect(0, 0, 600, 100);
        }
        return new DOMRect();
      },
    );

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
      },
    });

    await flushDiagramRender();
    const viewport = wrapper.get('.mermaid-viewport');
    await wrapper.get('[data-mermaid-control="zoomOut"]').trigger('click');
    const zoomedTransform = viewport.attributes('style');
    let transformDuringThemeRender = '';
    mermaidMocks.run.mockImplementation(
      async ({ nodes }: { nodes: Element[] }) => {
        const [element] = nodes;
        transformDuringThemeRender = (element.parentElement as HTMLElement)
          .style.transform;
        element.innerHTML = '<svg viewBox="0 0 120 60"></svg>';
      },
    );

    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:config-updated', {
        detail: { theme: 'dark' },
      }),
    );
    await flushDiagramRender();

    expect(transformDuringThemeRender).toBe('scale(1) translate(0px, 0px)');
    expect(viewport.attributes('style')).toBe(zoomedTransform);
    expect(wrapper.find('.mermaid > svg').exists()).toBe(true);
    wrapper.unmount();
  });

  it('fits and centers every interactive diagram', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains('diagram-wrapper')) {
          return new DOMRect(0, 0, 400, 200);
        }
        if (this.classList.contains('mermaid')) {
          return new DOMRect(0, 0, 600, 100);
        }
        return new DOMRect();
      },
    );

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
      },
    });
    await flushDiagramRender();
    await vi.runAllTimersAsync();

    const diagram = wrapper.get('.mermaid-viewport').element as HTMLElement;
    const transform = diagram.style.transform;
    expect(transform).toContain('scale(0.6666666666666666)');
    expect(transform).toContain('translate(-100px, 50px)');
    expect(wrapper.get('.zoom-level').text()).toBe('100%');

    await wrapper.get('[data-mermaid-control="zoomIn"]').trigger('click');
    expect(diagram.style.transform).toContain('scale(0.7999999999999999)');
    expect(wrapper.get('.zoom-level').text()).toBe('120%');

    await wrapper.get('[data-mermaid-control="resetView"]').trigger('click');
    expect(diagram.classList.contains('mermaid-zooming')).toBe(true);
    await vi.runAllTimersAsync();
    await nextTick();

    expect(diagram.style.transform).toContain('scale(0.6666666666666666)');
    expect(diagram.style.transform).toContain('translate(-100px, 50px)');
    expect(diagram.classList.contains('mermaid-zooming')).toBe(false);
    wrapper.unmount();
  });

  it('re-fits after a ResizeObserver resize without resetting user zoom', async () => {
    let containerWidth = 400;
    let containerHeight = 200;
    const resizeCallbacks: Array<() => void> = [];

    class MockResizeObserver {
      constructor(callback: () => void) {
        resizeCallbacks.push(callback);
      }

      observe = vi.fn();
      disconnect = vi.fn();
    }

    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains('diagram-wrapper')) {
          return new DOMRect(0, 0, containerWidth, containerHeight);
        }

        const viewport = this.classList.contains('mermaid-viewport');
        const diagram = this.classList.contains('mermaid');
        if (viewport || diagram) {
          const naturalWidth = 600;
          const naturalHeight = 100;
          const transform = (
            viewport ? this : this.parentElement
          )?.style.transform.match(
            /scale\(([-\d.]+)\).*translate\(([-\d.]+)px, ([-\d.]+)px\)/,
          );
          const totalScale = transform ? Number(transform[1]) : 1;
          const translateX = transform ? Number(transform[2]) : 0;
          const translateY = transform ? Number(transform[3]) : 0;
          const centerX = 300 + totalScale * translateX;
          const centerY = 50 + totalScale * translateY;
          return new DOMRect(
            centerX - (naturalWidth * totalScale) / 2,
            centerY - (naturalHeight * totalScale) / 2,
            naturalWidth * totalScale,
            naturalHeight * totalScale,
          );
        }

        return new DOMRect();
      },
    );

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: { code: 'flowchart LR\nA-->B' },
    });
    await flushDiagramRender();

    expect(resizeCallbacks).toHaveLength(1);
    await wrapper.get('[data-mermaid-control="zoomIn"]').trigger('click');
    expect(wrapper.get('.zoom-level').text()).toBe('120%');

    containerWidth = 600;
    containerHeight = 240;
    resizeCallbacks[0]();
    await vi.runAllTimersAsync();
    await nextTick();

    const transform = wrapper
      .get('.mermaid-viewport')
      .attributes('style') as string;
    expect(transform).toContain('scale(1.2)');
    expect(transform).not.toContain('scale(0.8)');
    expect(wrapper.get('.zoom-level').text()).toBe('120%');
    wrapper.unmount();
  });

  it('surfaces render failures through the error component and event payload', async () => {
    vi.useRealTimers();
    mermaidMocks.run.mockRejectedValueOnce(new Error('render failed'));

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        toolbar: resolveToolbarConfig(),
      },
    });

    await nextTick();
    await Promise.resolve();
    await nextTick();
    await Promise.resolve();
    await nextTick();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await nextTick();

    expect(wrapper.find('.diagram-error').exists()).toBe(true);
    expect(wrapper.text()).toContain('Failed to render diagram');
    expect(wrapper.emitted('renderComplete')?.[0]?.[0]).toMatchObject({
      success: false,
    });
  });

  it('accepts raw MermaidToolbarOptions and resolves them internally', async () => {
    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        toolbar: { downloadFormat: 'png', desktop: { download: 'enabled' } },
      },
    });
    await flushDiagramRender();

    expect(
      wrapper
        .find('.desktop-controls [data-mermaid-control="download"]')
        .exists(),
    ).toBe(true);
    wrapper.unmount();
  });

  it('updates tooltip text when receiving a localized toolbar-updated event', async () => {
    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        toolbar: resolveToolbarConfig(),
      },
    });
    await flushDiagramRender();

    const initial = wrapper
      .get('.desktop-controls [data-mermaid-control="copyCode"]')
      .attributes('title');
    expect(initial).toBe('Copy Code');

    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:toolbar-updated', {
        detail: resolveToolbarConfig({
          i18n: {
            localeIndex: 'tr',
            locales: { tr: { tooltips: { copyCode: 'Kodu kopyala' } } },
          },
        }),
      }),
    );
    await nextTick();

    const updated = wrapper
      .get('.desktop-controls [data-mermaid-control="copyCode"]')
      .attributes('title');
    expect(updated).toBe('Kodu kopyala');
    wrapper.unmount();
  });

  it('downloads SVG via Blob + anchor click', async () => {
    const createObjectURL = vi.fn().mockReturnValue('blob:svg');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURL,
    });
    const clickSpy = vi.fn();
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreateElement(tag);
      if (tag === 'a') {
        Object.defineProperty(el, 'click', { value: clickSpy });
      }
      return el;
    });

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        toolbar: resolveToolbarConfig({
          downloadFormat: 'svg',
          desktop: { download: 'enabled' },
        }),
      },
    });
    await flushDiagramRender();

    await wrapper
      .get('.desktop-controls [data-mermaid-control="download"]')
      .trigger('click');
    await nextTick();

    expect(createObjectURL).toHaveBeenCalled();
    expect(clickSpy).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalled();
    wrapper.unmount();
  });

  it('logs an error and aborts download when no SVG is present', async () => {
    mermaidMocks.run.mockImplementation(async () => {
      // intentionally produce no SVG
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        toolbar: resolveToolbarConfig({
          downloadFormat: 'svg',
          desktop: { download: 'enabled' },
        }),
      },
    });
    await flushDiagramRender();

    await wrapper
      .get('.desktop-controls [data-mermaid-control="download"]')
      .trigger('click');
    await nextTick();

    expect(errorSpy).toHaveBeenCalledWith('SVG element not found for download');
    wrapper.unmount();
  });

  it('registers and removes vendor-prefixed fullscreenchange listeners', async () => {
    const addSpy = vi.spyOn(document, 'addEventListener');
    const removeSpy = vi.spyOn(document, 'removeEventListener');

    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'flowchart LR\nA-->B',
        toolbar: resolveToolbarConfig(),
      },
    });
    await flushDiagramRender();

    const events = [
      'fullscreenchange',
      'webkitfullscreenchange',
      'mozfullscreenchange',
      'MSFullscreenChange',
    ];
    for (const ev of events) {
      expect(addSpy.mock.calls.some((c) => c[0] === ev)).toBe(true);
    }

    wrapper.unmount();

    for (const ev of events) {
      expect(removeSpy.mock.calls.some((c) => c[0] === ev)).toBe(true);
    }
  });

  it('handles keyboard zoom, pan, toolbar bounds and dialog focus', async () => {
    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: {
        code: 'graph LR\n A-->B',
        toolbar: { fullscreenMode: 'dialog' },
      },
    });
    await flushDiagramRender();
    const area = wrapper.get('.diagram-wrapper');
    const view = wrapper.get('.mermaid-viewport');
    const transform = () => (view.element as HTMLElement).style.transform;
    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:navigation-updated', {
        detail: { minScale: 0.5, maxScale: 2, zoomStep: 2 },
      }),
    );
    for (const key of [
      '+',
      '=',
      '-',
      '0',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
    ]) {
      const before = transform();
      await area.trigger('keydown', { key });
      if (key === '+' || key.startsWith('Arrow'))
        expect(transform()).not.toBe(before);
      if (key === '=') expect(transform()).toContain('scale(2)');
    }
    await area.trigger('keydown', { key: 'f' });
    await flushDiagramRender();
    expect(wrapper.get('[role=dialog]').attributes('aria-modal')).toBe('true');
    await area.trigger('keydown', { key: 'Escape' });
    await flushDiagramRender();
    expect(wrapper.find('[role=dialog]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('forwards mouse and touch gestures, and releases a drag on mouseleave', async () => {
    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: { code: 'graph LR\nA-->B' },
    });
    await flushDiagramRender();
    const area = wrapper.get('.diagram-wrapper');
    const style = () => wrapper.get('.mermaid-viewport').attributes('style');
    const before = style();
    await area.trigger('mousedown', { clientX: 0, clientY: 0, button: 0 });
    await area.trigger('mousemove', { clientX: 15, clientY: 20 });
    await area.trigger('mouseleave');
    const dragged = style();
    expect(dragged).not.toBe(before);
    await area.trigger('mousemove', { clientX: 50, clientY: 70 });
    expect(style()).toBe(dragged);
    for (const [type, x] of [
      ['touchstart', 10],
      ['touchmove', 40],
      ['touchend', 0],
    ] as const) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'touches', {
        value: x
          ? [
              { clientX: 0, clientY: 0 },
              { clientX: x, clientY: 5 },
            ]
          : [],
      });
      area.element.dispatchEvent(event);
    }
    await flushDiagramRender();
    expect(style()).not.toBe(dragged);
    wrapper.unmount();
  });
  it('orders queued wheel input before a later reset or toolbar zoom', async () => {
    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: { code: 'graph LR; A-->B' },
    });
    await flushDiagramRender();
    const area = wrapper.get('.diagram-wrapper').element;
    const percent = () => wrapper.get('.desktop-controls .zoom-level').text();
    for (const [key, expected] of [
      ['resetView', '100%'],
      ['zoomIn', '132%'],
    ]) {
      // Happy DOM's WheelEvent inherits UIEvent and ignores mouse modifiers.
      const wheel = new WheelEvent('wheel', { deltaY: -1, cancelable: true });
      Object.defineProperty(wheel, 'ctrlKey', { value: true });
      area.dispatchEvent(wheel);
      expect(wheel.defaultPrevented).toBe(true);
      await wrapper
        .get('.desktop-controls [data-mermaid-control=' + key + ']')
        .trigger('click');
      expect(percent()).toBe(expected);
      await flushDiagramRender();
      expect(percent()).toBe(expected);
    }
    wrapper.unmount();
  });
  it('switches static mode and ignores keyboard and wheel events until re-enabled', async () => {
    const wrapper = mount(MermaidDiagram, {
      attachTo: document.body,
      props: { code: 'graph LR\nA-->B' },
    });
    await flushDiagramRender();
    const area = wrapper.get('.diagram-wrapper');
    const send = (detail: boolean) =>
      document.dispatchEvent(
        new CustomEvent('vitepress-mermaid:static-mode-updated', { detail }),
      );
    send(true);
    await flushDiagramRender();
    for (const type of [
      'keydown',
      'mousedown',
      'mousemove',
      'mouseup',
      'mouseleave',
      'wheel',
      'touchstart',
      'touchend',
      'touchmove',
    ])
      await area.trigger(type);
    expect(wrapper.find('.desktop-controls').exists()).toBe(false);
    send(false);
    await flushDiagramRender();
    expect(area.attributes('tabindex')).toBe('0');
    expect(wrapper.find('.desktop-controls').exists()).toBe(true);
    const ev = new WheelEvent('wheel', {
      deltaY: 50,
      bubbles: true,
      cancelable: true,
    });
    area.element.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
    document.dispatchEvent(new Event('fullscreenchange'));
    wrapper.unmount();
  });
});
