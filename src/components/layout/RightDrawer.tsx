import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileCheck2,
  Settings,
  SlidersHorizontal,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import MorphToggle from '@/components/smoothui/morph-toggle';
import ThemeToggle from '@/components/smoothui/theme-toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { type RightDrawerTab, useBenchStore } from '@/store/useBenchStore';
import { FolderDropUpload } from './FolderDropUpload';
import { LinearUploadChecklist } from './LinearUploadChecklist';
import { RollingCount } from './RollingCount';

const MIN_DRAWER_PX = 420;
const MAX_DRAWER_FRACTION = 2 / 3;
const KEYBOARD_RESIZE_STEP_PX = 32;
const MAX_VISIBLE_SCHEMA_ERRORS = 25;
const TAB_SPRING = { stiffness: 420, damping: 34, mass: 0.8, type: 'spring' as const };
const PANEL_EASE = [0.22, 1, 0.36, 1] as const;

const DRAWER_TABS: Array<{ id: RightDrawerTab; label: string; icon: React.ReactNode }> = [
  { id: 'data', label: 'Data', icon: <Upload className="h-4 w-4" /> },
  { id: 'export', label: 'Export', icon: <Download className="h-4 w-4" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
];

export function RightDrawer() {
  const drawerOpen = useBenchStore((s) => s.drawerOpen);
  const setDrawerOpen = useBenchStore((s) => s.setDrawerOpen);
  const drawerTab = useBenchStore((s) => s.drawerTab);
  const setDrawerTab = useBenchStore((s) => s.setDrawerTab);
  const drawerWidthPx = useBenchStore((s) => s.drawerWidthPx);
  const setDrawerWidthPx = useBenchStore((s) => s.setDrawerWidthPx);

  const cleanStore = useBenchStore((s) => s.cleanStore);
  const readiness = useBenchStore((s) => s.readiness);
  const activeFault = useBenchStore((s) => s.activeFault);
  const resetToCleanState = useBenchStore((s) => s.resetToCleanState);
  const schemaErrors = useBenchStore((s) => s.schemaErrors);
  const dismissSchemaErrors = useBenchStore((s) => s.dismissSchemaErrors);
  const skippedNonDataCount = useBenchStore((s) => s.skippedNonDataCount);
  const ignoredAuxiliaryFiles = useBenchStore((s) => s.ignoredAuxiliaryFiles);
  const lastLoadTotalMs = useBenchStore((s) => s.lastLoadTotalMs);
  const isIngesting = useBenchStore((s) => s.isIngesting);
  const uploadResetKey = useBenchStore((s) => s.uploadResetKey);
  const ingestFiles = useBenchStore((s) => s.ingestFiles);
  const clearAllData = useBenchStore((s) => s.clearAllData);

  const theme = useBenchStore((s) => s.theme);
  const setTheme = useBenchStore((s) => s.setTheme);
  const mapMode = useBenchStore((s) => s.mapMode);
  const setMapMode = useBenchStore((s) => s.setMapMode);
  const pitch25D = useBenchStore((s) => s.pitch25D);
  const setPitch25D = useBenchStore((s) => s.setPitch25D);

  const shouldReduceMotion = useReducedMotion();
  const tabPillId = `drawer-tab-pill-${useId()}`;
  const [isResizing, setIsResizing] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const popupRef = useRef<HTMLDivElement>(null);
  const resizerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const liveWidthRef = useRef(drawerWidthPx);
  const dragStartRef = useRef<{ pointerId: number; x: number; startWidth: number } | null>(null);
  const rafRef = useRef<number | null>(null);

  const manifestEntries = Object.values(cleanStore.manifest);
  const totalLoadedCount =
    manifestEntries.length + cleanStore.customCsvs.length + cleanStore.customJsons.length;
  const readyViewCount = readiness.filter((r) => r.ready).length;

  const getMaxWidthPx = () =>
    typeof window === 'undefined'
      ? 960
      : Math.max(MIN_DRAWER_PX, Math.floor(window.innerWidth * MAX_DRAWER_FRACTION));

  useEffect(() => {
    liveWidthRef.current = drawerWidthPx;
  }, [drawerWidthPx]);

  const finishResize = (targetEl?: HTMLElement | null, pointerId?: number) => {
    if (!dragStartRef.current) return;
    const activePointerId = pointerId ?? dragStartRef.current.pointerId;
    dragStartRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsResizing(false);
    setDrawerWidthPx(liveWidthRef.current);
    const captureTarget = targetEl ?? resizerRef.current;
    if (captureTarget) {
      try {
        if (captureTarget.hasPointerCapture(activePointerId)) {
          captureTarget.releasePointerCapture(activePointerId);
        }
      } catch {
        // Ignore stale capture cleanup when element detaches.
      }
    }
  };

  useEffect(() => {
    if (!isResizing) return;
    const handleWindowBlur = () => finishResize();
    window.addEventListener('blur', handleWindowBlur);
    return () => window.removeEventListener('blur', handleWindowBlur);
  });

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onResize = () => {
      const clamped = Math.min(drawerWidthPx, getMaxWidthPx());
      if (clamped !== drawerWidthPx) {
        setDrawerWidthPx(Math.max(MIN_DRAWER_PX, clamped));
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [drawerWidthPx, setDrawerWidthPx]);

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Keep the first active pointer and ignore secondary touches or non-primary mouse buttons.
    if (dragStartRef.current !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture may be unavailable in synthesized test environments.
    }
    const measuredWidth = popupRef.current?.getBoundingClientRect().width;
    const currentWidth =
      measuredWidth && Number.isFinite(measuredWidth) && measuredWidth > 0
        ? measuredWidth
        : drawerWidthPx;
    dragStartRef.current = { pointerId: e.pointerId, x: e.clientX, startWidth: currentWidth };
    liveWidthRef.current = currentWidth;
    setIsResizing(true);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || e.pointerId !== dragStartRef.current.pointerId) return;
    const deltaX = dragStartRef.current.x - e.clientX;
    const nextWidth = Math.round(
      Math.max(MIN_DRAWER_PX, Math.min(getMaxWidthPx(), dragStartRef.current.startWidth + deltaX))
    );
    liveWidthRef.current = nextWidth;

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      if (popupRef.current) {
        popupRef.current.style.width = `min(100vw, ${nextWidth}px)`;
      }
    });
  };

  const handleResizePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || e.pointerId !== dragStartRef.current.pointerId) return;
    finishResize(e.currentTarget, e.pointerId);
  };

  const handleResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const maxPx = getMaxWidthPx();
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setDrawerWidthPx(Math.min(maxPx, drawerWidthPx + KEYBOARD_RESIZE_STEP_PX));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setDrawerWidthPx(Math.max(MIN_DRAWER_PX, drawerWidthPx - KEYBOARD_RESIZE_STEP_PX));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setDrawerWidthPx(MIN_DRAWER_PX);
    } else if (e.key === 'End') {
      e.preventDefault();
      setDrawerWidthPx(maxPx);
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % DRAWER_TABS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + DRAWER_TABS.length) % DRAWER_TABS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = DRAWER_TABS.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = DRAWER_TABS[nextIdx];
      setDrawerTab(targetTab.id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const maxWidthPx = getMaxWidthPx();
  const visibleSchemaErrors = schemaErrors.slice(0, MAX_VISIBLE_SCHEMA_ERRORS);
  const suppressedErrorCount = schemaErrors.length - visibleSchemaErrors.length;

  return (
    <Sheet
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          finishResize();
        }
        setDrawerOpen(nextOpen);
      }}
      open={drawerOpen}
    >
      <SheetContent
        ref={popupRef}
        className={cn(
          'flex max-w-full flex-col gap-0 border-border bg-card/95 p-0 shadow-[-20px_0_52px_-12px_rgba(0,0,0,0.35)] backdrop-blur-xl dark:shadow-[-20px_0_52px_-12px_rgba(0,0,0,0.82)] data-[side=right]:w-full data-[side=right]:sm:inset-y-auto data-[side=right]:sm:top-[76px] data-[side=right]:sm:bottom-0 data-[side=right]:sm:h-[calc(100dvh-76px)] data-[side=right]:sm:max-w-[66.67vw] data-[side=right]:sm:rounded-tl-2xl data-[side=right]:sm:border-t',
          isResizing && 'select-none transition-none'
        )}
        overlayClassName="bg-background/55 supports-backdrop-filter:backdrop-blur-md motion-reduce:transition-none"
        showCloseButton={false}
        side="right"
        style={{ width: `min(100vw, ${drawerWidthPx}px)` }}
      >
        {/* Left-edge drag & keyboard resize separator */}
        <div
          ref={resizerRef}
          aria-label="Resize Data & Control drawer"
          aria-orientation="vertical"
          aria-valuemax={maxWidthPx}
          aria-valuemin={MIN_DRAWER_PX}
          aria-valuenow={Math.round(drawerWidthPx)}
          className={cn(
            'group absolute inset-y-0 -left-1.5 z-50 hidden w-3 touch-none cursor-ew-resize items-center justify-center sm:flex',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isResizing && 'bg-brand/15'
          )}
          onKeyDown={handleResizeKeyDown}
          onLostPointerCapture={handleResizePointerEnd}
          onPointerCancel={handleResizePointerEnd}
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerEnd}
          role="separator"
          tabIndex={0}
        >
          <div
            className={cn(
              'h-14 w-1 rounded-full bg-border transition-all duration-150 group-hover:h-24 group-hover:w-1.5 group-hover:bg-brand',
              isResizing && 'h-24 w-1.5 bg-brand'
            )}
          />
        </div>

        {/* Compact Collapsible Inspector Header */}
        <SheetHeader className="flex-row items-center justify-between gap-3 border-b border-border bg-background/70 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand/40 bg-brand/12 text-brand">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <SheetTitle className="truncate font-display text-sm font-bold tracking-tight text-foreground">
                Workspace Control
              </SheetTitle>
              <SheetDescription className="truncate font-mono text-xs text-muted-foreground tabular-nums">
                {totalLoadedCount} file{totalLoadedCount === 1 ? '' : 's'} · {readyViewCount}/{readiness.length} views
                {lastLoadTotalMs !== null ? ` · ${lastLoadTotalMs.toFixed(1)}ms` : ''}
              </SheetDescription>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="hidden rounded border border-border/80 bg-background/70 px-1.5 py-0.5 font-mono text-xs text-muted-foreground sm:inline-block">
              Ctrl+.
            </span>
            <SheetClose
              render={
                <Button
                  aria-label="Close Data & Control drawer"
                  className="h-9 w-9 shrink-0 rounded-lg text-muted-foreground transition-colors hover:bg-brand/12 hover:text-brand"
                  size="icon"
                  title="Collapse panel (Esc or Ctrl+.)"
                  type="button"
                  variant="ghost"
                />
              }
            >
              <X className="h-4 w-4" />
            </SheetClose>
          </div>
        </SheetHeader>

        {/* Compact Segmented Switcher */}
        <div className="border-b border-border/80 px-5 py-2.5">
          <div
            aria-label="Drawer sections"
            className="grid w-full grid-cols-3 gap-1 rounded-full border border-border bg-background/85 p-1"
            role="tablist"
          >
            {DRAWER_TABS.map((tab, idx) => {
              const isActive = drawerTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  aria-controls={`drawer-panel-${tab.id}`}
                  aria-selected={isActive}
                  className={cn(
                    'relative z-10 flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-display text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm',
                    isActive
                      ? 'text-on-brand'
                      : 'text-muted-foreground hover:bg-brand/10 hover:text-foreground'
                  )}
                  id={`drawer-tab-${tab.id}`}
                  onClick={() => setDrawerTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  role="tab"
                  tabIndex={isActive ? 0 : -1}
                  type="button"
                >
                  {isActive && (
                    <motion.span
                      className="absolute inset-0 rounded-full bg-brand shadow-sm"
                      layoutId={tabPillId}
                      transition={shouldReduceMotion ? { duration: 0 } : TAB_SPRING}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {tab.icon}
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Focused Single-Column Control Panel */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {drawerTab === 'data' && (
            <motion.div
              key="tab-data"
              animate={{ opacity: 1, y: 0 }}
              aria-labelledby="drawer-tab-data"
              className="space-y-5 px-5 py-4"
              id="drawer-panel-data"
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              role="tabpanel"
              transition={{ duration: 0.18, ease: PANEL_EASE }}
            >
              {/* Priority Schema Errors */}
              {schemaErrors.length > 0 && (
                <section
                  aria-live="assertive"
                  className="min-w-0 space-y-2.5 rounded-xl border border-destructive/50 bg-destructive/10 p-3.5"
                  role="alert"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-destructive-ink">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Schema Errors ({schemaErrors.length})
                    </span>
                    <button
                      aria-label="Dismiss schema errors"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-destructive-ink/80 transition-colors hover:bg-destructive/15 hover:text-destructive-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={dismissSchemaErrors}
                      type="button"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <ul className="max-h-60 space-y-1.5 overflow-y-auto pr-1 text-xs">
                    {visibleSchemaErrors.map((err, idx) => (
                      <li
                        key={`${err.fileName}-${idx}`}
                        className="min-w-0 rounded-lg border border-destructive/25 bg-background/90 px-3 py-2 font-mono text-xs"
                      >
                        <div className="break-all font-semibold text-destructive-ink">
                          {err.fileName}
                          {err.rowNumber !== null ? ` · row ${err.rowNumber}` : ''}
                          {err.columnName ? ` · col "${err.columnName}"` : ''}
                        </div>
                        <div className="mt-0.5 break-words font-sans text-muted-foreground">
                          {err.message}
                        </div>
                      </li>
                    ))}
                    {suppressedErrorCount > 0 && (
                      <li className="rounded-lg border border-destructive/25 bg-background/70 px-3 py-1.5 font-mono text-xs text-destructive-ink tabular-nums">
                        +{suppressedErrorCount.toLocaleString()} more validation errors suppressed
                      </li>
                    )}
                  </ul>
                </section>
              )}

              {/* Compact Quick Drop / File Picker */}
              <section className="space-y-2">
                <FolderDropUpload
                  key={uploadResetKey}
                  compact
                  disabled={isIngesting}
                  onFilesIngest={ingestFiles}
                />

                {(skippedNonDataCount > 0 || ignoredAuxiliaryFiles.length > 0) && (
                  <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                    {skippedNonDataCount > 0 && (
                      <span className="rounded-md border border-border/70 bg-background/70 px-2 py-0.5 font-mono tabular-nums">
                        Skipped {skippedNonDataCount} non-data
                      </span>
                    )}
                    {ignoredAuxiliaryFiles.length > 0 && (
                      <span className="rounded-md border border-border/70 bg-background/70 px-2 py-0.5 font-mono tabular-nums">
                        Ignored {ignoredAuxiliaryFiles.length} auxiliary JSON
                      </span>
                    )}
                  </div>
                )}
              </section>

              {/* Dataset Slots (Linear Checklist) */}
              <div className="space-y-5">
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Dataset Slots
                    </h3>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      <RollingCount value={totalLoadedCount} /> loaded
                    </span>
                  </div>

                  <LinearUploadChecklist compact />
                </section>
              </div>
            </motion.div>
          )}

          {drawerTab === 'export' && (
            <motion.div
              key="tab-export"
              animate={{ opacity: 1, y: 0 }}
              aria-labelledby="drawer-tab-export"
              className="space-y-4 p-6"
              id="drawer-panel-export"
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              role="tabpanel"
              transition={{ duration: 0.18, ease: PANEL_EASE }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Publication Export Pipeline
                </h3>
                <Badge
                  className={cn(
                    'h-auto px-2.5 py-0.5 text-xs',
                    activeFault && 'border-destructive/50 bg-destructive/15 text-destructive-ink'
                  )}
                  variant="outline"
                >
                  {activeFault ? 'Export Locked' : 'Pending Canvas View'}
                </Badge>
              </div>

              {activeFault && (
                <div
                  className="space-y-2.5 rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-xs text-destructive-ink"
                  role="alert"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold">
                        Export Locked during active Fault Simulation ({activeFault})
                      </p>
                      <p className="text-muted-foreground">
                        Reset working data to clean verified state before exporting publication
                        figures or .data.json sidecars.
                      </p>
                    </div>
                  </div>
                  <Button
                    className="h-8"
                    onClick={resetToCleanState}
                    size="sm"
                    type="button"
                    variant="destructive"
                  >
                    Reset to Clean State
                  </Button>
                </div>
              )}

              <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-background/60">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                    <Download className="h-4 w-4 text-brand" />
                    Figure Formats
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    Vector .svg + 2x .png
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
                  <span className="text-sm font-medium text-foreground">Publication Canvas</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    Thesis White (#FFFFFF)
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                    <FileCheck2 className="h-4 w-4 text-muted-foreground" />
                    Provenance Sidecar
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    .data.json · SHA-256 + run_id
                  </span>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-muted-foreground">
                Export triggers enable automatically when an interactive Map, Matrix, or Trade-off
                figure is active on the canvas.
              </p>
            </motion.div>
          )}

          {drawerTab === 'settings' && (
            <motion.div
              key="tab-settings"
              animate={{ opacity: 1, y: 0 }}
              aria-labelledby="drawer-tab-settings"
              className="space-y-5 p-6"
              id="drawer-panel-settings"
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              role="tabpanel"
              transition={{ duration: 0.18, ease: PANEL_EASE }}
            >
              <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-background/60">
                <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">Appearance</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Zero-reload Dark / Light theme
                    </p>
                  </div>
                  <ThemeToggle
                    onThemeChange={(next) => setTheme(next === 'light' ? 'light' : 'dark')}
                    showSystem={false}
                    size="sm"
                    theme={theme}
                    variant="pill"
                  />
                </div>

                <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">Map Basemap Mode</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {mapMode === 'online'
                        ? 'Online Carto tiles (auto-fallback)'
                        : 'Offline San Diego vector (0 requests)'}
                    </p>
                  </div>
                  <MorphToggle
                    checked={mapMode === 'online'}
                    icons={{
                      on: <Wifi className="h-3 w-3 text-brand" />,
                      off: <WifiOff className="h-3 w-3 text-muted-foreground" />,
                    }}
                    label="Toggle Online Map"
                    onChange={(checked) => setMapMode(checked ? 'online' : 'offline')}
                    size="md"
                    variant="icon"
                  />
                </div>

                <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">2.5D Corridor Pitch</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {pitch25D ? '45° 2.5D perspective' : '0° top-down 2D'}
                    </p>
                  </div>
                  <MorphToggle
                    checked={pitch25D}
                    label="Toggle 2.5D Pitch"
                    onChange={setPitch25D}
                    size="md"
                    variant="morph"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/35 bg-destructive/[0.05] p-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">Reset Workspace Data</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Clears in-memory datasets only. Disk source files are never modified.
                  </p>
                </div>
                {confirmClearAll ? (
                  <div aria-label="Confirm clearing workspace data" className="flex shrink-0 items-center gap-2" role="group">
                    <Button
                      className="min-h-9"
                      onClick={() => setConfirmClearAll(false)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Cancel
                    </Button>
                    <Button
                      className="min-h-9 gap-1.5"
                      onClick={() => {
                        setConfirmClearAll(false);
                        clearAllData();
                      }}
                      size="sm"
                      type="button"
                      variant="destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Confirm Clear ({totalLoadedCount})
                    </Button>
                  </div>
                ) : (
                  <Button
                    className="min-h-9 shrink-0 gap-2"
                    disabled={totalLoadedCount === 0}
                    onClick={() => setConfirmClearAll(true)}
                    size="sm"
                    type="button"
                    variant="destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear All
                  </Button>
                )}
              </div>
            </motion.div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
