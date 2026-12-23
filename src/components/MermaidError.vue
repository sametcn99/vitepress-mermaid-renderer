<!--
  @module MermaidError

  Error display component rendered when a Mermaid diagram fails to
  compile or render. Shows a fixed "Failed to render diagram" banner
  with an expandable details section containing the raw error message.

  **Props:**
  - `renderError`        — `true` to show the error banner.
  - `renderErrorDetails` — The raw error string (stack trace / parse
    error from Mermaid).

  Used by {@link MermaidDiagram} as a child component.
-->
<template>
  <div v-if="renderError" class="diagram-error" role="alert">
    <div class="error-message">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
      >
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="12" y1="8" x2="12" y2="12"></line>
        <line x1="12" y1="16" x2="12.01" y2="16"></line>
      </svg>
      <span>{{ props.errorText || 'Failed to render diagram' }}</span>
      <button @click="toggleErrorDetails" class="error-toggle-button">
        {{
          showErrorDetails
            ? props.hideDetailsText || 'Hide Details'
            : props.showDetailsText || 'Show Details'
        }}
      </button>
    </div>
    <pre v-if="showErrorDetails" class="error-details">{{
      renderErrorDetails
    }}</pre>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';

/**
 * Component props.
 *
 * @property renderError - When `true` the error banner is rendered.
 *   Bound to the rendering state managed by
 *   {@link useMermaidRenderer}.
 * @property renderErrorDetails - The full error message/stack trace
 *   that will be shown inside the expandable `<pre>` block.
 */
const props = defineProps<{
  renderError: boolean;
  renderErrorDetails: string;
  errorText?: string;
  showDetailsText?: string;
  hideDetailsText?: string;
}>();

/**
 * Controls visibility of the detailed error `<pre>` block.
 * Toggled by clicking the "Show Details" / "Hide Details" button.
 */
const showErrorDetails = ref(false);

/**
 * Toggles the {@link showErrorDetails} flag between `true` and
 * `false`, showing or hiding the raw error output.
 */
const toggleErrorDetails = () => {
  showErrorDetails.value = !showErrorDetails.value;
};
</script>
