"use client";

import SmoothButton from "@/components/smoothui/smooth-button";
import { cn } from "@/lib/utils";
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from "motion/react";
import { type ReactNode, type RefObject, useId, useState } from "react";

export type FloatingNavbarItem = {
  href?: string;
  icon?: ReactNode;
  id: string;
  label: string;
  onSelect?: () => void;
};

export type FloatingNavbarProps = {
  actions?: ReactNode;
  activeId?: string;
  blur?: boolean;
  className?: string;
  containerRef?: RefObject<HTMLElement | null>;
  hideOnScroll?: boolean;
  items: FloatingNavbarItem[];
  logo?: ReactNode;
  onActiveChange?: (id: string) => void;
  position?: "top" | "bottom";
  scrollThreshold?: number;
};

const DEFAULT_SCROLL_THRESHOLD = 24;
const SHRINK_SCROLL_DISTANCE = 120;
const HIDE_DISTANCE = 16;
const NAV_SPRING = { bounce: 0.1, duration: 0.25, type: "spring" as const };
const HIDE_TRANSITION = {
  duration: 0.25,
  ease: [0.645, 0.045, 0.355, 1] as [number, number, number, number],
};

export default function FloatingNavbar({
  items,
  activeId: controlledActiveId,
  onActiveChange,
  logo,
  actions,
  hideOnScroll = true,
  scrollThreshold = DEFAULT_SCROLL_THRESHOLD,
  blur = true,
  position = "top",
  containerRef,
  className,
}: FloatingNavbarProps) {
  const shouldReduceMotion = useReducedMotion();
  const generatedId = useId();
  const pillLayoutId = `floating-navbar-pill-${generatedId}`;

  const [internalActiveId, setInternalActiveId] = useState(items[0]?.id ?? "");
  const [isHidden, setIsHidden] = useState(false);
  const [isShrunk, setIsShrunk] = useState(false);

  const isControlled = controlledActiveId !== undefined;
  const activeId = isControlled ? controlledActiveId : internalActiveId;

  const { scrollY } = useScroll(
    containerRef
      ? { container: containerRef as RefObject<HTMLElement> }
      : undefined
  );

  useMotionValueEvent(scrollY, "change", (latest) => {
    const previous = scrollY.getPrevious() ?? latest;
    const delta = latest - previous;

    setIsShrunk(latest > SHRINK_SCROLL_DISTANCE);

    if (!hideOnScroll || shouldReduceMotion || latest < scrollThreshold) {
      setIsHidden(false);
      return;
    }

    if (delta > 0) {
      setIsHidden(true);
    } else if (delta < 0) {
      setIsHidden(false);
    }
  });

  const handleSelect = (item: FloatingNavbarItem) => {
    if (!isControlled) {
      setInternalActiveId(item.id);
    }
    onActiveChange?.(item.id);
    item.onSelect?.();
  };

  const hiddenOffset = position === "top" ? -HIDE_DISTANCE : HIDE_DISTANCE;

  return (
    <motion.nav
      animate={
        shouldReduceMotion
          ? { opacity: isHidden ? 0 : 1, y: 0 }
          : { opacity: isHidden ? 0 : 1, y: isHidden ? hiddenOffset : 0 }
      }
      aria-label="Primary"
      className={cn(
        "absolute inset-x-0 z-50 mx-auto flex w-fit items-center gap-0.5 rounded-full border border-foreground/10 bg-background/90 shadow-lg sm:gap-1",
        blur && "backdrop-blur-md",
        position === "top" ? "top-4" : "bottom-4",
        isShrunk ? "px-2 py-1 sm:px-2.5 sm:py-1.5" : "px-2 py-1.5 sm:px-3.5 sm:py-2",
        className
      )}
      initial={false}
      style={isHidden ? { pointerEvents: "none" } : undefined}
      transition={shouldReduceMotion ? { duration: 0 } : HIDE_TRANSITION}
    >
      {logo ? (
        <div className="flex shrink-0 items-center px-1">{logo}</div>
      ) : null}
      <ul className="flex items-center gap-1">
        {items.map((item) => {
          const isActive = item.id === activeId;
          const linkClassName = cn(
            "relative z-10 flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 font-display text-xs font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-brand sm:min-h-10 sm:gap-2 sm:px-4 sm:py-2 sm:text-sm",
            isActive
              ? "text-foreground"
              : "text-muted-foreground hover:bg-brand/10 hover:text-foreground"
          );

          return (
            <li className="relative" key={item.id}>
              {item.href ? (
                <a
                  aria-current={isActive ? "page" : undefined}
                  className={linkClassName}
                  href={item.href}
                  onClick={() => handleSelect(item)}
                >
                  {item.icon ? (
                    <span aria-hidden="true">{item.icon}</span>
                  ) : null}
                  {item.label}
                </a>
              ) : (
                <SmoothButton
                  aria-current={isActive ? "page" : undefined}
                  className={cn(linkClassName, "h-auto")}
                  onClick={() => handleSelect(item)}
                  type="button"
                  variant="ghost"
                >
                  {item.icon ? (
                    <span aria-hidden="true">{item.icon}</span>
                  ) : null}
                  {item.label}
                </SmoothButton>
              )}
              {isActive && (
                <motion.span
                  className="pointer-events-none absolute inset-0 rounded-full border border-brand/50 bg-brand/14 shadow-xs"
                  layoutId={pillLayoutId}
                  transition={shouldReduceMotion ? { duration: 0 } : NAV_SPRING}
                />
              )}
            </li>
          );
        })}
      </ul>
      {actions ? (
        <div className="flex shrink-0 items-center gap-2 pl-1">{actions}</div>
      ) : null}
    </motion.nav>
  );
}
