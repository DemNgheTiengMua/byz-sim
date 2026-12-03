"use client";

import SmoothButton from "@/components/smoothui/smooth-button";
import { cn } from "@/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export type ExpandableNavbarItem = {
  icon?: ReactNode;
  id: string;
  label: string;
  panel: ReactNode;
};

export type ExpandableNavbarProps = {
  actions?: ReactNode;
  ariaLabel?: string;
  className?: string;
  closeDelay?: number;
  items: ExpandableNavbarItem[];
  onOpenChange?: (id: string | null) => void;
  openId?: string | null;
  openOnHover?: boolean;
  width?: number | string;
};

const DEFAULT_CLOSE_DELAY = 200;
const SLIDE_DISTANCE = 16;
const HEIGHT_SPRING = { bounce: 0.08, duration: 0.3, type: "spring" as const };
const PANEL_TRANSITION = {
  duration: 0.2,
  ease: [0.645, 0.045, 0.355, 1] as [number, number, number, number],
};

export default function ExpandableNavbar({
  actions,
  ariaLabel = "Expandable navigation",
  items,
  openId: controlledOpenId,
  onOpenChange,
  openOnHover = true,
  closeDelay = DEFAULT_CLOSE_DELAY,
  width = "min(420px, calc(100vw - 24px))",
  className,
}: ExpandableNavbarProps) {
  const shouldReduceMotion = useReducedMotion();
  const generatedId = useId();
  const navRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const visiblePanelRef = useRef<HTMLDivElement>(null);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousIndexRef = useRef(-1);
  const openedByHoverRef = useRef<{ at: number; id: string } | null>(null);

  const [internalOpenId, setInternalOpenId] = useState<string | null>(null);
  const [height, setHeight] = useState<number | "auto">(0);
  const [direction, setDirection] = useState(1);

  const isControlled = controlledOpenId !== undefined;
  const openId = isControlled ? controlledOpenId : internalOpenId;
  const activeIndex = items.findIndex((item) => item.id === openId);
  const activeItem = activeIndex >= 0 ? items[activeIndex] : null;

  const setOpenId = useCallback(
    (id: string | null) => {
      if (!isControlled) {
        setInternalOpenId(id);
      }
      onOpenChange?.(id);
    },
    [isControlled, onOpenChange]
  );

  useEffect(() => {
    if (activeIndex >= 0) {
      if (previousIndexRef.current >= 0) {
        setDirection(activeIndex > previousIndexRef.current ? 1 : -1);
      }
      previousIndexRef.current = activeIndex;
    }
  }, [activeIndex]);

  useLayoutEffect(() => {
    const measureNode = measureRef.current;
    if (!measureNode) {
      return;
    }
    const measured = measureNode.scrollHeight;
    const nextHeight: number | "auto" = activeItem
      ? measured > 0
        ? measured
        : "auto"
      : 0;

    setHeight((previousHeight) => {
      if (previousHeight === "auto" && visiblePanelRef.current) {
        const snapshot = visiblePanelRef.current.getBoundingClientRect();
        if (snapshot.height > 0 && typeof nextHeight === "number") {
          requestAnimationFrame(() => setHeight(nextHeight));
          return snapshot.height;
        }
      }
      return nextHeight;
    });
  }, [activeItem]);

  const clearCloseTimeout = useCallback(() => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    clearCloseTimeout();
    closeTimeoutRef.current = setTimeout(() => {
      setOpenId(null);
    }, closeDelay);
  }, [clearCloseTimeout, closeDelay, setOpenId]);

  useEffect(() => clearCloseTimeout, [clearCloseTimeout]);

  const handleItemEnter = (id: string) => {
    if (!openOnHover) {
      return;
    }
    clearCloseTimeout();
    if (openId !== id) {
      openedByHoverRef.current = { at: Date.now(), id };
      setOpenId(id);
    }
  };

  const handlePanelLeave = () => {
    if (!openOnHover) {
      return;
    }
    openedByHoverRef.current = null;
    scheduleClose();
  };

  const handleItemClick = (id: string) => {
    clearCloseTimeout();
    const recentHover = openedByHoverRef.current;
    if (
      openId === id &&
      recentHover?.id === id &&
      Date.now() - recentHover.at < 400
    ) {
      openedByHoverRef.current = null;
      return;
    }
    openedByHoverRef.current = null;
    setOpenId(openId === id ? null : id);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && openId !== null) {
      event.preventDefault();
      event.stopPropagation();
      setOpenId(null);
    }
  };

  const handleBlurCapture = (event: FocusEvent<HTMLDivElement>) => {
    const nextFocused = event.relatedTarget as Node | null;
    if (!(nextFocused && navRef.current?.contains(nextFocused))) {
      setOpenId(null);
    }
  };

  useEffect(() => {
    if (!openId) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) {
        setOpenId(null);
      }
    };

    const handleDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpenId(null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleDocumentKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleDocumentKeyDown, true);
    };
  }, [openId, setOpenId]);

  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        "relative max-w-full rounded-2xl border border-border bg-card/90 text-card-foreground shadow-lg backdrop-blur-md",
        className
      )}
      onBlurCapture={handleBlurCapture}
      onKeyDown={handleKeyDown}
      onPointerLeave={handlePanelLeave}
      ref={navRef}
      style={{ width }}
    >
      <div className="flex items-center justify-between gap-1.5 p-1.5">
        <ul className="flex min-w-0 items-center gap-1">
          {items.map((item) => {
            const isOpen = item.id === openId;
            const panelId = `expandable-navbar-${generatedId}-${item.id}`;
            return (
              <li key={item.id}>
                <SmoothButton
                  aria-controls={panelId}
                  aria-expanded={isOpen}
                  className={cn(
                    "h-10 rounded-xl px-2.5 text-sm font-medium sm:px-3",
                    isOpen
                      ? "bg-brand/15 text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  onClick={() => handleItemClick(item.id)}
                  onFocus={() => handleItemEnter(item.id)}
                  onPointerEnter={() => handleItemEnter(item.id)}
                  type="button"
                  variant="ghost"
                >
                  {item.icon}
                  <span>{item.label}</span>
                </SmoothButton>
              </li>
            );
          })}
        </ul>

        {actions ? (
          <div className="flex shrink-0 items-center gap-1.5 border-l border-border/70 pl-1.5">
            {actions}
          </div>
        ) : null}
      </div>

      <motion.div
        animate={{
          height: shouldReduceMotion ? (activeItem ? "auto" : 0) : height,
        }}
        className="overflow-hidden"
        initial={false}
        onAnimationComplete={() => {
          if (activeItem) {
            setHeight("auto");
          }
        }}
        transition={shouldReduceMotion ? { duration: 0 } : HEIGHT_SPRING}
      >
        <div className="relative" ref={visiblePanelRef}>
          <AnimatePresence custom={direction} initial={false} mode="wait">
            {activeItem ? (
              <motion.div
                animate={{ opacity: 1, x: 0 }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 0, transition: { duration: 0 } }
                    : { opacity: 0, x: direction * -SLIDE_DISTANCE }
                }
                id={`expandable-navbar-${generatedId}-${activeItem.id}`}
                initial={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, x: direction * SLIDE_DISTANCE }
                }
                key={activeItem.id}
                role="region"
                transition={
                  shouldReduceMotion ? { duration: 0 } : PANEL_TRANSITION
                }
              >
                <div className="border-t border-border/60 p-3.5 sm:p-4">
                  {activeItem.panel}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </motion.div>

      {/* Hidden inert mirror placed after the visible panel so width matches
          and screen readers / queries always target the visible panel first. */}
      <div
        aria-hidden="true"
        className="pointer-events-none invisible absolute inset-x-0 top-0"
        inert
        ref={measureRef}
      >
        <div className="border-t border-border/60 p-3.5 sm:p-4">
          {activeItem?.panel}
        </div>
      </div>
    </nav>
  );
}
