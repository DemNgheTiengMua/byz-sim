'use client';

import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export interface SharedAxisTransitionProps {
  activeKey: string;
  children: ReactNode;
  className?: string;
}

const ENTER_EASE = [0.2, 0, 0, 1] as const;
const EXIT_EASE = [0.4, 0, 1, 1] as const;

/**
 * SharedAxisZ screen transition (SmoothUI SharedAxisZ motion grammar):
 * Outgoing view scales subtly forward and dissolves before incoming view mounts
 * (mode="wait" keeps heavy WebGL mount from swallowing the exit animation),
 * then the incoming view settles cleanly from Z-depth with zero flashy overlays.
 */
export function SharedAxisTransition({
  activeKey,
  children,
  className,
}: SharedAxisTransitionProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());

  return (
    <div className={cn('relative h-full w-full overflow-hidden', className)}>
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={activeKey}
          animate={
            shouldReduceMotion
              ? { opacity: 1 }
              : { filter: 'blur(0px)', opacity: 1, scale: 1 }
          }
          className="h-full w-full"
          exit={
            shouldReduceMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : {
                  filter: 'blur(5px)',
                  opacity: 0,
                  scale: 1.04,
                  transition: { duration: 0.26, ease: EXIT_EASE },
                }
          }
          initial={
            shouldReduceMotion
              ? { opacity: 1 }
              : { filter: 'blur(4px)', opacity: 0, scale: 0.965 }
          }
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.42, ease: ENTER_EASE }
          }
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default SharedAxisTransition;
