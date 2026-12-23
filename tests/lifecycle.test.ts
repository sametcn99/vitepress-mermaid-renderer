import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { MermaidRenderer } from '../src/MermaidRenderer';
import {
  onFullscreenChange,
  offFullscreenChange,
  _resetFullscreenManager,
} from '../src/composables/useFullscreenManager';
import { mergeConfig } from '../src/mergeConfig';

vi.mock('../src/MermaidDiagram.vue', () => ({
  default: { name: 'Stub', render: () => null },
}));

const block = (top = 5) => {
  const pre = document.createElement('pre');
  pre.className = 'language-mermaid';
  pre.textContent = 'flowchart LR\nA-->B';
  pre.getBoundingClientRect = () => new DOMRect(1, top, 120, 60);
  document.body.append(pre);
  return pre;
};

describe('renderer lifecycle', () => {
  let notify: (target: Element, visible: boolean) => void;
  const observe = vi.fn(),
    unobserve = vi.fn(),
    disconnect = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: unknown[]) => void) {
          notify = (target, isIntersecting) =>
            callback([{ target, isIntersecting }]);
        }
        observe = observe;
        unobserve = unobserve;
        disconnect = disconnect;
      },
    );
  });
  afterEach(() => {
    MermaidRenderer.resetInstance();
    _resetFullscreenManager();
    vi.useRealTimers();
  });
  it('restores original nodes and clears lazy blocks on reset and remount', async () => {
    const first = block(),
      second = block(5000);
    MermaidRenderer.getInstance();
    await vi.advanceTimersByTimeAsync(150);
    expect(first.isConnected).toBe(false);
    expect(observe).toHaveBeenCalledWith(second);
    MermaidRenderer.resetInstance();
    expect(first.isConnected).toBe(true);
    expect(document.querySelectorAll('[data-mermaid-processed]')).toHaveLength(
      0,
    );
    expect(disconnect).toHaveBeenCalled();
    expect(unobserve).toHaveBeenCalledWith(second);
    MermaidRenderer.getInstance({ navigation: { minScale: 0.5 } });
    await vi.advanceTimersByTimeAsync(200);
    expect(document.querySelectorAll('.mermaid-wrapper')).toHaveLength(1);
  });
  it('queues each visible block once, ignoring stale observer callbacks', async () => {
    const one = block(5000),
      two = block(6200),
      gone = block(8000);
    MermaidRenderer.getInstance();
    await vi.advanceTimersByTimeAsync(100);
    notify(one, false);
    expect(one.isConnected).toBe(true);
    gone.remove();
    notify(gone, true);
    notify(one, true);
    notify(two, true);
    notify(two, true);
    await vi.advanceTimersByTimeAsync(220);
    expect(document.querySelectorAll('.mermaid-wrapper')).toHaveLength(2);
    expect(gone.hasAttribute('data-mermaid-processed')).toBe(false);
  });
  it('drops detached pending and queued nodes when a route changes', async () => {
    const live = block(6000),
      pending = block(7000),
      removed = block(8000);
    MermaidRenderer.getInstance();
    await vi.advanceTimersByTimeAsync(100);
    notify(live, true);
    notify(removed, true);
    pending.remove();
    removed.remove();
    window.dispatchEvent(new Event('popstate'));
    await vi.advanceTimersByTimeAsync(160);
    expect(unobserve).toHaveBeenCalledWith(pending);
    expect(removed.hasAttribute('data-mermaid-processed')).toBe(false);
    expect(document.querySelectorAll('.mermaid-wrapper')).toHaveLength(1);
  });
  it('keeps live wrappers when a tab is moved and releases detached roots', async () => {
    block();
    MermaidRenderer.getInstance();
    await vi.advanceTimersByTimeAsync(100);
    const host = document.createElement('section');
    const wrapper = document.querySelector('.mermaid-wrapper')!;
    document.body.append(host);
    host.append(wrapper);
    document.dispatchEvent(new Event('vitepress:routeChanged'));
    expect(host.firstChild).toBe(wrapper);
    host.remove();
    window.dispatchEvent(new Event('popstate'));
    expect(host.querySelector('pre')?.textContent).toContain('A-->B');
  });
  it('renders without browser observers and stops retrying after reset', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    vi.stubGlobal('MutationObserver', undefined);
    MermaidRenderer.getInstance();
    await vi.advanceTimersByTimeAsync(120);
    block(5410);
    block();
    await vi.advanceTimersByTimeAsync(1200);
    expect(document.querySelectorAll('.mermaid-wrapper')).toHaveLength(2);
    MermaidRenderer.resetInstance();
    await vi.runAllTimersAsync();
    expect(document.querySelectorAll('.mermaid-wrapper')).toHaveLength(0);
  });
  it('can be reset before DOMContentLoaded', async () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    MermaidRenderer.getInstance();
    MermaidRenderer.resetInstance();
    block();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(document.querySelector('.mermaid-wrapper')).toBeNull();
  });
  it('does not claim another renderer’s nested code or already processed blocks', async () => {
    document.body.innerHTML =
      '<div class="mermaid-wrapper"><pre class="language-mermaid">nested</pre></div><pre data-mermaid-processed><code class="mermaid">processed</code></pre>';
    MermaidRenderer.getInstance();
    await vi.advanceTimersByTimeAsync(150);
    expect(document.querySelectorAll('pre')).toHaveLength(2);
  });
  it('emits merged navigation bounds without calling Mermaid', () => {
    const cb = vi.fn();
    document.addEventListener('vitepress-mermaid:navigation-updated', cb, {
      once: true,
    });
    MermaidRenderer.getInstance({ navigation: { minScale: 0.5 } });
    MermaidRenderer.getInstance({ navigation: { maxScale: 2 } });
    expect(cb.mock.calls[0][0].detail).toEqual({ minScale: 0.5, maxScale: 2 });
  });
  it('does not let a failing fullscreen handler block another diagram', () => {
    const ok = vi.fn(),
      broken = () => {
        throw new Error('removed');
      };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    onFullscreenChange(broken);
    onFullscreenChange(ok);
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(ok).toHaveBeenCalledOnce();
    offFullscreenChange(broken);
    offFullscreenChange(ok);
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(ok).toHaveBeenCalledOnce();
  });
  it('drops prototype keys from configuration updates', () => {
    expect(
      mergeConfig(
        {},
        JSON.parse(
          '{"constructor":null,"prototype":false,"__proto__":0,"theme":"dark"}',
        ),
      ),
    ).toEqual({ theme: 'dark' });
  });
});
