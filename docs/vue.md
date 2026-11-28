# Vue.js and styling

Referenced from CLAUDE.md → Vue.js & Styling. Read before editing a `.vue` file or styling a component.

### Vue.js

- MUST use Composition API (NEVER Options API)
- MUST use relative paths for imports (NEVER alias paths like `@/`)
- MUST use `emit` instead of passing functions as props
- SHOULD prefer `ref` over `reactive`
- NEVER use `v-html` (security risk)
- MUST use vue-i18n for text; NEVER hardcode strings in templates (use `$t()`)
- **`:key` is identity, NEVER position.** MUST NOT change a `v-for` key from a value to `index` — on reorder, insert or delete the key stays with the slot instead of the item, so Vue reuses the wrong element's DOM and typed-in values, focus and component state land on the neighbouring row. A type checker rejecting `string | null` is the usual way in; the fix is the **value** (`:key="timeItem ?? ''"`), never the position
- MUST read `git log -S':key=' -- <file>` before changing an existing key. Why the current key was chosen lives only in the history — a key written as a value is the trace of someone deciding position was not enough

### Styling

- MUST style components with **Tailwind utilities only** — NEVER write CSS. No `<style>` / `<style scoped>` block, no per-component `.css` file, no `<style src="...">` import
- MUST convert an existing `<style>` block to utilities when touching that component, rather than extending it
- Repeated utility runs MUST be extracted as a shared **component** (or a `class` string constant) — NEVER as a shared CSS class
- Dynamic / themed values MUST go through design tokens consumed by a utility (`bg-[var(--cell-bg)]`), NEVER a stylesheet rule
- If something genuinely cannot be a utility (`@keyframes`, `:deep()` into injected markup), MUST put it in the **Tailwind theme or one global stylesheet** with a one-line reason — NEVER in a component
- Why: shared CSS silently stops applying when a component's template has a **fragment root** — Vue gives the parent's scope id to a single root element only, so scoped rules match nothing and the element falls back to browser defaults (mulmoterminal #787). Utilities are global and have no such failure mode
