import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { CORE_REQUIRED_KEYS, UPLOAD_SLOTS } from '@/core/constants';
import {
  extractFilesFromDataTransfer,
  hasDirectoryInDataTransfer,
} from '@/core/datasource';
import type {
  CustomCsvDataset,
  CustomJsonDataset,
  DatasetKey,
  FileManifestEntry,
  PendingSlotMistake,
  UploadSlotSpec,
  ViewId,
} from '@/core/types';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';

interface LinearUploadChecklistProps {
  viewFilter?: ViewId;
  slotKeys?: DatasetKey[];
  mode?: 'core' | 'optional' | 'all';
  compact?: boolean;
}

const SLOT_GROUPS: Array<{ title: string; slotIds: string[] }> = [
  { title: 'Map Geometry', slotIds: ['sensors_geojson', 'corridor_meta'] },
  {
    title: 'Experiment Tables',
    slotIds: [
      'main_runs',
      'paired_runs',
      'noise_grid',
      'breaking_sweep',
      'ablation_grid',
      'attacker_manifest',
    ],
  },
  { title: 'Holdout & Logs', slotIds: ['g2_analysis'] },
  { title: 'Custom Tables', slotIds: ['custom_any'] },
];

const GROUPED_SLOTS: Array<{
  title: string;
  items: Array<{ slot: UploadSlotSpec; stepNumber: number }>;
}> = (() => {
  let step = 0;
  return SLOT_GROUPS.map((group) => {
    const items = group.slotIds
      .map((id) => UPLOAD_SLOTS.find((s) => s.id === id))
      .filter((s): s is UploadSlotSpec => Boolean(s))
      .map((slot) => {
        step += 1;
        return { slot, stepNumber: step };
      });
    return { title: group.title, items };
  }).filter((group) => group.items.length > 0);
})();

const CORE_KEY_SET = new Set<DatasetKey>(CORE_REQUIRED_KEYS);

function getAcceptAttribute(slot: UploadSlotSpec): string {
  if (slot.acceptedFormat === '.geojson') return '.geojson,.json';
  if (slot.acceptedFormat === '.csv') return '.csv';
  if (slot.acceptedFormat === '.json') return '.json';
  return '.csv,.json,.geojson';
}

function getRequirementTag(
  slot: UploadSlotSpec,
  viewFilter?: ViewId
): { label: string; tone: 'required' | 'anyof' | 'optional' } {
  if (viewFilter) {
    if (slot.requiredForViews.includes(viewFilter)) {
      return { label: 'Required', tone: 'required' };
    }
    if (slot.anyOfGroupForViews?.[viewFilter]) {
      return { label: 'Pick 1+', tone: 'anyof' };
    }
    return { label: 'Optional', tone: 'optional' };
  }

  if (
    slot.targetSlot !== 'custom' &&
    CORE_KEY_SET.has(slot.targetSlot)
  ) {
    return { label: 'Required', tone: 'required' };
  }
  if (slot.requiredForViews.length > 0) {
    return { label: 'Required', tone: 'required' };
  }
  if (slot.anyOfGroupForViews && Object.keys(slot.anyOfGroupForViews).length > 0) {
    return { label: 'Pick 1+', tone: 'anyof' };
  }
  return { label: 'Optional', tone: 'optional' };
}

function isSlotRelevantToView(slot: UploadSlotSpec, viewId: ViewId): boolean {
  return (
    slot.requiredForViews.includes(viewId) ||
    Boolean(slot.anyOfGroupForViews?.[viewId]) ||
    slot.optionalForViews.includes(viewId)
  );
}

interface SlotRowProps {
  slot: UploadSlotSpec;
  stepNumber: number;
  viewFilter?: ViewId;
  compact: boolean;
  isIngesting: boolean;
  uploadResetKey: number;
  loadedEntries: FileManifestEntry[];
  customCsvs: CustomCsvDataset[];
  customJsons: CustomJsonDataset[];
  slotMistake: PendingSlotMistake | null;
  onUploadToSlot: (files: File[], slot: UploadSlotSpec) => Promise<void>;
  onRemoveTyped: (entry: FileManifestEntry) => void;
  onRemoveCustom: (kind: 'csv' | 'json', id: string) => void;
  onAcceptSuggestedSlot: () => Promise<void>;
  onDismissSlotMistake: () => void;
}

function SlotRow({
  slot,
  stepNumber,
  viewFilter,
  compact,
  isIngesting,
  uploadResetKey,
  loadedEntries,
  customCsvs,
  customJsons,
  slotMistake,
  onUploadToSlot,
  onRemoveTyped,
  onRemoveCustom,
  onAcceptSuggestedSlot,
  onDismissSlotMistake,
}: SlotRowProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [isDragOver, setIsDragOver] = useState(false);

  const isCustomSlot = slot.targetSlot === 'custom';
  const customCount = customCsvs.length + customJsons.length;
  const isSatisfied = isCustomSlot ? customCount > 0 : loadedEntries.length > 0;
  const allowMultiple = isCustomSlot || slot.acceptKeys.length > 1;
  const tag = getRequirementTag(slot, viewFilter);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files ? Array.from(e.target.files) : [];
    if (selected.length > 0) {
      await onUploadToSlot(allowMultiple ? selected : selected.slice(0, 1), slot);
    }
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    if (!isIngesting) {
      setIsDragOver(true);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = isIngesting ? 'none' : 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    if (isIngesting) return;

    const files = hasDirectoryInDataTransfer(e.dataTransfer)
      ? await extractFilesFromDataTransfer(e.dataTransfer)
      : Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      await onUploadToSlot(allowMultiple ? files : files.slice(0, 1), slot);
    }
  };

  const buttonLabel = isCustomSlot
    ? isSatisfied
      ? 'Add File'
      : 'Upload'
    : isSatisfied
      ? slot.acceptKeys.length > 1
        ? 'Add'
        : 'Replace'
      : 'Upload';

  return (
    <div
      className={cn(
        'min-w-0 transition-colors duration-150',
        compact ? 'px-3.5 py-2.5' : 'px-4 py-3',
        isDragOver ? 'bg-brand/10 ring-1 ring-inset ring-brand/50' : 'hover:bg-brand/[0.04]'
      )}
      data-slot-id={slot.id}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={(e) => void handleDrop(e)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {isSatisfied ? (
            <motion.span
              animate={{ scale: 1 }}
              aria-label={`Step ${stepNumber} satisfied`}
              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-green/50 bg-green/15 text-green-ink"
              initial={shouldReduceMotion ? false : { scale: 0.8 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 420, damping: 24 }
              }
            >
              <CheckCircle2 className="h-4 w-4" />
            </motion.span>
          ) : (
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-background/85 font-mono text-xs font-semibold text-muted-foreground tabular-nums"
            >
              {stepNumber}
            </span>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-semibold text-foreground">{slot.title}</span>
              <span
                className={cn(
                  'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
                  tag.tone === 'required' &&
                    'bg-brand/10 text-brand-secondary dark:bg-brand/15 dark:text-brand-ink',
                  tag.tone === 'anyof' &&
                    'bg-amber/15 text-amber-ink',
                  tag.tone === 'optional' &&
                    'bg-muted text-muted-foreground'
                )}
              >
                {tag.label}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {slot.acceptedFormat}
              </span>
            </div>

            <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
              {slot.description}
            </p>

            {!isCustomSlot && loadedEntries.length > 0 && (
              <ul className="space-y-1 pt-1">
                {loadedEntries.map((entry) => (
                  <li
                    key={entry.key}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <CheckCircle2
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-green-ink"
                      />
                      <span
                        className="truncate font-mono font-medium text-foreground"
                        title={entry.fileName}
                      >
                        {entry.fileName}
                      </span>
                      <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                        · {entry.rowCount.toLocaleString()}{' '}
                        {entry.key === 'sensors_geojson' ? 'features' : 'rows'}
                      </span>
                    </div>

                    {loadedEntries.length > 1 && (
                      <button
                        aria-label={`Remove ${entry.fileName}`}
                        className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-destructive/35 bg-destructive/10 px-2 text-xs font-medium text-destructive-ink transition-colors hover:border-destructive/65 hover:bg-destructive/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => onRemoveTyped(entry)}
                        type="button"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {isCustomSlot && customCount > 0 && (
              <ul className="space-y-1.5 pt-1">
                {customCsvs.map((csv) => (
                  <li
                    key={csv.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <CheckCircle2
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-green-ink"
                      />
                      <span
                        className="truncate font-mono font-medium text-foreground"
                        title={csv.fileName}
                      >
                        {csv.fileName}
                      </span>
                      <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                        · {csv.rowCount.toLocaleString()} rows
                      </span>
                    </div>

                    <button
                      aria-label={`Remove ${csv.fileName}`}
                      className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-destructive/35 bg-destructive/10 px-2 text-xs font-medium text-destructive-ink transition-colors hover:border-destructive/65 hover:bg-destructive/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => onRemoveCustom('csv', csv.id)}
                      type="button"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </li>
                ))}
                {customJsons.map((json) => (
                  <li
                    key={json.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <CheckCircle2
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-green-ink"
                      />
                      <span
                        className="truncate font-mono font-medium text-foreground"
                        title={json.fileName}
                      >
                        {json.fileName}
                      </span>
                      <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                        · {json.entryCount.toLocaleString()} entries
                      </span>
                    </div>

                    <button
                      aria-label={`Remove ${json.fileName}`}
                      className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-destructive/35 bg-destructive/10 px-2 text-xs font-medium text-destructive-ink transition-colors hover:border-destructive/65 hover:bg-destructive/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => onRemoveCustom('json', json.id)}
                      type="button"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {slotMistake && (
              <div
                className="mt-2 space-y-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs"
                role="alert"
              >
                <div className="flex items-start gap-2 text-destructive-ink">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div className="min-w-0 flex-1 break-words">
                    <span className="font-mono font-medium break-all">
                      {slotMistake.file.name}
                    </span>
                    : {slotMistake.message}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-5.5">
                  <Button
                    className="min-h-8 gap-1.5 px-2.5 text-xs font-medium"
                    disabled={isIngesting}
                    onClick={() => void onAcceptSuggestedSlot()}
                    size="sm"
                    type="button"
                    variant="default"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>Move to {slotMistake.suggestedSlotTitle}</span>
                  </Button>
                  <button
                    aria-label="Dismiss slot suggestion"
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    disabled={isIngesting}
                    onClick={onDismissSlotMistake}
                    type="button"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Dismiss</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <input
            key={`${slot.id}-${uploadResetKey}`}
            accept={getAcceptAttribute(slot)}
            aria-label={`Select file for ${slot.title}`}
            className="sr-only"
            disabled={isIngesting}
            multiple={allowMultiple}
            onChange={(e) => void handleFileChange(e)}
            ref={inputRef}
            tabIndex={-1}
            type="file"
          />
          <Button
            className="min-h-9 gap-1.5 px-3 text-xs font-medium"
            disabled={isIngesting}
            onClick={() => inputRef.current?.click()}
            size="sm"
            type="button"
            variant={isSatisfied ? 'outline' : 'default'}
          >
            {isCustomSlot && isSatisfied ? (
              <Plus className="h-3.5 w-3.5" />
            ) : isSatisfied && slot.acceptKeys.length <= 1 ? (
              <RefreshCw className="h-3.5 w-3.5" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            <span>{buttonLabel}</span>
          </Button>
          {!isCustomSlot && loadedEntries.length === 1 && (
            <Button
              aria-label={`Remove ${loadedEntries[0].fileName}`}
              className="h-9 w-9 shrink-0 border-destructive/35 bg-destructive/10 text-destructive-ink hover:border-destructive/65 hover:bg-destructive/20 hover:text-destructive-ink"
              disabled={isIngesting}
              onClick={() => onRemoveTyped(loadedEntries[0])}
              size="icon"
              title={`Remove ${loadedEntries[0].fileName}`}
              type="button"
              variant="outline"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function LinearUploadChecklist({
  viewFilter,
  slotKeys,
  mode = 'all',
  compact = false,
}: LinearUploadChecklistProps) {
  const cleanStore = useBenchStore((s) => s.cleanStore);
  const isIngesting = useBenchStore((s) => s.isIngesting);
  const uploadResetKey = useBenchStore((s) => s.uploadResetKey);
  const pendingSlotMistake = useBenchStore((s) => s.pendingSlotMistake);
  const ingestFilesIntoSlot = useBenchStore((s) => s.ingestFilesIntoSlot);
  const acceptSuggestedSlot = useBenchStore((s) => s.acceptSuggestedSlot);
  const dismissSlotMistake = useBenchStore((s) => s.dismissSlotMistake);
  const removeDataset = useBenchStore((s) => s.removeDataset);
  const removeCustomDataset = useBenchStore((s) => s.removeCustomDataset);

  const handleUploadToSlot = async (files: File[], slot: UploadSlotSpec) => {
    await ingestFilesIntoSlot(files, slot.targetSlot);
  };

  const handleRemoveTyped = (entry: FileManifestEntry) => {
    removeDataset(entry.key);
  };

  const getLoadedEntries = (slot: UploadSlotSpec): FileManifestEntry[] =>
    slot.acceptKeys
      .map((key) => cleanStore.manifest[key])
      .filter((entry): entry is FileManifestEntry => Boolean(entry));

  const getMistakeForSlot = (slot: UploadSlotSpec): PendingSlotMistake | null =>
    pendingSlotMistake && pendingSlotMistake.fromSlot === slot.targetSlot
      ? pendingSlotMistake
      : null;

  const resolvedFlatSlots: UploadSlotSpec[] | null = (() => {
    if (slotKeys && slotKeys.length > 0) {
      return slotKeys
        .map((key) => UPLOAD_SLOTS.find((s) => s.targetSlot === key))
        .filter((s): s is UploadSlotSpec => Boolean(s));
    }
    if (mode === 'core') {
      return CORE_REQUIRED_KEYS
        .map((key) => UPLOAD_SLOTS.find((s) => s.targetSlot === key))
        .filter((s): s is UploadSlotSpec => Boolean(s));
    }
    if (mode === 'optional') {
      return UPLOAD_SLOTS.filter(
        (slot) => slot.targetSlot === 'custom' || !CORE_KEY_SET.has(slot.targetSlot)
      );
    }
    return null;
  })();

  if (resolvedFlatSlots) {
    return (
      <div className="divide-y divide-border/70 border-y border-border/80">
        {resolvedFlatSlots.map((slot, idx) => (
          <SlotRow
            key={slot.id}
            compact={compact}
            customCsvs={cleanStore.customCsvs}
            customJsons={cleanStore.customJsons}
            isIngesting={isIngesting}
            loadedEntries={getLoadedEntries(slot)}
            onAcceptSuggestedSlot={acceptSuggestedSlot}
            onDismissSlotMistake={dismissSlotMistake}
            onRemoveCustom={removeCustomDataset}
            onRemoveTyped={handleRemoveTyped}
            onUploadToSlot={handleUploadToSlot}
            slot={slot}
            slotMistake={getMistakeForSlot(slot)}
            stepNumber={idx + 1}
            uploadResetKey={uploadResetKey}
          />
        ))}
      </div>
    );
  }

  if (viewFilter) {
    const filteredSlots = UPLOAD_SLOTS.filter((slot) =>
      isSlotRelevantToView(slot, viewFilter)
    );
    const satisfiedCount = filteredSlots.filter((slot) =>
      slot.targetSlot === 'custom'
        ? cleanStore.customCsvs.length + cleanStore.customJsons.length > 0
        : getLoadedEntries(slot).length > 0
    ).length;

    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Step-by-step Inputs
          </p>
          <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
            {satisfiedCount}/{filteredSlots.length} ready
          </span>
        </div>

        {/* Hairline-divided list (no outer card border/radius inside EmptyViewState card) */}
        <div className="divide-y divide-border/70 border-y border-border/80">
          {filteredSlots.map((slot, idx) => (
            <SlotRow
              key={slot.id}
              compact={compact}
              customCsvs={cleanStore.customCsvs}
              customJsons={cleanStore.customJsons}
              isIngesting={isIngesting}
              loadedEntries={getLoadedEntries(slot)}
              onAcceptSuggestedSlot={acceptSuggestedSlot}
              onDismissSlotMistake={dismissSlotMistake}
              onRemoveCustom={removeCustomDataset}
              onRemoveTyped={handleRemoveTyped}
              onUploadToSlot={handleUploadToSlot}
              slot={slot}
              slotMistake={getMistakeForSlot(slot)}
              stepNumber={idx + 1}
              uploadResetKey={uploadResetKey}
              viewFilter={viewFilter}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {GROUPED_SLOTS.map((group) => (
        <div key={group.title} className="space-y-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {group.title}
          </h4>
          <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-background/55">
            {group.items.map(({ slot, stepNumber }) => (
              <SlotRow
                key={slot.id}
                compact={compact}
                customCsvs={cleanStore.customCsvs}
                customJsons={cleanStore.customJsons}
                isIngesting={isIngesting}
                loadedEntries={getLoadedEntries(slot)}
                onAcceptSuggestedSlot={acceptSuggestedSlot}
                onDismissSlotMistake={dismissSlotMistake}
                onRemoveCustom={removeCustomDataset}
                onRemoveTyped={handleRemoveTyped}
                onUploadToSlot={handleUploadToSlot}
                slot={slot}
                slotMistake={getMistakeForSlot(slot)}
                stepNumber={stepNumber}
                uploadResetKey={uploadResetKey}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
