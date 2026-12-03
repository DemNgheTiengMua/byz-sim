import { AlertOctagon, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Alert from '@/components/smoothui/alert';
import SmoothButton from '@/components/smoothui/smooth-button';
import { Badge } from '@/components/ui/badge';
import { useBenchStore } from '@/store/useBenchStore';

/** Persistent top alert strip visible across all 5 views while a Fault Lab scenario is active. */
export function FaultBanner() {
  const activeFault = useBenchStore((s) => s.activeFault);
  const gateFindings = useBenchStore((s) => s.gateFindings);
  const resetToCleanState = useBenchStore((s) => s.resetToCleanState);
  const shouldReduceMotion = useReducedMotion();

  const failingGates = gateFindings.filter((g) => g.status === 'fail');

  return (
    <AnimatePresence>
      {activeFault && (
        <motion.div
          key="fault-active-banner"
          animate={{ opacity: 1, y: 0 }}
          className="pointer-events-none fixed inset-x-0 top-[140px] z-40 flex justify-center px-3 sm:px-5 lg:top-[5.25rem]"
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
          role="status"
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          <Alert
            className="pointer-events-auto w-auto max-w-[calc(100vw-1.5rem)] items-center rounded-2xl border-destructive/70 bg-card/95 px-4 py-2.5 shadow-2xl ring-1 ring-inset ring-destructive/25 backdrop-blur-md [&>[data-slot=alert-icon]]:mt-0"
            data-map-clearance="fault"
            icon={<AlertOctagon className="h-4 w-4 text-destructive-ink" />}
            variant="destructive"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold tracking-tight text-destructive-ink">
                  FAULT SIMULATION ACTIVE: {activeFault}
                </span>
                {failingGates.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {failingGates.map((g) => (
                      <Badge
                        key={g.id}
                        className="h-auto border-destructive/50 bg-destructive/15 px-1.5 py-0 font-mono text-xs text-destructive-ink"
                        variant="outline"
                      >
                        {g.id}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <SmoothButton
                className="h-9 shrink-0 gap-1.5 px-3.5 text-sm"
                onClick={resetToCleanState}
                prefix={<RotateCcw className="h-4 w-4" />}
                size="sm"
                type="button"
                variant="destructive"
              >
                Reset to Clean State
              </SmoothButton>
            </div>
          </Alert>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
