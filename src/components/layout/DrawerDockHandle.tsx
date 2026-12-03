import { useState } from 'react';
import { AlertTriangle, SlidersHorizontal } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Kbd from '@/components/smoothui/kbd';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';
import { RollingCount } from './RollingCount';

const HANDLE_SPRING = { stiffness: 420, damping: 22, mass: 0.72, type: 'spring' as const };

export function DrawerDockHandle() {
  const drawerOpen = useBenchStore((s) => s.drawerOpen);
  const setDrawerOpen = useBenchStore((s) => s.setDrawerOpen);
  const cleanStore = useBenchStore((s) => s.cleanStore);
  const schemaErrors = useBenchStore((s) => s.schemaErrors);
  const shouldReduceMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);

  const loadedCount =
    Object.keys(cleanStore.manifest).length +
    cleanStore.customCsvs.length +
    cleanStore.customJsons.length;
  const errorCount = schemaErrors.length;
  const hasErrors = errorCount > 0;

  return (
    <AnimatePresence>
      {!drawerOpen && (
        <motion.button
          key="drawer-dock-handle"
          aria-label={`Open Data & Control (${loadedCount} loaded${hasErrors ? `, ${errorCount} schema error${errorCount > 1 ? 's' : ''}` : ''})`}
          className={cn(
            'group fixed top-3 right-3.5 z-50 flex min-h-[52px] cursor-pointer items-center gap-2 rounded-full border border-border/80 bg-card/90 p-1.5 pr-3 text-sm shadow-sm backdrop-blur-md sm:top-3.5 sm:right-5',
            'transition-colors duration-200 hover:border-brand/70 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            hasErrors && 'border-destructive/80 hover:border-destructive'
          )}
          initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
          animate={
            shouldReduceMotion
              ? { opacity: 1 }
              : { opacity: 1, y: isHovered ? -1 : 0 }
          }
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
          onClick={() => setDrawerOpen(true)}
          onHoverEnd={() => setIsHovered(false)}
          onHoverStart={() => setIsHovered(true)}
          title="Open Data & Control (Ctrl+.)"
          transition={shouldReduceMotion ? { duration: 0 } : HANDLE_SPRING}
          type="button"
        >
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/70 bg-background/85 text-brand transition-colors duration-200 group-hover:border-brand/60 group-hover:bg-brand/12">
            <SlidersHorizontal className="h-4 w-4" />
            {(hasErrors || loadedCount > 0) && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute right-0.5 top-0.5 h-2 w-2 rounded-full ring-2 ring-card',
                  hasErrors ? 'bg-destructive' : 'bg-brand'
                )}
              />
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="font-display text-sm font-semibold tracking-tight text-foreground">
              <span className="xl:hidden">Data</span>
              <span className="hidden xl:inline">Data &amp; Control</span>
            </span>
            <span
              className={cn(
                'inline-flex min-w-7 items-center justify-center rounded-full border border-border bg-background/90 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums transition-colors duration-200',
                loadedCount > 0
                  ? 'border-brand/45 text-brand'
                  : 'text-muted-foreground group-hover:border-brand/45 group-hover:text-foreground'
              )}
              title={`${loadedCount} datasets loaded`}
            >
              <RollingCount value={loadedCount} />
            </span>
            <Kbd className="hidden h-6 px-2 font-mono text-xs xl:inline-flex">
              Ctrl+.
            </Kbd>
            {hasErrors && (
              <span
                className="inline-flex items-center gap-1 rounded-md border border-destructive/50 bg-destructive/15 px-2 py-0.5 font-mono text-xs font-semibold text-destructive-ink tabular-nums"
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
