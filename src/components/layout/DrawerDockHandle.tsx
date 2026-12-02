import { useState } from 'react';
import { AlertTriangle, ChevronLeft, SlidersHorizontal } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';
import { RollingCount } from './RollingCount';

const HANDLE_SPRING = { stiffness: 420, damping: 22, mass: 0.72, type: 'spring' as const };

export function DrawerDockHandle() {
  const drawerOpen = useBenchStore((s) => s.drawerOpen);
  const setDrawerOpen = useBenchStore((s) => s.setDrawerOpen);
  const manifest = useBenchStore((s) => s.cleanStore.manifest);
  const schemaErrors = useBenchStore((s) => s.schemaErrors);
  const shouldReduceMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);

  const loadedCount = Object.keys(manifest).length;
  const errorCount = schemaErrors.length;
  const hasErrors = errorCount > 0;

  return (
    <AnimatePresence>
      {!drawerOpen && (
        <motion.button
          key="drawer-dock-handle"
          aria-label={`Open Data & Control (${loadedCount} loaded${hasErrors ? `, ${errorCount} schema error${errorCount > 1 ? 's' : ''}` : ''})`}
          className={cn(
            'group fixed bottom-5 right-5 z-40 flex cursor-pointer items-center gap-3 rounded-full border border-border bg-card/95 px-4 py-2.5 shadow-2xl ring-1 ring-inset ring-foreground/[0.04] backdrop-blur-md',
            'xl:bottom-auto xl:-right-3.5 xl:top-1/2 xl:-translate-y-1/2 xl:gap-3 xl:rounded-l-2xl xl:rounded-r-none xl:border-r-0 xl:py-3.5 xl:pl-4 xl:pr-8',
            'min-h-12 transition-colors duration-200 hover:border-brand/70 hover:bg-card xl:hover:shadow-[0_14px_34px_-10px_rgba(255,79,167,0.34)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            hasErrors && 'border-destructive/80 hover:border-destructive'
          )}
          initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 28 }}
          animate={
            shouldReduceMotion
              ? { opacity: 1 }
              : { opacity: 1, x: isHovered ? -14 : 0 }
          }
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 28 }}
          onClick={() => setDrawerOpen(true)}
          onHoverEnd={() => setIsHovered(false)}
          onHoverStart={() => setIsHovered(true)}
          title="Open Data & Control (Ctrl+.)"
          transition={shouldReduceMotion ? { duration: 0 } : HANDLE_SPRING}
          type="button"
        >
          <ChevronLeft className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-hover:-translate-x-1 group-hover:text-brand" />

          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background/90 text-brand transition-colors duration-200 group-hover:border-brand/60 group-hover:bg-brand/12">
            <SlidersHorizontal className="h-4 w-4" />
            {(hasErrors || loadedCount > 0) && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-card',
                  hasErrors ? 'bg-destructive' : 'bg-brand'
                )}
              />
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <span className="font-display text-sm font-semibold tracking-tight text-foreground sm:text-base">
              <span className="xl:hidden">Data</span>
              <span className="hidden xl:inline">Data &amp; Control</span>
            </span>
            <span
              className={cn(
                'inline-flex min-w-7 items-center justify-center rounded-md border border-border bg-background/90 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums transition-colors duration-200',
                loadedCount > 0
                  ? 'border-brand/45 text-brand'
                  : 'text-muted-foreground group-hover:border-brand/45 group-hover:text-foreground'
              )}
              title={`${loadedCount} datasets loaded`}
            >
              <RollingCount value={loadedCount} />
            </span>
            <kbd className="hidden rounded border border-border/80 bg-background/85 px-1.5 py-0.5 font-mono text-xs font-medium text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 xl:inline-block">
              Ctrl+.
            </kbd>
            {hasErrors && (
              <span
                className="inline-flex items-center gap-1 rounded-md bg-destructive px-2 py-0.5 font-mono text-xs font-semibold text-white tabular-nums"
                title={`${errorCount} schema error${errorCount > 1 ? 's' : ''}`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {errorCount}
              </span>
            )}
          </div>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
