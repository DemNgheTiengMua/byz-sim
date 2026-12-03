import { useRef, useState } from 'react';
import {
  AlertTriangle,
  GitCompare,
  Loader2,
  Map as MapIcon,
  PanelRightOpen,
  ShieldAlert,
  Table2,
} from 'lucide-react';
import SmoothButton from '@/components/smoothui/smooth-button';
import {
  extractFilesFromDataTransfer,
  hasDirectoryInDataTransfer,
} from '@/core/datasource';
import type { ViewId, ViewReadiness } from '@/core/types';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';
import { FolderDropUpload } from './FolderDropUpload';
import { LinearUploadChecklist } from './LinearUploadChecklist';

const VIEW_ICONS: Record<ViewId, React.ReactNode> = {
  'map-replay': <MapIcon className="h-6 w-6" />,
  matrix: <Table2 className="h-6 w-6" />,
  tradeoffs: <GitCompare className="h-6 w-6" />,
  'fault-lab': <ShieldAlert className="h-6 w-6" />,
};

interface EmptyViewStateProps {
  readiness: ViewReadiness;
  description: string;
}

export function EmptyViewState({ readiness, description }: EmptyViewStateProps) {
  const openDataDrawer = useBenchStore((s) => s.openDataDrawer);
  const ingestFiles = useBenchStore((s) => s.ingestFiles);
  const isIngesting = useBenchStore((s) => s.isIngesting);
  const uploadResetKey = useBenchStore((s) => s.uploadResetKey);
  const schemaErrors = useBenchStore((s) => s.schemaErrors);

  const [isCardDragOver, setIsCardDragOver] = useState(false);
  const dragDepthRef = useRef(0);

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
    // FolderDropUpload / AnimatedFileUpload already calls preventDefault when it handles the drop.
    if (e.defaultPrevented || isIngesting || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    const files = hasDirectoryInDataTransfer(e.dataTransfer)
      ? await extractFilesFromDataTransfer(e.dataTransfer)
      : Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      await ingestFiles(files);
    }
  };

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto p-4 pt-24 pb-24 sm:p-8 sm:pt-28">
      <div
        className={cn(
          'mx-auto my-auto w-full max-w-xl min-w-0 rounded-2xl border bg-card/95 p-6 shadow-2xl ring-1 ring-inset ring-foreground/[0.04] backdrop-blur-xl transition-all duration-200 sm:p-8 xl:max-w-2xl',
          isCardDragOver
            ? 'border-brand ring-2 ring-brand/30'
            : 'border-border hover:border-brand/45'
        )}
        onDragEnter={handleCardDragEnter}
        onDragLeave={handleCardDragLeave}
        onDragOver={handleCardDragOver}
        onDrop={(e) => void handleCardDrop(e)}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-brand/35 bg-brand/12 text-brand">
              {VIEW_ICONS[readiness.viewId]}
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-display text-2xl font-bold tracking-tight text-foreground">
                {readiness.label}
              </h2>
              {isIngesting ? (
                <p className="inline-flex items-center gap-1.5 text-sm font-medium text-brand">
                  <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                  Verifying SHA-256 checksums &amp; schema...
                </p>
              ) : isCardDragOver ? (
                <p className="text-sm font-medium text-brand">
                  Release to verify benchmark files
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">Upload datasets below to unlock this view</p>
              )}
            </div>
          </div>

          <SmoothButton
            aria-label="Open Data & Control drawer"
            className="h-10 shrink-0 gap-2 border-border/90 px-5 text-sm font-medium hover:border-brand/60 hover:bg-brand/10 hover:text-foreground"
            onClick={openDataDrawer}
            prefix={<PanelRightOpen className="h-4 w-4 text-brand" />}
            size="default"
            type="button"
            variant="outline"
          >
            <span className="hidden sm:inline">Data &amp; Control</span>
          </SmoothButton>
        </div>

        <p className="mb-5 text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">{description}</p>

        <div className="mb-5">
          <LinearUploadChecklist viewFilter={readiness.viewId} />
        </div>

        <div className="space-y-2.5 [&_[role=button]]:rounded-none [&_[role=button]]:border-x-0 [&_[role=button]]:border-y">
          <FolderDropUpload
            key={`empty-${uploadResetKey}`}
            disabled={isIngesting}
            onFilesIngest={ingestFiles}
          />
        </div>

        {schemaErrors.length > 0 && (
          <div
            className="mt-3 space-y-1.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive-ink"
            role="alert"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0 flex-1 break-words">
                {schemaErrors.length > 1 && (
                  <span className="mr-1.5 font-semibold tabular-nums">
                    Error 1 of {schemaErrors.length}:
                  </span>
                )}
                <span className="font-mono break-all">{schemaErrors[0].fileName}</span>
                {schemaErrors[0].rowNumber !== null ? ` (row ${schemaErrors[0].rowNumber})` : ''}:{' '}
                {schemaErrors[0].message}
              </div>
            </div>
            {schemaErrors.length > 1 && (
              <SmoothButton
                className="ml-5.5 h-9 px-0 text-sm font-medium text-destructive-ink underline underline-offset-2 hover:text-destructive-ink/80"
                onClick={openDataDrawer}
                size="sm"
                type="button"
                variant="link"
              >
                View all {schemaErrors.length} errors in Data &amp; Control
              </SmoothButton>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
