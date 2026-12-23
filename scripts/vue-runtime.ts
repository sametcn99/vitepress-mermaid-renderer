// Vue 3.0 and 3.1 lack the compiler's element-only fast paths. Their
// general vnode/block helpers also accept native element tags. Bundle just
// the two stateless normalizers and keep Vue itself a peer dependency.
export {
  defineComponent,
  openBlock,
  Fragment,
  createCommentVNode,
  createVNode,
  withDirectives,
  toDisplayString,
  vShow,
  unref,
  createBlock,
  createTextVNode,
} from 'vue';
export {
  createBlock as createElementBlock,
  createVNode as createElementVNode,
} from 'vue';
export { normalizeClass, normalizeStyle } from '@vue/shared';
