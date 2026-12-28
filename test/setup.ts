import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// React Testing Library 自动清理；Vue Test Utils 组件需在各自用例中 unmount。
afterEach(() => {
  cleanup();
});

// jsdom 不实现 ResizeObserver / DOMMatrix，xyflow 组件渲染期会用到。
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = globalThis.ResizeObserver ?? (ResizeObserverStub as unknown as typeof ResizeObserver);

if (!('DOMMatrix' in globalThis)) {
  (globalThis as Record<string, unknown>).DOMMatrix = class DOMMatrix {
    m22 = 1;
    a = 1;
    d = 1;
  };
}

// jsdom 的 getBoundingClientRect 默认全 0，xyflow 依赖尺寸做测量。
if (typeof window !== 'undefined' && !window.Element.prototype.getBoundingClientRect) {
  window.Element.prototype.getBoundingClientRect = () =>
    ({ width: 320, height: 160, top: 0, left: 0, right: 320, bottom: 160, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
}
