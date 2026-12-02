"use client";

import {
  Arrow as PopoverArrow,
  Content as PopoverContent,
  Portal as PopoverPortal,
  Root as PopoverRoot,
  Trigger as PopoverTrigger,
} from "@radix-ui/react-popover";
import SmoothButton from "@/components/smoothui/smooth-button";
import { cn } from "@/lib/utils";
import { Clock, ExternalLink, HelpCircle, Play } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import type * as React from "react";

export interface RichTooltipProps {
  actionHref?: string;
  actionLabel?: string;
  align?: "start" | "center" | "end";
  className?: string;
  description?: string;
  href?: string;
  icon?: React.ReactNode;
  meta?: string;
  onActionClick?: () => void;
  /** An optional screenshot or image, supplied by the caller. */
  preview?: React.ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  title: string;
  trigger: React.ReactNode;
}

export default function RichTooltip({
  trigger,
  title,
  description,
  icon,
  href,
  actionLabel,
  actionHref,
  onActionClick,
  preview,
  meta,
  className = "",
  side = "top",
  align = "center",
}: RichTooltipProps) {
  const shouldReduceMotion = useReducedMotion();
  const Title = (
    <div className="flex items-center gap-2 font-medium text-sm text-popover-foreground">
      {icon ?? (preview ? null : <HelpCircle className="h-4 w-4 text-brand" />)}
      {href ? (
        <a
          className="inline-flex items-center gap-1 hover:underline"
          href={href}
          rel="noopener noreferrer"
          target="_blank"
        >
          <span>{title}</span>
          <ExternalLink className="h-3.5 w-3.5 opacity-70" />
        </a>
      ) : (
        <span>{title}</span>
      )}
    </div>
  );

  const renderAction = () => {
    if (!actionLabel) {
      return null;
    }

    const actionClassName =
      "bg-primary text-primary-foreground hover:bg-primary/90";

    if (actionHref) {
      return (
        <SmoothButton asChild className={actionClassName} shape="pill" size="xs" variant="solid">
          <a href={actionHref} rel="noopener noreferrer" target="_blank">
            <Play className="h-3.5 w-3.5" />
            {actionLabel}
          </a>
        </SmoothButton>
      );
    }

    return (
      <SmoothButton
        className={actionClassName}
        onClick={onActionClick}
        shape="pill"
        size="xs"
        type="button"
        variant="solid"
      >
        <Play className="h-3.5 w-3.5" /> {actionLabel}
      </SmoothButton>
    );
  };

  const Action = renderAction();

  return (
    <PopoverRoot>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverPortal>
        <PopoverContent align={align} asChild className={cn("z-50", className)} side={side} sideOffset={8}>
          <motion.div
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : { filter: "blur(0px)", opacity: 1, scale: 1, y: 0 }
            }
            className="relative rounded-2xl border border-border bg-popover px-4 py-3 text-popover-foreground shadow-xl"
            exit={
              shouldReduceMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : { filter: "blur(8px)", opacity: 0, scale: 0.95, y: 5 }
            }
            initial={
              shouldReduceMotion
                ? { opacity: 1 }
                : { filter: "blur(8px)", opacity: 0, scale: 0.95, y: 5 }
            }
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : {
                    damping: 30,
                    duration: 0.2,
                    stiffness: 500,
                    type: "spring" as const,
                  }
            }
          >
            {preview ? (
              <div className="mb-3 aspect-[8/5] w-[min(16rem,calc(100vw-4rem))] overflow-hidden rounded-lg bg-muted [&>*]:size-full [&>img]:object-cover [&>img]:object-top">
                {preview}
              </div>
            ) : null}
            {Title}
            {description ? (
              <p className="mt-2.5 max-w-xs text-balance text-sm text-muted-foreground leading-relaxed">
                {description}
              </p>
            ) : null}
            {meta || Action ? (
              <div className="mt-4 flex items-center justify-between gap-3">
                {meta ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-foreground text-xs">
                    <Clock className="h-3.5 w-3.5" /> {meta}
                  </span>
                ) : (
                  <span />
                )}
                {Action}
              </div>
            ) : null}
            <PopoverArrow className="fill-popover" />
          </motion.div>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  );
}
