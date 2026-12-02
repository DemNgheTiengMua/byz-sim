import { useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  Loader2,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { FolderDropUpload } from '@/components/layout/FolderDropUpload';
import { LinearUploadChecklist } from '@/components/layout/LinearUploadChecklist';
import SmoothButton from '@/components/smoothui/smooth-button';
import { Badge } from '@/components/ui/badge';
import { CORE_REQUIRED_KEYS } from '@/core/constants';
import {
  extractFilesFromDataTransfer,
  hasDirectoryInDataTransfer,
} from '@/core/datasource';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';

export function OnboardingGateView() {
  const cleanStore = useBenchStore((s) => s.cleanStore);
  const isCoreReady = useBenchStore((s) => s.isCoreReady);
  const isIngesting = useBenchStore((s) => s.isIngesting);
  const uploadResetKey = useBenchStore((s) => s.uploadResetKey);
  const schemaErrors = useBenchStore((s) => s.schemaErrors);
  const theme = useBenchStore((s) => s.theme);
  const setTheme = useBenchStore((s) => s.setTheme);
  const ingestFiles = useBenchStore((s) => s.ingestFiles);
  const enterWorkbench = useBenchStore((s) => s.enterWorkbench);
  const dismissSchemaErrors = useBenchStore((s) => s.dismissSchemaErrors);

  const [optionalOpen, setOptionalOpen] = useState(false);
  const [isEntering, setIsEntering] = useState(false);
  const [isCardDragOver, setIsCardDragOver] = useState(false);
  const dragDepthRef = useRef(0);

  const coreLoadedCount = CORE_REQUIRED_KEYS.filter(
    (key) => cleanStore[key] !== null
  ).length;
  const remainingCount = CORE_REQUIRED_KEYS.length - coreLoadedCount;

  const coreKeySet = new Set<string>(CORE_REQUIRED_KEYS);
  const optionalLoadedCount =
    Object.keys(cleanStore.manifest).filter((k) => !coreKeySet.has(k)).length +
    cleanStore.customCsvs.length +
    cleanStore.customJsons.length;

  const unredirectedErrors = schemaErrors.filter((err) => !err.suggestedSlot);

  const handleCardDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    if (!isIngesting) {
      setIsCardDragOver(true);
    }
  };

  const handleCardDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = isIngesting ? 'none' : 'copy';
  };

  const handleCardDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsCardDragOver(false);
    }
  };

  const handleCardDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    dragDepthRef.current = 0;
    setIsCardDragOver(false);
    if (
      e.defaultPrevented ||
      isIngesting ||
      !e.dataTransfer.types.includes('Files')
    ) {
      return;
    }
    e.preventDefault();
    const files = hasDirectoryInDataTransfer(e.dataTransfer)
      ? await extractFilesFromDataTransfer(e.dataTransfer)
      : Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      await ingestFiles(files);
    }
  };

  const handleEnterWorkbench = () => {
    if (!isCoreReady || isEntering) return;
    setIsEntering(true);
    enterWorkbench();
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-y-auto px-4 py-16 sm:px-6 sm:py-12">
      <button
        aria-label={
          theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
        }
        aria-pressed={theme === 'dark'}
        className="fixed top-4 right-4 z-50 inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/90 text-foreground shadow-sm backdrop-blur-md transition-colors hover:border-brand/55 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
        type="button"
      >
        {theme === 'dark' ? (
          <Sun className="h-4 w-4 text-brand" />
        ) : (
          <Moon className="h-4 w-4 text-brand" />
        )}
      </button>

      <div
        className={cn(
          'mx-auto my-auto w-full max-w-2xl min-w-0 rounded-2xl border bg-card/95 p-6 shadow-2xl backdrop-blur-md transition-colors duration-150 sm:p-8',
          isCardDragOver
            ? 'border-brand ring-2 ring-brand/30'
            : 'border-border'
        )}
        onDragEnter={handleCardDragEnter}
        onDragLeave={handleCardDragLeave}
        onDragOver={handleCardDragOver}
        onDrop={(e) => void handleCardDrop(e)}
      >
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/12 text-brand">
              <Activity className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
                ByzBench Workspace Setup
              </h1>
              {isIngesting ? (
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-brand">
                  <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                  Verifying SHA-256 checksums &amp; schema...
                </p>
              ) : isCardDragOver ? (
                <p className="mt-1 text-pretty text-sm font-medium text-brand">
                  Release files or folder to auto-fill matching steps.
                </p>
              ) : (
                <p className="mt-1 text-pretty text-sm text-muted-foreground">
                  Upload the 4 core datasets below to verify your workspace before entering.
                </p>
              )}
            </div>
          </div>

          <Badge
            className={cn(
              'shrink-0 font-mono text-xs tabular-nums',
              isCoreReady
                ? 'border-green/50 bg-green/12 text-green-ink'
                : 'border-border bg-background/70 text-foreground'
            )}
            variant="outline"
          >
            {coreLoadedCount} / 4 required
          </Badge>
        </div>

        <LinearUploadChecklist slotKeys={CORE_REQUIRED_KEYS} />

        <div className="mt-4">
          <button
            aria-controls="onboarding-optional-datasets"
            aria-expanded={optionalOpen}
            className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-brand/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setOptionalOpen((prev) => !prev)}
            type="button"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span>Optional Datasets</span>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {optionalLoadedCount > 0
                  ? `${optionalLoadedCount} loaded`
                  : 'Additional sweeps & custom files'}
              </span>
            </span>
            <ChevronDown
              className={cn(
                'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
                optionalOpen && 'rotate-180'
              )}
            />
          </button>

          {optionalOpen && (
            <div className="mt-2" id="onboarding-optional-datasets">
              <LinearUploadChecklist compact mode="optional" />
            </div>
          )}
        </div>

        <div className="mt-4">
          <FolderDropUpload
            key={`gate-drop-${uploadResetKey}`}
            compact
            disabled={isIngesting}
            onFilesIngest={ingestFiles}
          />
        </div>

        {unredirectedErrors.length > 0 && (
          <div
            className="mt-4 flex items-start justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive-ink"
            role="alert"
          >
            <div className="flex min-w-0 items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0 break-words">
                <span className="font-mono font-medium break-all">
                  {unredirectedErrors[0].fileName}
                </span>
                {unredirectedErrors[0].rowNumber !== null
                  ? ` (row ${unredirectedErrors[0].rowNumber})`
                  : ''}
                : {unredirectedErrors[0].message}
              </div>
            </div>
            <button
              aria-label="Dismiss error"
              className="inline-flex min-h-7 min-w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-destructive-ink transition-colors hover:bg-destructive/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={dismissSchemaErrors}
              type="button"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3 border-t border-border/80 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p
            className={cn(
              'text-pretty text-xs sm:text-sm',
              isCoreReady ? 'font-medium text-green-ink' : 'text-muted-foreground'
            )}
          >
            {isCoreReady
              ? 'All 4 core datasets verified and ready.'
              : `Upload ${remainingCount} more required file(s) to continue`}
          </p>

          <SmoothButton
            className="min-h-11 w-full shrink-0 sm:w-auto"
            color={isCoreReady ? 'accent' : undefined}
            disabled={!isCoreReady || isEntering}
            onClick={handleEnterWorkbench}
            size="default"
            suffix={<ArrowRight className="h-4 w-4" />}
            type="button"
            variant={isCoreReady ? 'candy' : 'default'}
          >
            Enter Workbench
          </SmoothButton>
        </div>
      </div>
    </div>
  );
}
