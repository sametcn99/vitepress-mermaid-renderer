<!--
  @module MermaidControls

  Toolbar component that renders desktop and mobile control bars for
  interacting with a Mermaid diagram. Buttons include zoom in / out,
  reset view, copy code, download, and toggle fullscreen.

  Visibility and layout are driven by the resolved toolbar configuration
  passed via the `toolbar` prop. In fullscreen mode, the fullscreen
  overrides take precedence.

  **Props:**
  - `scale`        — Current zoom scale (displayed as percentage).
  - `code`         — Raw Mermaid source (used by copy-to-clipboard).
  - `isFullscreen` — Whether the diagram is currently fullscreen.
  - `toolbar`      — Resolved toolbar configuration.

  **Emits:**
  `zoomIn`, `zoomOut`, `resetView`, `toggleFullscreen`, `panUp`,
  `panDown`, `panLeft`, `panRight`, `download`.

  **Exposes:**
  `updateFullscreenControls()` — called by the parent to sync CSS
  classes with the Fullscreen API state.
-->
<template>
  <div>
    <!-- Desktop Controls -->
    <div
      v-if="shouldRenderDesktopContainer"
      class="desktop-controls controls visible-controls"
      :class="[desktopPositionClasses, { 'is-collapsed': isDesktopCollapsed }]"
      ref="controls"
    >
      <button
        v-if="isDesktopEnabled('toggleToolbar')"
        type="button"
        class="toolbar-toggle"
        @click="isDesktopCollapsed = !isDesktopCollapsed"
        :title="toggleToolbarLabel(isDesktopCollapsed)"
        :aria-label="toggleToolbarLabel(isDesktopCollapsed)"
        :aria-expanded="!isDesktopCollapsed"
        :aria-controls="desktopItemsId"
        data-mermaid-control="toggleToolbar"
      >
        <ToolbarIcon name="toggleToolbar" />
      </button>
      <div
        class="toolbar-items"
        :id="desktopItemsId"
        v-show="!isDesktopCollapsed"
      >
        <button
          v-if="isDesktopEnabled('zoomIn')"
          @click="$emit('zoomIn')"
          :title="tooltipText('zoomIn')"
          :aria-label="tooltipText('zoomIn')"
          data-mermaid-control="zoomIn"
        >
          <ToolbarIcon name="zoomIn" />
        </button>
        <span v-if="shouldShowDesktopZoomLevel" class="zoom-level">
          {{ Math.round(scale * 100) }}%
        </span>
        <button
          v-if="isDesktopEnabled('zoomOut')"
          @click="$emit('zoomOut')"
          :title="tooltipText('zoomOut')"
          :aria-label="tooltipText('zoomOut')"
          data-mermaid-control="zoomOut"
        >
          <ToolbarIcon name="zoomOut" />
        </button>
        <button
          v-if="isDesktopEnabled('resetView')"
          @click="$emit('resetView')"
          :title="tooltipText('resetView')"
          :aria-label="tooltipText('resetView')"
          data-mermaid-control="resetView"
        >
          <ToolbarIcon name="resetView" />
        </button>
        <button
          v-if="isDesktopEnabled('copyCode')"
          @click="copyDiagramCode"
          :title="tooltipText('copyCode')"
          :aria-label="tooltipText('copyCode')"
          data-mermaid-control="copyCode"
        >
          <ToolbarIcon name="copyCode" />
          <span v-if="showCopied" class="copied-notification">
            {{ copiedNotificationText }}
          </span>
        </button>
        <button
          v-if="isDesktopEnabled('download')"
          @click="emitDownload"
          :title="tooltipText('download')"
          :aria-label="tooltipText('download')"
          data-mermaid-control="download"
        >
          <ToolbarIcon name="download" />
        </button>
        <button
          v-if="isDesktopEnabled('toggleFullscreen')"
          @click="$emit('toggleFullscreen')"
          :title="tooltipText('toggleFullscreen')"
          :aria-label="tooltipText('toggleFullscreen')"
          data-mermaid-control="toggleFullscreen"
        >
          <ToolbarIcon name="toggleFullscreen" />
        </button>
      </div>
    </div>

    <!-- Mobile Controls -->
    <div
      v-if="shouldRenderMobileContainer"
      class="mobile-controls controls visible-controls"
      :class="[mobilePositionClasses, { 'is-collapsed': isMobileCollapsed }]"
      ref="mobileControls"
    >
      <div class="mobile-utility-controls">
        <button
          v-if="isMobileEnabled('toggleToolbar')"
          type="button"
          class="toolbar-toggle"
          @click="isMobileCollapsed = !isMobileCollapsed"
          :title="toggleToolbarLabel(isMobileCollapsed)"
          :aria-label="toggleToolbarLabel(isMobileCollapsed)"
          :aria-expanded="!isMobileCollapsed"
          :aria-controls="mobileItemsId"
          data-mermaid-control="toggleToolbar"
        >
          <ToolbarIcon name="toggleToolbar" />
        </button>
        <div
          class="toolbar-items"
          :id="mobileItemsId"
          v-show="!isMobileCollapsed"
        >
          <button
            v-if="isMobileEnabled('zoomIn')"
            @click="$emit('zoomIn')"
            :title="tooltipText('zoomIn')"
            :aria-label="tooltipText('zoomIn')"
            data-mermaid-control="zoomIn"
          >
            <ToolbarIcon name="zoomIn" />
          </button>
          <span
            v-if="shouldShowMobileZoomLevel"
            class="zoom-level mobile-zoom-level"
          >
            {{ Math.round(scale * 100) }}%
          </span>
          <button
            v-if="isMobileEnabled('zoomOut')"
            @click="$emit('zoomOut')"
            :title="tooltipText('zoomOut')"
            :aria-label="tooltipText('zoomOut')"
            data-mermaid-control="zoomOut"
          >
            <ToolbarIcon name="zoomOut" />
          </button>
          <button
            v-if="isMobileEnabled('resetView')"
            @click="$emit('resetView')"
            :title="tooltipText('resetView')"
            :aria-label="tooltipText('resetView')"
            data-mermaid-control="resetView"
          >
            <ToolbarIcon name="resetView" />
          </button>
          <button
            v-if="isMobileEnabled('copyCode')"
            @click="copyDiagramCode"
            :title="tooltipText('copyCode')"
            :aria-label="tooltipText('copyCode')"
            data-mermaid-control="copyCode"
          >
            <ToolbarIcon name="copyCode" />
            <span v-if="showCopied" class="copied-notification">
              {{ copiedNotificationText }}
            </span>
          </button>
          <button
            v-if="isMobileEnabled('download')"
            @click="emitDownload"
            :title="tooltipText('download')"
            :aria-label="tooltipText('download')"
            data-mermaid-control="download"
          >
            <ToolbarIcon name="download" />
          </button>
          <button
            v-if="isMobileEnabled('toggleFullscreen')"
            @click="$emit('toggleFullscreen')"
            :title="tooltipText('toggleFullscreen')"
            :aria-label="tooltipText('toggleFullscreen')"
            data-mermaid-control="toggleFullscreen"
          >
            <ToolbarIcon name="toggleFullscreen" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
// Shared across independent Vue roots, including Vue versions before useId().
let toolbarInstanceCount = 0;
</script>

<script setup lang="ts">
import { computed, ref, watch, onUnmounted } from 'vue';
import type {
  DesktopToolbarButton,
  MobileToolbarButton,
  ResolvedToolbarConfig,
  ToolbarCollapsedState,
  ToolbarPosition,
  ToolbarButtonState,
  ToolbarTooltipKey,
  DownloadFormat,
} from '../toolbar';

import ToolbarIcon from './ToolbarIcon.vue';

const props = defineProps<{
  scale: number;
  code: string;
  isFullscreen: boolean;
  toolbar: ResolvedToolbarConfig;
}>();

/**
 * Returns the toolbar mode configuration for the desktop toolbar.
 * When the diagram is in fullscreen, fullscreen overrides are used;
 * otherwise the desktop-specific settings apply.
 *
 * @returns The active {@link ToolbarModeConfig} for desktop display.
 */
const getDesktopSource = () =>
  props.isFullscreen ? props.toolbar.fullscreen : props.toolbar.desktop;

/**
 * Returns the toolbar mode configuration for the mobile toolbar.
 * When the diagram is in fullscreen, fullscreen overrides are used;
 * otherwise the mobile-specific settings apply.
 *
 * @returns The active {@link ToolbarModeConfig} for mobile display.
 */
const getMobileSource = () =>
  props.isFullscreen ? props.toolbar.fullscreen : props.toolbar.mobile;

/**
 * Checks whether a specific desktop toolbar button is enabled.
 *
 * @param button - The button identifier to check (e.g. `"zoomIn"`,
 *   `"download"`).
 * @returns `true` if the button state is `"enabled"` in the active
 *   desktop toolbar source.
 */
const isDesktopEnabled = (button: DesktopToolbarButton) => {
  return getDesktopSource().buttons[button] === 'enabled';
};

/**
 * Checks whether a specific mobile toolbar button is enabled.
 *
 * @param button - The button identifier to check.
 * @returns `true` if the button state is `"enabled"` in the active
 *   mobile toolbar source.
 */
const isMobileEnabled = (button: MobileToolbarButton) => {
  const source = getMobileSource();
  return source.buttons[button] === 'enabled';
};

/**
 * Returns the resolved tooltip text for a given button key.
 *
 * Reads from `props.toolbar.i18n.tooltips`, which is always fully
 * populated by `resolveToolbarConfig()`. Used as the value of both the
 * native `title` attribute and `aria-label` so the visual tooltip and
 * accessible name stay in sync across locales.
 *
 * @param key - The canonical tooltip key (matches the button id).
 * @returns The localized tooltip string for the active locale.
 */
const tooltipText = (key: ToolbarTooltipKey): string =>
  props.toolbar.i18n.tooltips[key];

/** Localized text shown after the Mermaid source is copied successfully. */
const copiedNotificationText = computed(
  () => props.toolbar.i18n.tooltips.copyCodeCopied ?? 'Copied',
);

/**
 * Returns the localized label for the collapse toggle, describing the
 * action the button performs rather than the current state.
 *
 * @param collapsed - Whether the toolbar is currently collapsed.
 * @returns `"Expand Toolbar"` when collapsed, `"Collapse Toolbar"` otherwise.
 */
const toggleToolbarLabel = (collapsed: boolean): string =>
  collapsed
    ? props.toolbar.i18n.tooltips.toggleToolbarExpand
    : props.toolbar.i18n.tooltips.toggleToolbarCollapse;

/** Unique suffix keeping `aria-controls` ids distinct across diagrams. */
const toolbarInstanceId = ++toolbarInstanceCount;
/** DOM id of the desktop button group controlled by the collapse toggle. */
const desktopItemsId = `mermaid-toolbar-desktop-${toolbarInstanceId}`;
/** DOM id of the mobile button group controlled by the collapse toggle. */
const mobileItemsId = `mermaid-toolbar-mobile-${toolbarInstanceId}`;

/**
 * Resolves the effective initial collapsed state for a toolbar mode.
 *
 * A toolbar is only allowed to start collapsed when its `toggleToolbar`
 * button is enabled — otherwise the user would have no way to expand it
 * again and every control would be permanently unreachable.
 *
 * @param source - The active toolbar mode configuration.
 * @returns Whether the toolbar should start collapsed.
 */
const resolveCollapsedState = (source: {
  collapsed: ToolbarCollapsedState;
  buttons: { toggleToolbar: ToolbarButtonState };
}): boolean =>
  source.collapsed === 'collapsed' &&
  source.buttons.toggleToolbar === 'enabled';

/**
 * Keeps one local collapse state for each display mode. The state is scoped
 * to this diagram instance (never shared between diagrams) and is not
 * persisted across mounts. Keeping the mode states separate means a manual
 * desktop collapse is still there after a fullscreen round-trip.
 */
const desktopCollapsed = ref(resolveCollapsedState(props.toolbar.desktop));
const mobileCollapsed = ref(resolveCollapsedState(props.toolbar.mobile));
const fullscreenCollapsed = ref(
  resolveCollapsedState(props.toolbar.fullscreen),
);

const isDesktopCollapsed = computed({
  get: () =>
    props.isFullscreen ? fullscreenCollapsed.value : desktopCollapsed.value,
  set: (collapsed: boolean) => {
    if (props.isFullscreen) {
      fullscreenCollapsed.value = collapsed;
    } else {
      desktopCollapsed.value = collapsed;
    }
  },
});

const isMobileCollapsed = computed({
  get: () =>
    props.isFullscreen ? fullscreenCollapsed.value : mobileCollapsed.value,
  set: (collapsed: boolean) => {
    if (props.isFullscreen) {
      fullscreenCollapsed.value = collapsed;
    } else {
      mobileCollapsed.value = collapsed;
    }
  },
});

// Re-sync a mode's local state when a toolbar update changes its configured
// initial state. A user click does not trigger this watcher unless the
// incoming configuration actually changes, so mode switches preserve state.
watch(
  () => resolveCollapsedState(props.toolbar.desktop),
  (collapsed) => {
    desktopCollapsed.value = collapsed;
  },
);
watch(
  () => resolveCollapsedState(props.toolbar.mobile),
  (collapsed) => {
    mobileCollapsed.value = collapsed;
  },
);
watch(
  () => resolveCollapsedState(props.toolbar.fullscreen),
  (collapsed) => {
    fullscreenCollapsed.value = collapsed;
  },
);

// Define emits
const emit = defineEmits<{
  (event: 'zoomIn'): void;
  (event: 'zoomOut'): void;
  (event: 'resetView'): void;
  (event: 'toggleFullscreen'): void;
  (event: 'panUp'): void;
  (event: 'panDown'): void;
  (event: 'panLeft'): void;
  (event: 'panRight'): void;
  (event: 'download', format: DownloadFormat): void;
}>();

const showCopied = ref(false);
let copyTimer: ReturnType<typeof setTimeout> | undefined;
onUnmounted(() => clearTimeout(copyTimer));

/**
 * Converts a {@link ToolbarPosition} object into an array of CSS class
 * names used for absolute positioning of the toolbar containers.
 *
 * @param position - The vertical and horizontal position settings.
 * @returns An array of two CSS class strings, e.g.
 *   `["toolbar-vertical-top", "toolbar-horizontal-right"]`.
 */
const createPositionClasses = (position: ToolbarPosition) => {
  return [
    `toolbar-vertical-${position.vertical}`,
    `toolbar-horizontal-${position.horizontal}`,
  ];
};

/** Computed CSS position classes for the desktop toolbar. */
const desktopPositionClasses = computed(() => {
  const position = getDesktopSource().positions;
  return createPositionClasses(position);
});

/** Computed CSS position classes for the mobile toolbar. */
const mobilePositionClasses = computed(() => {
  const position = getMobileSource().positions;
  return createPositionClasses(position);
});

/**
 * Returns `true` if at least one button in the given record has state
 * `"enabled"`. Used to determine whether a toolbar container should
 * be rendered at all.
 *
 * `toggleToolbar` is deliberately excluded: it only collapses and expands
 * the other controls, so on its own it would render an empty toolbar
 * shell that does nothing.
 *
 * @typeParam T - The union of button name strings.
 * @param buttons - A record mapping button names to their states.
 * @returns Whether any button other than `toggleToolbar` is enabled.
 */
const hasEnabledButtons = <T extends string>(
  buttons: Record<T, ToolbarButtonState>,
) =>
  Object.entries(buttons).some(
    ([button, state]) => button !== 'toggleToolbar' && state === 'enabled',
  );

/** `true` when the desktop zoom-level badge (e.g. "150 %") should be visible. */
const shouldShowDesktopZoomLevel = computed(() => {
  return getDesktopSource().zoomLevel === 'enabled';
});

/** `true` when the mobile zoom-level badge should be visible. */
const shouldShowMobileZoomLevel = computed(() => {
  return getMobileSource().zoomLevel === 'enabled';
});

/** `true` when the desktop container has at least one enabled button or zoom-level display. */
const shouldRenderDesktopContainer = computed(() => {
  const source = getDesktopSource();
  return hasEnabledButtons(source.buttons) || shouldShowDesktopZoomLevel.value;
});

/** `true` when the mobile container has at least one enabled button or zoom-level display. */
const shouldRenderMobileContainer = computed(() => {
  const source = getMobileSource();
  return hasEnabledButtons(source.buttons) || shouldShowMobileZoomLevel.value;
});

/**
 * Copies the raw Mermaid source code (`props.code`) to the system
 * clipboard using the Clipboard API. Shows a brief localized success
 * notification for 1 second on success.
 *
 * Falls back to an `alert()` message if the Clipboard API is
 * unavailable or the operation fails.
 */
const copyDiagramCode = async () => {
  try {
    if (!navigator.clipboard) {
      throw new Error('Clipboard API not available in this browser.');
    }
    await navigator.clipboard.writeText(props.code);
    showCopied.value = true;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      showCopied.value = false;
    }, 1000);
  } catch (err) {
    console.error('Failed to copy diagram code:', err);
    alert(
      props.toolbar.i18n.tooltips.copyFailed ??
        'Failed to copy to clipboard. Your browser might not support this feature.',
    );
  }
};

/**
 * Emits the `download` event with the format specified in the
 * resolved toolbar config (e.g. `"svg"`, `"png"`, `"jpeg"`).
 */
const emitDownload = () => {
  emit('download', props.toolbar.downloadFormat);
};

// Keep the instance method available on Vue 3.0, whose setup context
// predates expose(). Template refs remain available through $refs.
defineOptions({
  methods: {
    updateFullscreenControls(this: {
      isFullscreen: boolean;
      $refs: Record<string, unknown>;
    }) {
      for (const key of ['controls', 'mobileControls']) {
        const element = this.$refs[key];
        if (element instanceof HTMLElement)
          element.classList.toggle('force-show', this.isFullscreen);
      }
    },
  },
});
</script>
