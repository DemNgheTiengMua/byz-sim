// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionConfig } from 'motion/react';
import { FaultBanner } from '@/components/layout/FaultBanner';
import { RightDrawer } from '@/components/layout/RightDrawer';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useBenchStore } from '@/store/useBenchStore';
import { FaultLabView } from '@/views/FaultLabView';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeCsvFile(name: string, content: string): File {
  return new File([content], name, { type: 'text/csv' });
}

const SAMPLE_TIER1 =
  'run_id,aggregator,attack,ratio,intensity,seed,r_conv,mae,rmse,mean_magnitude,worst_client_mae,p90_client_mae,wall_s,invalid\n' +
  Array.from(
    { length: 10 },
    (_, s) =>
      `t1_fedavg_weighted_sign_flip_r20_i50_s0${s},fedavg_weighted,sign_flip,0.2,0.5,${s},95,${(16.5 + s * 0.1).toFixed(4)},25.5,0.01,19.1,18.9,1.2,0`
  ).join('\n') +
  '\n';

const SAMPLE_EXACT_TWIN =
  'aggregator,attack,ratio,seed,arm,mae,mae_train,f_used,attack_reached,wall_s,n_clients\n' +
  'fedavg_weighted,sign_flip,0.2,0,clean,14.659,14.596,5,0,0.03,22\n' +
  'fedavg_weighted,sign_flip,0.2,0,attack,16.92,15.81,5,1,0.03,22\n';

const SAMPLE_CUSTOM_CSV =
  'experiment,accuracy_score,n_trials,wall_s\n' +
  'exp_alpha,91.425,12,0.84\n' +
  'exp_beta,88.105,12,0.91\n';

describe('Seam 4: FaultLabView, FaultBanner, and RightDrawer Export Guard', () => {
  let container: HTMLDivElement;
  let mountedRoot: Root | null = null;

  beforeEach(async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    useBenchStore.getState().clearAllData();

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

    await useBenchStore.getState().ingestFiles([
      makeCsvFile('tier1.csv', SAMPLE_TIER1),
      makeCsvFile('exact_twin.csv', SAMPLE_EXACT_TWIN),
    ]);
  });

  afterEach(() => {
    if (mountedRoot) {
      act(() => mountedRoot!.unmount());
      mountedRoot = null;
    }
    vi.useRealTimers();
    container.remove();
    vi.restoreAllMocks();
  });

  it('omits simulation triggers, dynamically tests R7 claims, preserves Restore Draft, and enforces FaultBanner + Export guard', async () => {
    const originalSha = useBenchStore.getState().cleanStore.manifest.exact_twin?.sha256;

    useBenchStore.getState().setDrawerTab('export');
    useBenchStore.getState().setDrawerOpen(true);

    mountedRoot = createRoot(container);
    act(() => {
      mountedRoot!.render(
        createElement(
          MotionConfig,
          { reducedMotion: 'always' },
          createElement(
            TooltipProvider,
            null,
            createElement('div', null, [
              createElement(FaultBanner, { key: 'banner' }),
              createElement(FaultLabView, { key: 'lab' }),
              createElement(RightDrawer, { key: 'drawer' }),
            ])
          )
        )
      );
    });

    expect(container.querySelectorAll('[data-fault-trigger]')).toHaveLength(0);
    expect(container.textContent).not.toContain('In-Memory Fault Scenarios');
    expect(container.textContent).not.toContain('FAULT SIMULATION ACTIVE');
    expect(container.textContent).toContain('Integrity & Paper Claims');
    expect(container.textContent).toContain('Dataset Integrity Checks');
    expect(container.textContent).not.toContain('SCHEMA + R1-R6, R8');
    expect(container.textContent).toContain('tier1.csv');
    expect(container.textContent).toContain('exact_twin.csv');

    // Empty prose hides Verification Preview
    expect(container.textContent).not.toContain('Verification Preview');

    // R7 should not duplicate as a card in the upper Dataset Integrity Checks grid
    expect(container.querySelector('[data-gate-card="R7"]')).toBeNull();
    expect(container.querySelector('[data-gate-card="R2"]')).toBeTruthy();

    // PASS cards (R2) collapse What & Why by default; IDLE cards (R4) have no opacity-80
    const r2Card = container.querySelector('[data-gate-card="R2"]')!;
    const r2WhatWhyBtn = Array.from(r2Card.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('What & Why')
    );
    expect(r2WhatWhyBtn).toBeTruthy();
    expect(r2WhatWhyBtn!.getAttribute('aria-expanded')).toBe('false');
    expect(r2Card.textContent).not.toContain('What it checks:');

    act(() => {
      r2WhatWhyBtn!.click();
    });
    expect(r2WhatWhyBtn!.getAttribute('aria-expanded')).toBe('true');
    expect(r2Card.textContent).toContain('What it checks:');

    const idleCard = container.querySelector('[data-gate-card="R4"]');
    expect(idleCard).toBeTruthy();
    expect(idleCard!.className).not.toContain('opacity-80');

    // Explain all rules opens What & Why across IDLE cards too
    const explainAllBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Explain all rules')
    );
    expect(explainAllBtn).toBeTruthy();
    act(() => {
      explainAllBtn!.click();
    });
    expect(explainAllBtn!.getAttribute('aria-pressed')).toBe('true');
    expect(idleCard!.textContent).toContain('What it checks:');
    act(() => {
      explainAllBtn!.click();
    });
    expect(explainAllBtn!.getAttribute('aria-pressed')).toBe('false');

    // Editing custom prose, then clicking Try Example Claim generates dynamic claim without hardcoded 14.607
    act(() => {
      useBenchStore.getState().auditProse('Baseline MAE is 14.659 across 22 clients.');
    });

    const sampleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Try Example Claim')
    );
    expect(sampleBtn).toBeTruthy();
    act(() => {
      sampleBtn!.click();
    });

    expect(container.textContent).toContain('Verification Preview');
    const untraceableEls = container.querySelectorAll('[data-prose-status="untraceable"]');
    const matchedEls = container.querySelectorAll('[data-prose-status="matched"]');
    expect(untraceableEls.length).toBeGreaterThanOrEqual(1);
    expect(matchedEls.length).toBeGreaterThanOrEqual(1);
    expect(container.textContent).toContain('Extracted Claims Ledger');
    expect(container.textContent).toContain('Not in loaded files');
    expect(useBenchStore.getState().gateFindings.find((g) => g.id === 'R7')?.status).toBe('fail');

    // Ledger table accessibility & mobile scroll attributes
    const ledgerTable = container.querySelector('table[aria-labelledby="r7-ledger-heading"]');
    expect(ledgerTable).toBeTruthy();
    expect(ledgerTable!.className).toContain('min-w-[560px]');
    const colHeaders = Array.from(ledgerTable!.querySelectorAll('th'));
    expect(colHeaders).toHaveLength(3);
    expect(colHeaders.every((th) => th.getAttribute('scope') === 'col')).toBe(true);
    expect(container.querySelector('[data-match-kind="metric"]')).toBeTruthy();

    // Editing a character should NOT wipe Restore Draft
    act(() => {
      useBenchStore.getState().auditProse(`${useBenchStore.getState().proseInput} `);
    });
    const restoreBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Restore Draft')
    );
    expect(restoreBtn).toBeTruthy();
    act(() => {
      restoreBtn!.click();
    });
    expect(useBenchStore.getState().gateFindings.find((g) => g.id === 'R7')?.status).toBe('pass');
    expect(container.querySelectorAll('[data-prose-status="untraceable"]')).toHaveLength(0);
    expect(container.querySelector('[data-match-kind="metric"]')?.textContent).toBe('Metric');
    expect(container.querySelector('[data-match-kind="metadata"]')?.textContent).toBe(
      'Count / Metadata'
    );

    // Store-level safety guard (FaultBanner + Export lock + Reset) + FAIL card opens What & Why by default
    act(() => {
      useBenchStore.getState().injectFault('F5.1');
    });
    expect(container.textContent).toContain('FAULT SIMULATION ACTIVE: F5.1');
    expect(useBenchStore.getState().gateFindings.find((g) => g.id === 'R1')?.status).toBe('fail');
    expect(document.body.textContent).toContain('Export Locked');

    // R1 is FAIL -> What & Why should be open by default
    const failingR1Card = container.querySelector('[data-gate-card="R1"]')!;
    const failingR1Btn = Array.from(failingR1Card.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('What & Why')
    );
    expect(failingR1Btn!.getAttribute('aria-expanded')).toBe('true');
    expect(failingR1Card.textContent).toContain('What it checks:');

    const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reset to Clean State')
    );
    expect(resetBtn).toBeTruthy();
    await act(async () => {
      resetBtn!.click();
      await new Promise((r) => setTimeout(r, 250));
    });

    expect(useBenchStore.getState().activeFault).toBeNull();
    expect(useBenchStore.getState().cleanStore.manifest.exact_twin?.sha256).toBe(originalSha);
    expect(container.textContent).not.toContain('FAULT SIMULATION ACTIVE');
    expect(document.body.textContent).not.toContain('Export Locked');
  });

  it('displays arbitrary customCsvs in scope, verifies R7 against them, toggles +N more samples with aria-expanded, and handles Copy Report fallback', async () => {
    useBenchStore.getState().clearAllData();
    await useBenchStore
      .getState()
      .ingestFilesIntoSlot([makeCsvFile('custom_ablation_study.csv', SAMPLE_CUSTOM_CSV)], 'custom');

    // Also verify +N more samples toggle when a failing gate has > 3 sampleRefs
    useBenchStore.setState({
      gateFindings: useBenchStore.getState().gateFindings.map((g) =>
        g.id === 'R2'
          ? {
              ...g,
              status: 'fail',
              summary: 'Duplicate rows detected in custom_ablation_study.csv.',
              affectedCount: 5,
              sampleRefs: ['row1', 'row2', 'row3', 'row4', 'row5'],
            }
          : g
      ),
    });

    mountedRoot = createRoot(container);
    act(() => {
      mountedRoot!.render(
        createElement(
          MotionConfig,
          { reducedMotion: 'always' },
          createElement(TooltipProvider, null, createElement(FaultLabView))
        )
      );
    });

    expect(container.textContent).toContain('custom_ablation_study.csv');
    expect(container.textContent).toContain('2 rows');

    // +N more samples button has aria-expanded and toggles extra refs
    const moreBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Show +2 more samples')
    );
    expect(moreBtn).toBeTruthy();
    expect(moreBtn!.getAttribute('aria-expanded')).toBe('false');
    act(() => {
      moreBtn!.click();
    });
    expect(moreBtn!.getAttribute('aria-expanded')).toBe('true');
    expect(container.textContent).toContain('row5');

    // Try Example Claim uses customCsvs data
    const sampleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Try Example Claim')
    );
    expect(sampleBtn).toBeTruthy();
    act(() => {
      sampleBtn!.click();
    });
    expect(useBenchStore.getState().proseInput).toContain('custom_ablation_study.csv');
    expect(useBenchStore.getState().proseInput).toContain('91.425');
    expect(container.querySelectorAll('[data-prose-status="matched"]').length).toBeGreaterThanOrEqual(
      1
    );

    // Clipboard blocked -> shows Clipboard Blocked + Download .md, and resets after 3000ms
    vi.useFakeTimers();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new Error('Permission denied')),
      },
    });

    const copyBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Copy Report')
    );
    expect(copyBtn).toBeTruthy();
    await act(async () => {
      copyBtn!.click();
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Clipboard Blocked');
    expect(container.textContent).toContain('Download .md');

    act(() => {
      vi.advanceTimersByTime(3100);
    });
    expect(container.textContent).toContain('Copy Report');
    expect(container.textContent).toContain('Download .md');
  });
});
