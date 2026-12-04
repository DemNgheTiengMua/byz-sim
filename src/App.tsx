import { useEffect } from "react";
import { MotionConfig, motion } from "motion/react";
import { CheckCircle2, Layers } from "lucide-react";
import { DrawerDockHandle } from "@/components/layout/DrawerDockHandle";
import { EmptyViewState } from "@/components/layout/EmptyViewState";
import { ViewErrorBoundary } from "@/components/layout/ErrorBoundary";
import { FaultBanner } from "@/components/layout/FaultBanner";
import { GlossaryHint } from "@/components/layout/GlossaryHint";
import { RightDrawer } from "@/components/layout/RightDrawer";
import { TopNav } from "@/components/layout/TopNav";
import GravityStars from "@/components/smoothui/gravity-stars";
import { SharedAxisTransition } from "@/components/smoothui/shared-axis-transition";
import { Badge } from "@/components/ui/badge";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ViewId } from "@/core/types";
import { useBenchStore } from "@/store/useBenchStore";
import { FaultLabView } from "@/views/FaultLabView";
import { MapReplayView } from "@/views/MapReplayView";
import { MatrixView } from "@/views/MatrixView";
import { OnboardingGateView } from "@/views/OnboardingGateView";

const VIEW_DESCRIPTIONS: Record<ViewId, string> = {
  "map-replay":
    "Upload a Network Sensors Map (.geojson) to unlock the 2.5D corridor map and synchronized Attack Replay.",
  matrix:
    "Upload any experiment table (Main Runs, Paired Clean vs. Attack, Breaking-Point Sweep, or Factor Ablation) to inspect the MAE matrix, Breaking Point ceilings, and Run Drill-Down.",
  tradeoffs:
    "Upload Main Experiment Runs and a Natural Noise Grid (plus optional Holdout Gate logs) to inspect the Two-Axis Trade-off and per-client local-gain analysis.",
  "fault-lab":
    "Upload any dataset (CSV, JSON, or GeoJSON with any filename) to run automated integrity checks (R1-R8) and verify numbers in your paper draft (R7).",
};

function ViewCanvasPlaceholder({ viewId }: { viewId: ViewId }) {
  const cleanStore = useBenchStore((s) => s.cleanStore);
  const readiness = useBenchStore((s) => s.readiness).find(
    (r) => r.viewId === viewId,
  )!;
  const openDataDrawer = useBenchStore((s) => s.openDataDrawer);

  if (!readiness.ready) {
    return (
      <EmptyViewState
        description={VIEW_DESCRIPTIONS[viewId]}
        readiness={readiness}
      />
    );
  }

  if (viewId === "fault-lab") {
    return <FaultLabView />;
  }

  if (viewId === "matrix") {
    return <MatrixView />;
  }

  return (
    <div className="flex h-full w-full items-center justify-center p-6 pt-24">
      <div className="w-full max-w-3xl rounded-2xl border border-border bg-card/90 p-7 shadow-2xl backdrop-blur-md">
        <div className="flex items-start justify-between gap-4 border-b border-border/70 pb-5 sm:items-center">
          <div className="flex min-w-0 items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-brand" />
            <div className="min-w-0">
              <h1 className="font-display text-xl font-bold text-foreground">
                {readiness.label}
              </h1>
              <p className="text-sm text-muted-foreground">
                Foundation data verified and ready for interactive module
                rendering
              </p>
            </div>
          </div>
          <Badge
            className="shrink-0 border-brand/35 bg-brand/10 px-3 py-1 text-xs text-brand"
            variant="outline"
          >
            Inputs Ready
          </Badge>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {cleanStore.tier1 && (
            <div className="rounded-xl border border-border/70 bg-background/60 p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>V3 Tier 1 Matrix</span>
                <GlossaryHint term="Two-Axis Trade-off" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-foreground tabular-nums">
                {cleanStore.tier1.length.toLocaleString()} Runs
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {new Set(cleanStore.tier1.map((r) => r.aggregator)).size}{" "}
                Aggregators ×{" "}
                {new Set(cleanStore.tier1.map((r) => r.attack)).size} Attacks
              </p>
            </div>
          )}

          {cleanStore.exact_twin && (
            <div className="rounded-xl border border-border/70 bg-background/60 p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>V4 Exact-Twin</span>
                <GlossaryHint term="Exact-Twin" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-foreground tabular-nums">
                {cleanStore.exact_twin.length.toLocaleString()} Runs
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {cleanStore.exact_twin.filter((r) => r.mae === null).length}{" "}
                null rows preserved (N6)
              </p>
            </div>
          )}

          {cleanStore.clean_grid && (
            <div className="rounded-xl border border-border/70 bg-background/60 p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Noise Grid (V3)</span>
                <GlossaryHint term="Two-Axis Trade-off" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-foreground tabular-nums">
                {cleanStore.clean_grid.length} Runs
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {new Set(cleanStore.clean_grid.map((r) => r.noise_pct)).size}{" "}
                noise levels extracted
              </p>
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-2">
            <Layers className="h-4 w-4 shrink-0" />
            Loaded datasets are verified and staged for analysis.
          </span>
          <button
            className="shrink-0 cursor-pointer font-medium text-brand hover:underline"
            onClick={openDataDrawer}
            type="button"
          >
            Inspect Manifest
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const activeView = useBenchStore((s) => s.activeView);
  const theme = useBenchStore((s) => s.theme);
  const hasEnteredWorkbench = useBenchStore((s) => s.hasEnteredWorkbench);
  const isCoreReady = useBenchStore((s) => s.isCoreReady);
  const hasSensorsGeoJson = useBenchStore((s) => s.cleanStore.sensors_geojson !== null);
  const showWorkbench = hasEnteredWorkbench && isCoreReady;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key === ".") {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        const state = useBenchStore.getState();
        if (!state.hasEnteredWorkbench || !state.isCoreReady) return;
        state.setDrawerOpen(!state.drawerOpen);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    const preventFileNav = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
      }
    };
    window.addEventListener("dragover", preventFileNav);
    window.addEventListener("drop", preventFileNav);
    return () => {
      window.removeEventListener("dragover", preventFileNav);
      window.removeEventListener("drop", preventFileNav);
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <GravityStars
          className="h-dvh w-screen bg-background text-foreground"
          color={theme === "dark" ? "#e7dcf2" : "#7b5f8e"}
          connect
          connectDistance={115}
          count={320}
          glow={4.5}
          gravity={0.65}
          paused={showWorkbench ? activeView === "map-replay" : false}
          speed={0.55}
          starSize={1.35}
          tint={theme === "dark" ? 0.45 : 0.12}
          twinkle={0.45}
        >
          {/* Subtle Vice Nocturne atmospheric backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(219,39,119,0.05),_transparent_55%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(255,79,167,0.10),_transparent_58%)]"
          />

          <SharedAxisTransition
            activeKey={showWorkbench ? "workbench" : "onboarding"}
            className="h-full w-full"
          >
            {showWorkbench ? (
              <>
                <TopNav />
                <FaultBanner />

                <main className="relative h-full w-full">
                  {hasSensorsGeoJson && (
                    <div
                      aria-hidden={activeView !== "map-replay"}
                      className={
                        activeView === "map-replay"
                          ? "pointer-events-auto visible absolute inset-0 z-10 opacity-100 transition-opacity duration-150"
                          : "pointer-events-none invisible absolute inset-0 z-0 opacity-0"
                      }
                    >
                      <ViewErrorBoundary
                        onClearMemory={() => useBenchStore.getState().clearAllData()}
                      >
                        <MapReplayView />
                      </ViewErrorBoundary>
                    </div>
                  )}

                  {(activeView !== "map-replay" || !hasSensorsGeoJson) && (
                    <div className="relative z-20 h-full w-full">
                      <ViewErrorBoundary
                        key={activeView}
                        onClearMemory={() => useBenchStore.getState().clearAllData()}
                      >
                        <motion.div
                          key={activeView}
                          animate={{ opacity: 1, y: 0 }}
                          className="h-full w-full"
                          initial={{ opacity: 0, y: 6 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                        >
                          <ViewCanvasPlaceholder viewId={activeView} />
                        </motion.div>
                      </ViewErrorBoundary>
                    </div>
                  )}
                </main>

                <DrawerDockHandle />
                <RightDrawer />
              </>
            ) : (
              <OnboardingGateView />
            )}
          </SharedAxisTransition>
        </GravityStars>
      </TooltipProvider>
    </MotionConfig>
  );
}
