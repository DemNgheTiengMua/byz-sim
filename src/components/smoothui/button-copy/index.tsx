"use client";

import SmoothButton from "@/components/smoothui/smooth-button";
import { cn } from "@/lib/utils";
import { Check, Copy, LoaderCircle } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

export interface ButtonCopyProps {
  className?: string;
  disabled?: boolean;
  duration?: number;
  errorDuration?: number;
  errorIcon?: ReactNode;
  errorLabel?: string;
  idleIcon?: ReactNode;
  idleLabel?: string;
  loadingDuration?: number;
  loadingIcon?: ReactNode;
  loadingLabel?: string;
  onCopy?: () => Promise<void> | void;
  successIcon?: ReactNode;
  successLabel?: string;
}

const defaultIcons = {
  idle: <Copy size={16} />,
  loading: (
    <LoaderCircle
      className="animate-spin motion-reduce:animate-none"
      size={16}
    />
  ),
  success: <Check size={16} />,
};

export default function ButtonCopy({
  onCopy,
  idleIcon = defaultIcons.idle,
  loadingIcon = defaultIcons.loading,
  successIcon = defaultIcons.success,
  errorIcon,
  idleLabel,
  loadingLabel,
  successLabel,
  errorLabel,
  className = "",
  duration = 2000,
  errorDuration = 3000,
  loadingDuration = 1000,
  disabled = false,
}: ButtonCopyProps) {
  const [buttonState, setButtonState] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const shouldReduceMotion = useReducedMotion();

  const requestId = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    for (const timer of timers.current) {
      clearTimeout(timer);
    }
    timers.current = [];
  }, []);

  useEffect(
    () => () => {
      requestId.current += 1;
      clearTimers();
    },
    [clearTimers]
  );

  const handleClick = useCallback(async () => {
    clearTimers();
    const request = ++requestId.current;
    setButtonState("loading");
    try {
      await onCopy?.();
    } catch {
      if (request === requestId.current) {
        setButtonState("error");
        timers.current = [
          setTimeout(() => {
            if (request === requestId.current) {
              setButtonState("idle");
            }
          }, errorDuration),
        ];
      }
      return;
    }
    if (request !== requestId.current) {
      return;
    }
    if (loadingDuration <= 0) {
      setButtonState("success");
      timers.current = [
        setTimeout(() => {
          if (request === requestId.current) {
            setButtonState("idle");
          }
        }, duration),
      ];
      return;
    }
    timers.current = [
      setTimeout(() => {
        if (request === requestId.current) {
          setButtonState("success");
        }
      }, loadingDuration),
      setTimeout(() => {
        if (request === requestId.current) {
          setButtonState("idle");
        }
      }, loadingDuration + duration),
    ];
  }, [clearTimers, onCopy, loadingDuration, duration, errorDuration]);

  const icons = {
    error: errorIcon ?? idleIcon,
    idle: idleIcon,
    loading: loadingIcon,
    success: successIcon,
  };

  const labels = {
    error: errorLabel,
    idle: idleLabel,
    loading: loadingLabel,
    success: successLabel,
  };

  const currentLabel = labels[buttonState];
  const hasAnyLabel = Boolean(
    idleLabel || loadingLabel || successLabel || errorLabel
  );

  const ariaLabels = {
    error: "Copy failed. Try again",
    idle: "Copy",
    loading: "Copying...",
    success: "Copied",
  };

  return (
    <div className="inline-flex justify-center">
      <SmoothButton
        aria-label={currentLabel ? undefined : ariaLabels[buttonState]}
        aria-live="polite"
        className={cn(
          "relative overflow-hidden bg-background hover:bg-muted hover:text-foreground",
          hasAnyLabel ? "h-10 px-4 text-sm" : "min-h-11 min-w-11 p-3",
          buttonState === "error" &&
            hasAnyLabel &&
            "border-destructive/50 bg-destructive/10 text-destructive-ink hover:bg-destructive/15 hover:text-destructive-ink",
          className
        )}
        disabled={
          buttonState === "loading" || buttonState === "success" || disabled
        }
        onClick={handleClick}
        shape={hasAnyLabel ? "default" : "pill"}
        size={hasAnyLabel ? "default" : "icon"}
        type="button"
        variant="outline"
      >
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : { filter: "blur(0px)", opacity: 1, y: 0 }
            }
            className={cn(
              "flex w-full items-center justify-center",
              currentLabel && "gap-2"
            )}
            exit={
              shouldReduceMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : { filter: "blur(10px)", opacity: 0, y: 25 }
            }
            initial={
              shouldReduceMotion
                ? { opacity: 1 }
                : { filter: "blur(10px)", opacity: 0, y: -25 }
            }
            key={buttonState}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { bounce: 0, duration: 0.25, type: "spring" as const }
            }
          >
            {icons[buttonState]}
            {currentLabel ? <span>{currentLabel}</span> : null}
          </motion.span>
        </AnimatePresence>
      </SmoothButton>
    </div>
  );
}
