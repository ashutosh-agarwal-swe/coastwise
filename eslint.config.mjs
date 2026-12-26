// ESLint flat config, with nothing installed but ESLint itself: its own recommended rules, read from its rule list,
// and the browser and Node names the code uses, listed here. The game files are classic browser scripts that share
// globals through window; the tests and tools are Node.
import { builtinRules } from 'eslint/use-at-your-own-risk';

const recommended = Object.fromEntries(
  [...builtinRules]
    .filter(([, r]) => r.meta && r.meta.docs && r.meta.docs.recommended)
    .map(([name]) => [name, 'error']),
);
const readonly = names =>
  Object.fromEntries(
    names
      .split(/\s+/)
      .filter(Boolean)
      .map(n => [n, 'readonly']),
  );
const shared =
  readonly(`console setTimeout clearTimeout setInterval clearInterval queueMicrotask structuredClone performance
  URL URLSearchParams TextDecoder TextEncoder AbortController AbortSignal fetch Response Request Headers Blob File atob btoa crypto
  CompressionStream DecompressionStream ReadableStream WritableStream DOMException Event EventTarget`);
const browser = readonly(`window self document navigator location history screen localStorage sessionStorage
  requestAnimationFrame cancelAnimationFrame getComputedStyle matchMedia getSelection scrollTo scrollX scrollY
  innerWidth innerHeight outerWidth outerHeight devicePixelRatio visualViewport addEventListener removeEventListener
  alert confirm prompt Image ImageData OffscreenCanvas ResizeObserver MutationObserver IntersectionObserver
  Node NodeFilter Element HTMLElement HTMLCanvasElement HTMLInputElement HTMLSelectElement HTMLButtonElement DOMRect CSS
  CustomEvent KeyboardEvent MouseEvent PointerEvent WheelEvent FocusEvent Touch TouchEvent FileReader FormData Storage
  MediaQueryList WebGL2RenderingContext AudioContext webkitAudioContext Notification`);
const node = readonly(
  `process Buffer require module exports __dirname __filename global setImmediate clearImmediate WebAssembly`,
);

export default [
  { ignores: ['node_modules/**', 'test-output/**', 'dist/**', '_site/**', '.live/**'] },
  { rules: recommended, languageOptions: { ecmaVersion: 2022 } },
  {
    files: ['sim.js', 'render.js', 'ui.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...shared, ...browser, ...node, Sim: 'readonly', WakelineRenderer: 'readonly' },
    },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-constant-condition': ['error', { checkLoops: false }],
      'no-cond-assign': 'off',
      'no-case-declarations': 'off',
      'no-inner-declarations': 'off',
      'no-fallthrough': 'warn',
      'no-useless-escape': 'warn',
      'no-sparse-arrays': 'warn',
    },
  },
  {
    files: ['test/**/*.js', 'test/**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { ...shared, ...node } },
  },
  { files: ['**/*.mjs'], languageOptions: { sourceType: 'module', globals: { ...shared, ...node, ...browser } } },
];
