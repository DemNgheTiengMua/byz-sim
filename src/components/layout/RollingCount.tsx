import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

const DIGIT_SPRING = { stiffness: 460, damping: 32, mass: 0.65, type: 'spring' as const };

interface RollingCountProps {
  value: number;
  className?: string;
}

/** Smoothly rolls integer telemetry counters upward or downward on change. */
export function RollingCount({ value, className }: RollingCountProps) {
  const shouldReduceMotion = useReducedMotion();
  const [tracker, setTracker] = useState({ last: value, direction: 1 });

  if (value !== tracker.last) {
    setTracker({
      last: value,
      direction: value > tracker.last ? 1 : -1,
    });
  }

  if (shouldReduceMotion) {
    return <span className={cn('inline-block tabular-nums', className)}>{value}</span>;
  }

  return (
    <span
      className={cn('relative inline-flex overflow-hidden align-baseline tabular-nums', className)}
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={value}
          animate={{ opacity: 1, y: 0 }}
          className="inline-block"
          exit={{ opacity: 0, y: tracker.direction * -10 }}
          initial={{ opacity: 0, y: tracker.direction * 10 }}
          transition={DIGIT_SPRING}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
