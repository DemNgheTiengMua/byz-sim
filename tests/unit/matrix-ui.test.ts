// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionConfig } from 'motion/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useBenchStore } from '@/store/useBenchStore';
import { MatrixView } from '@/views/MatrixView';

/**
 * Seam B: MatrixView (Issue #5: F4, T3, T4, T10, N5, N6, V4-06).
 * Real CSVs from B_ket_qua_do/so/ are ingested through the public store, then the view
 * is driven exactly like a user would: tabs, cell clicks, Escape.
 */

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const WORKSPACE_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(WORKSPACE_ROOT, 'B_ket_qua_do', 'so');
const ALL_FIXTURES = ['tier1.csv', 'breaking_point.csv', 'ablation.csv', 'exact_twin.csv'];
const ATTACKS = [
  'alie_z1', 'alie_z2', 'alie_z3', 'alie_z4', 'backdoor', 'gaussian', 'ipm',
  'label_flip', 'min_max', 'min_sum', 'opt_attack', 'sensor_dropout', 'sensor_scale', 'sign_flip',
];
const AGGREGATORS = [
  'bucketing', 'bulyan', 'centered_clip', 'fedavg_unweighted', 'fedavg_weighted',
  'krum', 'median', 'multi_krum', 'norm_clip', 'trimmed_mean',
];

const seedIds = (prefix: string): string[] =>
  Array.from({ length: 10 }, (_, s) => `${prefix}_s${String(s).padStart(2, '0')}`);

function fixtureFile(fileName: string): File {
  return new File([fs.readFileSync(path.join(RUNS_DIR, fileName), 'utf-8')], fileName, {
    type: 'text/csv',
  });
}

async function loadFixtures(fileNames: string[]): Promise<void> {
  await useBenchStore.getState().ingestFiles(fileNames.map(fixtureFile));
  expect(useBenchStore.getState().schemaErrors).toEqual([]);
}

async function flush(ms = 20): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

async function waitFor(check: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) return;
    await flush();
  }
}

/** Full pointer + click sequence, for tab triggers that may activate on press or on click. */
async function activate(el: Element): Promise<void> {
  await act(async () => {
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
    }
    (el as HTMLElement).click();
  });
  await flush();
}

async function clickOnce(el: Element): Promise<void> {
  await act(async () => {
    (el as HTMLElement).click();
  });
  await flush();
}

function isHidden(el: Element): boolean {
  return el.closest('[hidden]') !== null;
}

function findTab(root: ParentNode, pattern: RegExp, exclude?: RegExp): HTMLElement {
  const candidates = [
    ...root.querySelectorAll<HTMLElement>('[role="tab"]'),
    ...root.querySelectorAll<HTMLElement>('button'),
  ];
  const tab = candidates.find((el) => {
    const label = `${el.textContent ?? ''} ${el.getAttribute('aria-label') ?? ''}`.trim();
    return pattern.test(label) && !(exclude && exclude.test(label)) && !isHidden(el);
  });
  if (!tab) throw new Error(`Tab matching ${pattern} not found`);
  return tab;
}

const v3Tab = (root: ParentNode) => findTab(root, /^\s*V3\b/);
const v4Tab = (root: ParentNode) => findTab(root, /^\s*V4\b/);
const subTab = (root: ParentNode, pattern: RegExp) => findTab(root, pattern, /^\s*V[34]\b/);

/** Matrix cell buttons whose provenance tooltip (title) contains the given source id. */
function titledButtons(root: ParentNode, needle: string | RegExp): HTMLButtonElement[] {
  return [...root.querySelectorAll<HTMLButtonElement>('button[title]')].filter((b) => {
    if (isHidden(b)) return false;
    return typeof needle === 'string' ? b.title.includes(needle) : needle.test(b.title);
  });
}

function findDrillDown(): HTMLElement | null {
  const candidates = [
    ...document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-label*="Run Drill-Down"]'),
  ];
  return (
    candidates.find(
      (el) =>
        !el.hidden &&
        ((el.getAttribute('aria-label') ?? '').includes('Run Drill-Down') ||
          (el.textContent ?? '').includes('Run Drill-Down'))
    ) ?? null
  );
}

async function openDrillDownFrom(cell: Element): Promise<HTMLElement> {
  await clickOnce(cell);
  await waitFor(() => findDrillDown() !== null);
  const sheet = findDrillDown();
  expect(sheet, 'Run Drill-Down sheet should open on cell click').not.toBeNull();
  return sheet!;
}

describe('Seam B: MatrixView — V3/V4 separation & click-to-source Run Drill-Down', () => {
  let container: HTMLDivElement;
  let mountedRoot: Root | null = null;

  async function renderMatrix(): Promise<void> {
    mountedRoot = createRoot(container);
    await act(async () => {
      mountedRoot!.render(
        createElement(
          MotionConfig,
          { reducedMotion: 'always' },
          createElement(TooltipProvider, null, createElement(MatrixView))
        )
      );
    });
    await flush();
  }

  beforeEach(() => {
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
    if (typeof globalThis.IntersectionObserver === 'undefined') {
      (globalThis as Record<string, unknown>).IntersectionObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => {};
    }
  });

  afterEach(async () => {
    if (mountedRoot) {
      await act(async () => {
        mountedRoot!.unmount();
      });
      mountedRoot = null;
    }
    container.remove();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('keeps V3 and V4 strictly separated across top-level tabs', { timeout: 30000 }, async () => {
    await loadFixtures(ALL_FIXTURES);
    await renderMatrix();

    await activate(v3Tab(container));
    expect(titledButtons(container, 't1_').length).toBeGreaterThan(0);
    expect(titledButtons(container, 'et_')).toHaveLength(0);
    expect(container.textContent).not.toContain('t_32edb5c2');

    await activate(v4Tab(container));
    expect(titledButtons(container, 'et_').length).toBeGreaterThan(0);
    expect(titledButtons(container, 't1_')).toHaveLength(0);
    expect(titledButtons(container, 'bp_')).toHaveLength(0);
    expect(titledButtons(container, 'ab_')).toHaveLength(0);

    await activate(v3Tab(container));
    expect(titledButtons(container, 'et_')).toHaveLength(0);
    expect(titledButtons(container, 't1_').length).toBeGreaterThan(0);
  });

  it('renders the transposed Tier 1 matrix (14 attack rows × 10 aggregator columns) with run_id provenance on every cell (N5)', { timeout: 30000 }, async () => {
    await loadFixtures(ALL_FIXTURES);
    await renderMatrix();
    await activate(v3Tab(container));

    // N5: all 140 cells carry their source run_ids in the native title tooltip
    const cells = titledButtons(container, 't1_');
    expect(cells).toHaveLength(140);
    for (const cell of cells) {
      expect(cell.title.trim().length).toBeGreaterThan(0);
      expect(cell.title).toMatch(/t1_[a-z0-9_]+_r20_i50_s0\d/);
    }

    const krumAlie = titledButtons(container, 't1_krum_alie_z1_r20_i50_s00');
    expect(krumAlie).toHaveLength(1);
    for (const id of seedIds('t1_krum_alie_z1_r20_i50')) expect(krumAlie[0].title).toContain(id);

    // Rows are attacks: the krum × alie_z1 row also holds bucketing × alie_z1, and 10 cells in total
    const row = krumAlie[0].closest('tr, [role="row"]');
    expect(row).not.toBeNull();
    expect(row!.textContent).toContain('alie_z1');
    const rowCells = titledButtons(row!, 't1_');
    expect(rowCells).toHaveLength(10);
    expect(rowCells.some((b) => b.title.includes('t1_bucketing_alie_z1_r20_i50_s00'))).toBe(true);

    const table = krumAlie[0].closest('table, [role="table"], [role="grid"]');
    expect(table).not.toBeNull();
    const attackRows = [...table!.querySelectorAll('tr, [role="row"]')].filter(
      (r) => titledButtons(r, 't1_').length > 0
    );
    expect(attackRows).toHaveLength(14);
    for (const attack of ATTACKS) {
      expect(attackRows.some((r) => r.textContent?.includes(attack))).toBe(true);
    }

    const colHeaders = [
      ...table!.querySelectorAll('th[scope="col"], [role="columnheader"]'),
    ].filter((h) => AGGREGATORS.some((a) => h.textContent?.includes(a)));
    expect(colHeaders).toHaveLength(10);
    for (const agg of AGGREGATORS) {
      expect(colHeaders.some((h) => h.textContent?.includes(agg))).toBe(true);
    }
  });

  it('T3 → T4: krum × alie_z1 opens the Run Drill-Down with 10 raw rows + R8 blocked warning, bucketing × gaussian updates it live, Escape closes it', { timeout: 30000 }, async () => {
    await loadFixtures(ALL_FIXTURES);
    await renderMatrix();
    await activate(v3Tab(container));

    // T3
    const krumAlie = titledButtons(container, 't1_krum_alie_z1_r20_i50_s00')[0];
    expect(krumAlie).toBeDefined();
    const sheet = await openDrillDownFrom(krumAlie);
    const krumText = sheet.textContent ?? '';
    for (const id of seedIds('t1_krum_alie_z1_r20_i50')) expect(krumText).toContain(id);
    expect(krumText).toMatch(/R8/);
    expect(krumText).toMatch(/blocked|collapse/i);

    // T4: clicking another cell while the sheet is open swaps its content live
    const bucketingGaussian = titledButtons(container, 't1_bucketing_gaussian_z0_r20_i50_s00')[0];
    expect(bucketingGaussian).toBeDefined();
    await clickOnce(bucketingGaussian);
    await waitFor(() => (findDrillDown()?.textContent ?? '').includes('t1_bucketing_gaussian_z0'));
    const updated = findDrillDown();
    expect(updated).not.toBeNull();
    const bucketText = updated!.textContent ?? '';
    for (const id of seedIds('t1_bucketing_gaussian_z0_r20_i50')) expect(bucketText).toContain(id);
    expect(bucketText).not.toContain('t1_krum_alie_z1');
    expect(bucketText).not.toMatch(/R8/);

    // Escape closes the sheet
    await act(async () => {
      (updated ?? document).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });
    await waitFor(() => findDrillDown() === null);
    expect(findDrillDown()).toBeNull();
  });

  it('Breaking Point sub-tab shows the exact integer bulyan ceiling (4/22) and the 210 unflagged R4 rows with run_id tooltips', { timeout: 30000 }, async () => {
    await loadFixtures(ALL_FIXTURES);
    await renderMatrix();
    await activate(v3Tab(container));
    await activate(subTab(container, /Breaking Point/i));

    const text = container.textContent ?? '';
    expect(text).toMatch(/4\s*\/\s*22|18\.2\s*%|0\.1818/);
    expect(text).toContain('210');

    const bulyanOutOfBound = titledButtons(container, /bp_bulyan_[a-z_]+_r20_s0\d/);
    expect(bulyanOutOfBound.length).toBeGreaterThanOrEqual(1);
    const bpCells = titledButtons(container, 'bp_');
    expect(bpCells.length).toBeGreaterThanOrEqual(44); // 4 aggregators × 11 ratios for the selected attack
    for (const cell of bpCells) expect(cell.title).toMatch(/bp_[a-z_]+_r\d{2}_s0\d/);
    expect(titledButtons(container, 't1_')).toHaveLength(0);
  });

  it('Breaking Point sub-tab prompts for breaking_point.csv when it was not uploaded', { timeout: 30000 }, async () => {
    await loadFixtures(['tier1.csv', 'ablation.csv', 'exact_twin.csv']);
    await renderMatrix();
    await activate(v3Tab(container));
    await activate(subTab(container, /Breaking Point/i));

    expect(container.textContent).toContain('breaking_point.csv');
    expect(container.textContent).toMatch(/upload|drop/i);
    expect(titledButtons(container, 'bp_')).toHaveLength(0);
  });

  it('Ablation sub-tab renders the ratio × intensity heatmap and drills down to the raw rows of a cell', { timeout: 30000 }, async () => {
    await loadFixtures(ALL_FIXTURES);
    await renderMatrix();
    await activate(v3Tab(container));
    await activate(subTab(container, /Ablation/i));

    expect(container.textContent).toMatch(/ratio/i);
    expect(container.textContent).toMatch(/intensity/i);
    // one-factor-at-a-time sweep: 9 measured cells carry ab_ provenance
    expect(titledButtons(container, 'ab_fedavg_weighted_')).toHaveLength(9);

    const r80 = titledButtons(container, 'ab_fedavg_weighted_ratio_80_r80_i50_s00');
    expect(r80).toHaveLength(1);
    const sheet = await openDrillDownFrom(r80[0]);
    for (const id of seedIds('ab_fedavg_weighted_ratio_80_r80_i50')) {
      expect(sheet.textContent).toContain(id);
    }
  });

  it('V4 tab shows paired Clean/Attack MAE, Defense Price, f_used, attack_reached badges, literal null bulyan cells and the V4-06 pending card', { timeout: 30000 }, async () => {
    await loadFixtures(ALL_FIXTURES);
    await renderMatrix();
    await activate(v4Tab(container));

    const text = container.textContent ?? '';
    expect(text).toContain('Clean MAE');
    expect(text).toContain('Attack MAE');
    expect(text).toContain('Defense Price');
    expect(text).toContain('f_used');
    expect(text).toContain('attack_reached');
    // F4.4: krum reaches 1/5 seeds @0.10 and 4/5 @0.20, fedavg_weighted 5/5 (identical for every attack)
    expect(text).toMatch(/\b1\s*\/\s*5\b/);
    expect(text).toMatch(/\b4\s*\/\s*5\b/);
    expect(text).toMatch(/\b5\s*\/\s*5\b/);

    // V4-06 pending grid is declared explicitly as null
    expect(text).toContain('V4-06');
    expect(text).toContain('t_32edb5c2');
    expect(text).toMatch(/pending/i);

    // N6: out-of-bound bulyan @ 0.20 renders literal null (never 0) and stays clickable
    const nullCells = titledButtons(container, /et_bulyan_[a-z_]+_r20_s\d_(clean|attack)/);
    expect(nullCells.length).toBeGreaterThanOrEqual(1);
    const nullCell = nullCells[0];
    expect(nullCell.textContent).toContain('null');
    expect(nullCell.textContent).not.toMatch(/^\s*0(\.0+)?\s*$/);
    expect(nullCell.textContent).not.toContain('0.00');
    for (const ratio of [25, 30, 35, 40]) {
      const cell = titledButtons(container, new RegExp(`et_bulyan_[a-z_]+_r${ratio}_s\\d_`))[0];
      expect(cell).toBeDefined();
      expect(cell.textContent).toContain('null');
    }

    const attack = /et_bulyan_([a-z_]+)_r20_s\d_/.exec(nullCell.title)![1];
    const sheet = await openDrillDownFrom(nullCell);
    const sheetText = sheet.textContent ?? '';
    expect(sheetText).toContain(`et_bulyan_${attack}_r20_s0_clean`);
    expect(sheetText).toContain(`et_bulyan_${attack}_r20_s4_attack`);
    expect(sheetText).toContain('null');
  });

  it('Matrix Legend toggles open/closed and ? glossary guides exist for Exact-Twin, Defense Price, Byzantine Ceiling and attack_reached', { timeout: 30000 }, async () => {
    await loadFixtures(ALL_FIXTURES);
    await renderMatrix();

    const legendBtn = [...container.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      `${b.textContent ?? ''} ${b.getAttribute('aria-label') ?? ''}`.includes('Matrix Legend')
    );
    expect(legendBtn).toBeDefined();
    const initial = legendBtn!.getAttribute('aria-expanded');
    expect(initial === 'true' || initial === 'false').toBe(true);
    await clickOnce(legendBtn!);
    expect(legendBtn!.getAttribute('aria-expanded')).toBe(initial === 'true' ? 'false' : 'true');
    await clickOnce(legendBtn!);
    expect(legendBtn!.getAttribute('aria-expanded')).toBe(initial);

    const seenGlossary = new Set<string>();
    const collectGlossary = () => {
      for (const b of container.querySelectorAll('button[aria-label]')) {
        if (b.getAttribute('role') === 'tab' || isHidden(b)) continue;
        seenGlossary.add((b.getAttribute('aria-label') ?? '').toLowerCase());
      }
    };
    await activate(v3Tab(container));
    await activate(subTab(container, /Breaking Point/i));
    collectGlossary();
    await activate(v4Tab(container));
    collectGlossary();

    const labels = [...seenGlossary];
    for (const term of ['exact-twin', 'defense price', 'byzantine ceiling', 'attack_reached']) {
      expect(labels.some((l) => l.includes(term)), `? glossary for ${term}`).toBe(true);
    }
  });
});
