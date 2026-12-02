'use client';

import { type ReactNode, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export interface ZoomWashTransitionProps {
  activeKey: string;
  children: ReactNode;
  className?: string;
  washClassName?: string;
}

const ENTER_EASE = [0.22, 1, 0.36, 1] as const;
const EXIT_EASE = [0.4, 0, 0.2, 1] as const;

export function ZoomWashTransition({
  activeKey,
  children,
  className,
  washClassName,
}: ZoomWashTransitionProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());

  const [transitionState, setTransitionState] = useState({
    lastKey: activeKey,
    cycle: 0,
  });

  if (transitionState.lastKey !== activeKey) {
    setTransitionState((prev) => ({
      lastKey: activeKey,
      cycle: prev.cycle + 1,
    }));
  }

  return (
    <div className={cn('relative h-full w-full overflow-hidden', className)}>
      <AnimatePresence initial={false} mode="sync">
        <motion.div
          key={activeKey}
          animate={{ opacity: 1, scale: 1 }}
          className="absolute inset-0 h-full w-full"
          exit={
            shouldReduceMotion
              ? { opacity: 0, pointerEvents: 'none', transition: { duration: 0 } }
              : {
                  opacity: 0,
                  scale: 1.06,
                  filter: 'blur(6px)',
                  pointerEvents: 'none',
                  transition: { duration: 0.3, ease: EXIT_EASE },
                }
          }
          initial={
            shouldReduceMotion
              ? { opacity: 1, scale: 1 }
              : { opacity: 0, scale: 0.96 }
          }
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.36, ease: ENTER_EASE }
          }
        >
          {children}
        </motion.div>
      </AnimatePresence>

      {!shouldReduceMotion && transitionState.cycle > 0 && (
        <motion.div
          key={`zoom-wash-veil-${transitionState.cycle}`}
          animate={{ opacity: [0, 0.72, 0], scale: [0.92, 1.03, 1.1] }}
          aria-hidden="true"
          className={cn(
            'pointer-events-none fixed inset-0 z-40 bg-[radial-gradient(circle_at_center,color-mix(in_oklab,var(--brand)_20%,transparent)_0%,color-mix(in_oklab,var(--brand)_7%,transparent)_44%,transparent_72%)]',
            washClassName
          )}
          initial={{ opacity: 0, scale: 0.92 }}
          transition={{ duration: 0.44, times: [0, 0.3, 1], ease: ENTER_EASE }}
        />
      )}
    </div>
  );
}

export default ZoomWashTransition;
