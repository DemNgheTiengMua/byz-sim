// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ViewErrorBoundary } from '@/components/layout/ErrorBoundary';
import { RightDrawer } from '@/components/layout/RightDrawer';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useBenchStore } from '@/store/useBenchStore';

// React 19 requires IS_REACT_ACT_ENVIRONMENT for act() in jsdom unit tests.
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeCsvFile(name: string, mae: string): File {
  const csv =
    'run_id,aggregator,attack,ratio,intensity,seed,r_conv,mae,rmse,mean_magnitude,worst_client_mae,p90_client_mae,wall_s,invalid\n' +
    `t1_krum_none_r00_i50_s00,krum,none,0,0.5,0,110,${mae},25.5,0.01,19.1,18.9,1.2,0\n`;
  return new File([csv], name, { type: 'text/csv' });
}

function dispatchPointer(
  target: EventTarget,
  type: string,
  init: { pointerId?: number; clientX?: number; button?: number; pointerType?: string } = {}
) {
  const evt = new Event(type, { bubbles: true, cancelable: true }) as Event & {
    pointerId: number;
    clientX: number;
    button: number;
    pointerType: string;
  };
  evt.pointerId = init.pointerId ?? 1;
  evt.clientX = init.clientX ?? 0;
  evt.button = init.button ?? 0;
  evt.pointerType = init.pointerType ?? 'mouse';
  target.dispatchEvent(evt);
}

describe('Hardening regression checks', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    useBenchStore.getState().clearAllData();
    useBenchStore.getState().setDrawerWidthPx(540);
    useBenchStore.setState({ isIngesting: false });
    if (!window.matchMedia) {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation(() => ({
          matches: false,
          media: '',
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });
    }
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
  });

  afterEach(() => {
    container.remove();
    vi.restoreAllMocks();
  });

  it('ignores concurrent ingestFiles calls while ingesting and clamps drawer width', async () => {
    const fileA = makeCsvFile('tier1.csv', '16.5');
    const fileB = makeCsvFile('tier1.csv', '99.9');

    useBenchStore.setState({ isIngesting: true });
    await useBenchStore.getState().ingestFiles([fileB]);
    expect(useBenchStore.getState().cleanStore.tier1).toBeNull();

    useBenchStore.setState({ isIngesting: false });
    await useBenchStore.getState().ingestFiles([fileA]);
    expect(useBenchStore.getState().cleanStore.tier1?.[0]?.mae).toBe(16.5);

    useBenchStore.getState().setDrawerWidthPx(Number.NaN);
    expect(useBenchStore.getState().drawerWidthPx).toBe(540);
    useBenchStore.getState().setDrawerWidthPx(180);
    expect(useBenchStore.getState().drawerWidthPx).toBe(420);
  });

  it('isolates child render crashes inside ViewErrorBoundary and recovers on Retry View', () => {
    let shouldThrow = true;
    function UnstableView() {
      if (shouldThrow) {
        throw new Error('Injected module crash for boundary check');
      }
      return createElement('div', { 'data-testid': 'recovered' }, 'Module OK');
    }

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const root = createRoot(container);

    act(() => {
      root.render(createElement(ViewErrorBoundary, null, createElement(UnstableView)));
    });

    expect(container.textContent).toContain('View failed to render');
    expect(container.textContent).toContain('Injected module crash for boundary check');

    shouldThrow = false;
    const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry View')
    );
    expect(retryBtn).toBeDefined();

    act(() => {
      retryBtn!.click();
    });

    expect(container.querySelector('[data-testid="recovered"]')?.textContent).toBe('Module OK');
    consoleError.mockRestore();
    act(() => root.unmount());
  });

  it('recovers cleanly from interrupted resize gestures and reports unavailable clipboard without lying', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, value: 1400 });
    Object.defineProperty(navigator, 'clipboard', {
      writable: true,
      configurable: true,
      value: undefined,
    });

    await useBenchStore.getState().ingestFiles([makeCsvFile('tier1.csv', '16.5')]);
    useBenchStore.getState().openDataDrawer();

    const root = createRoot(container);
    act(() => {
      root.render(createElement(TooltipProvider, null, createElement(RightDrawer)));
    });

    const separator = document.querySelector('[role="separator"]') as HTMLElement;
    expect(separator).toBeTruthy();

    // Drag with pointer 1, attempt hijack with pointer 2 (ignored), then cancel via window blur.
    act(() => {
      dispatchPointer(separator, 'pointerdown', { pointerId: 1, clientX: 800 });
      dispatchPointer(separator, 'pointerdown', { pointerId: 2, clientX: 200 });
      dispatchPointer(separator, 'pointermove', { pointerId: 2, clientX: 100 });
      dispatchPointer(separator, 'pointermove', { pointerId: 1, clientX: 740 });
    });

    act(() => {
      window.dispatchEvent(new Event('blur'));
    });

    // Next drag after blur recovery still works and clears cleanly on lostpointercapture.
    expect(useBenchStore.getState().drawerWidthPx).toBe(600);
    act(() => {
      dispatchPointer(separator, 'pointerdown', { pointerId: 3, clientX: 700 });
      dispatchPointer(separator, 'pointermove', { pointerId: 3, clientX: 660 });
      dispatchPointer(separator, 'lostpointercapture', { pointerId: 3 });
    });
    expect(useBenchStore.getState().drawerWidthPx).toBe(640);

    // SHA-256 copy button does not claim "Copied" when navigator.clipboard is unavailable.
    const shaBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.getAttribute('aria-label')?.includes('Copy full SHA-256 checksum')
    );
    expect(shaBtn).toBeTruthy();
    await act(async () => {
      shaBtn!.click();
    });
    expect(shaBtn!.textContent).toContain('Use tooltip');
    expect(shaBtn!.textContent).not.toContain('Copied');

    act(() => root.unmount());
  });
});
