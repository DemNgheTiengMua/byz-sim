import { useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  Database,
  ShieldCheck,
  SlidersHorizontal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Kbd from '@/components/smoothui/kbd';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';
import { RollingCount } from './RollingCount';

const HANDLE_SPRING = { stiffness: 420, damping: 26, mass: 0.72, type: 'spring' as const };

export function DrawerDockHandle() {
  const drawerOpen = useBenchStore((s) => s.drawerOpen);
  const setDrawerOpen = useBenchStore((s) => s.setDrawerOpen);
  const cleanStore = useBenchStore((s) => s.cleanStore);
  const schemaErrors = useBenchStore((s) => s.schemaErrors);
  const gateFindings = useBenchStore((s) => s.gateFindings);
  const activeFault = useBenchStore((s) => s.activeFault);
  const mapMode = useBenchStore((s) => s.mapMode);
  const shouldReduceMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);

  const loadedCount =
    Object.keys(cleanStore.manifest).length +
    cleanStore.customCsvs.length +
    cleanStore.customJsons.length;
  const errorCount = schemaErrors.length;
  const failCount = gateFindings.filter((g) => g.status === 'fail').length;
  const hasErrors = errorCount > 0;
  const hasFault = activeFault !== null;
  const hasAlert = hasErrors || hasFault;

  const statusSummary = hasErrors
    ? `${errorCount} schema error${errorCount > 1 ? 's' : ''}`
    : failCount > 0
      ? `${failCount} integrity fail${failCount > 1 ? 's' : ''}`
      : hasFault
        ? `fault ${activeFault}`
        : loadedCount > 0
          ? 'clean'
          : 'idle';

  return (
    <div className="pointer-events-none fixed top-1/2 right-0 z-50 -translate-y-1/2 overflow-hidden py-3 pl-4">
      <AnimatePresence>
        {!drawerOpen && (
          <motion.button
            key="drawer-dock-handle"
            aria-label={`Open Data & Control (${loadedCount} files, ${statusSummary}, ${mapMode})`}
            className={cn(
              'group pointer-events-auto flex cursor-pointer items-stretch gap-2 rounded-l-2xl rounded-r-none border border-r-0 border-border/85 bg-card/95 py-2.5 pl-2 pr-2.5 text-left text-sm shadow-[-12px_10px_32px_-8px_rgba(0,0,0,0.45)] backdrop-blur-xl lg:gap-2.5 lg:py-2.5 lg:pl-2.5 lg:pr-3.5',
              'transition-colors duration-200 hover:border-brand/70 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              hasAlert && 'border-destructive/80 hover:border-destructive'
            )}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 1, x: isHovered ? -3 : 0 }
            }
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
            onClick={() => setDrawerOpen(true)}
            onHoverEnd={() => setIsHovered(false)}
            onHoverStart={() => setIsHovered(true)}
            title="Open Data & Control (Ctrl+.)"
            transition={shouldReduceMotion ? { duration: 0 } : HANDLE_SPRING}
            type="button"
          >
            {/* Luminous left-edge accent grip rail */}
            <span
              aria-hidden="true"
              className={cn(
                'w-[3px] shrink-0 rounded-full transition-colors duration-200',
                hasAlert
                  ? 'bg-destructive'
                  : 'bg-brand/80 group-hover:bg-brand'
              )}
            />

            {/* Compact mobile/tablet (<lg) narrow edge tab */}
            <div className="flex flex-col items-center gap-1 lg:hidden">
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4 text-brand" />
              <div className="flex items-center gap-1">
                <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                  <RollingCount value={loadedCount} />
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-2 w-2 rounded-full',
                    hasAlert || failCount > 0
                      ? 'bg-destructive'
                      : loadedCount > 0
                        ? 'bg-green'
                        : 'bg-muted-foreground/60'
                  )}
                />
              </div>
            </div>

            {/* Desktop (lg+) bespoke observatory pull-tab with live telemetry */}
            <div className="hidden min-w-0 flex-col gap-1.5 lg:flex">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal aria-hidden="true" className="h-4 w-4 shrink-0 text-brand" />
                  <span className="whitespace-nowrap font-display text-sm font-semibold leading-none tracking-tight text-foreground">
                    Data &amp; Control
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <ChevronLeft
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:-translate-x-0.5 group-hover:text-brand motion-reduce:transition-none"
                  />
                  <Kbd className="hidden h-5 px-1.5 font-mono text-xs xl:inline-flex">
                    Ctrl+.
                  </Kbd>
                </div>
              </div>

              <div className="flex items-center gap-2 border-t border-border/60 pt-1.5 font-mono text-xs leading-none tabular-nums">
                <span className="inline-flex items-center gap-1 text-foreground">
                  <Database aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-brand-ink" />
                  <RollingCount value={loadedCount} />
                  <span className="text-muted-foreground">files</span>
                </span>

                <span aria-hidden="true" className="h-3 w-px bg-border/80" />

                {hasErrors ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-destructive-ink">
                    <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    {errorCount} err
                  </span>
                ) : failCount > 0 || hasFault ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-destructive-ink">
                    <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    {failCount > 0 ? `${failCount} fail` : 'Fault'}
                  </span>
                ) : loadedCount > 0 ? (
                  <span className="inline-flex items-center gap-1 font-medium text-green-ink">
                    <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    Clean
                  </span>
                ) : (
                  <span className="text-muted-foreground">Idle</span>
                )}

                <span aria-hidden="true" className="h-3 w-px bg-border/80" />

                {mapMode === 'online' ? (
                  <span className="inline-flex items-center gap-1 text-foreground">
                    <Wifi aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-brand-ink" />
                    Online
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    <WifiOff aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    Offline
                  </span>
                )}
              </div>
            </div>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
