import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// The usual second is too short on a busy computer.
configure({ asyncUtilTimeout: 4000 });

// jsdom has no layout engine. Radix menus and tooltips only need these to exist.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.setPointerCapture = () => undefined;
Element.prototype.scrollIntoView = () => undefined;
