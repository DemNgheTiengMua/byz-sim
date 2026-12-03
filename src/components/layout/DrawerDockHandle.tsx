import { useState } from 'react';
import { PanelRightOpen } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Kbd from '@/components/smoothui/kbd';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';
import { RollingCount } from './RollingCount';

const PEEK_EASE = [0.22, 1, 0.36, 1] as const;

export function DrawerDockHandle() {
  const drawerOpen = useBenchStore((s) => s.drawerOpen);
  const setDrawerOpen = useBenchStore((s) => s.setDrawerOpen);
  const cleanStore = useBenchStore((s) => s.cleanStore);
  const schemaErrors = useBenchStore((s) => s.schemaErrors);
  const gateFindings = useBenchStore((s) => s.gateFindings);
  const activeFault = useBenchStore((s) => s.activeFault);
  const shouldReduceMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const isExpanded = isHovered || isFocused;
  const loadedCount =
    Object.keys(cleanStore.manifest).length +
    cleanStore.customCsvs.length +
    cleanStore.customJsons.length;
  const errorCount = schemaErrors.length;
  const passCount = gateFindings.filter((g) => g.status === 'pass').length;
  const failCount = gateFindings.filter((g) => g.status === 'fail').length;
  const hasErrors = errorCount > 0;
  const hasFault = activeFault !== null;
  const hasCrimsonBorder = hasErrors || hasFault;
  const hasIssueDot = hasErrors || hasFault || failCount > 0;

  const statusSummary = hasErrors
    ? `${errorCount} err`
    : failCount > 0
      ? `${passCount} pass / ${failCount} fail`
      : hasFault
        ? 'Fault active'
        : loadedCount > 0
          ? 'All clean'
          : 'No files';

  return (
    <AnimatePresence>
      {!drawerOpen && (
        <motion.button
          key="drawer-dock-handle"
          animate={{ opacity: 1 }}
          aria-label={`Open Data & Control (${loadedCount} files, ${statusSummary})`}
          className={cn(
            'group fixed top-1/2 right-0 z-50 flex -translate-y-1/2 cursor-pointer items-stretch overflow-hidden rounded-l-2xl rounded-r-none border border-r-0 border-border/85 bg-card/95 text-left shadow-[-10px_8px_28px_-8px_rgba(0,0,0,0.42)] backdrop-blur-xl',
            'transition-colors duration-200 hover:border-brand/60 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            hasCrimsonBorder && 'border-destructive/80 hover:border-destructive'
          )}
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          onBlur={() => setIsFocused(false)}
          onClick={() => {
            setIsHovered(false);
            setIsFocused(false);
            setDrawerOpen(true);
          }}
          onFocus={() => setIsFocused(true)}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          title="Open Data & Control (Ctrl+.)"
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: PEEK_EASE }}
          type="button"
        >
          {/* Peek compartment expanding LEFT of the spine on lg+ hover/focus */}
          <motion.div
            animate={isExpanded ? { opacity: 1, width: 'auto' } : { opacity: 0, width: 0 }}
            aria-hidden={!isExpanded}
            className="hidden overflow-hidden lg:flex"
            initial={false}
            transition={
              shouldReduceMotion ? { duration: 0 } : { duration: 0.2, ease: PEEK_EASE }
            }
          >
            <div className="flex flex-col justify-center border-r border-border/60 px-3.5 py-2.5 whitespace-nowrap">
              <div className="flex items-center justify-between gap-3">
                <span className="font-display text-sm font-semibold leading-none text-foreground">
                  Data &amp; Control
                </span>
                <Kbd className="h-5 px-1.5 font-mono text-xs">Ctrl+.</Kbd>
              </div>

              <div className="mt-1.5 flex items-center gap-2 font-mono text-xs tabular-nums">
                <span className="text-foreground">{loadedCount} files</span>
                <span aria-hidden="true" className="text-muted-foreground">
                  ·
                </span>
                {hasErrors ? (
                  <span className="font-semibold text-destructive-ink">{errorCount} err</span>
                ) : failCount > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <span className="text-green-ink">{passCount} pass</span>
                    <span className="text-muted-foreground">/</span>
                    <span className="font-semibold text-destructive-ink">{failCount} fail</span>
                  </span>
                ) : hasFault ? (
                  <span className="font-semibold text-destructive-ink">Fault active</span>
                ) : loadedCount > 0 ? (
                  <span className="font-medium text-green-ink">All clean</span>
                ) : (
                  <span className="text-muted-foreground">No files</span>
                )}
              </div>
            </div>
          </motion.div>

          {/* Ultra-slim vertical observatory spine anchored flush to right-0 */}
          <div className="flex w-[46px] shrink-0 flex-col items-center justify-between gap-2.5 py-3">
            <span className="relative inline-flex items-center justify-center">
              <PanelRightOpen aria-hidden="true" className="h-4 w-4 text-brand" />
              <span
                aria-hidden="true"
                className={cn(
                  'absolute -right-1.5 -top-1 h-2 w-2 rounded-full ring-2 ring-card',
                  hasIssueDot
                    ? 'bg-destructive'
                    : loadedCount > 0
                      ? 'bg-green'
                      : 'bg-muted-foreground/50'
                )}
              />
            </span>

            <span className="[writing-mode:vertical-rl] rotate-180 font-sans text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase transition-colors group-hover:text-foreground">
              DATA
            </span>

            <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
              <RollingCount value={loadedCount} />
            </span>
          </div>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
