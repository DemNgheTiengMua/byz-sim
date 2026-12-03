import { Fragment, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileSearch,
  FolderOpen,
  MinusCircle,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { GlossaryHint } from '@/components/layout/GlossaryHint';
import ButtonCopy from '@/components/smoothui/button-copy';
import SmoothButton from '@/components/smoothui/smooth-button';
import { Badge } from '@/components/ui/badge';
import { buildExampleProseClaim, GATE_DESCRIPTIONS } from '@/core/rules';
import type { GateFinding, GateId, ProseNumberToken } from '@/core/types';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';

const GATE_GLOSSARY: Partial<
  Record<GateId, 'f_used' | 'Byzantine Ceiling' | 'Holdout Split' | 'attack_reached'>
> = {
  R3: 'f_used',
  R4: 'Byzantine Ceiling',
  R5: 'Holdout Split',
  R6: 'attack_reached',
  R8: 'attack_reached',
};

const STATUS_SORT_ORDER: Record<GateFinding['status'], number> = {
  fail: 0,
  pass: 1,
  idle: 2,
};

interface LoadedScopeFile {
  id: string;
  fileName: string;
  countLabel: string;
}

function formatSampleRef(rawRef: string): string {
  return rawRef.replace(/\|/g, ' · ');
}

function renderHighlightedProse(prose: string, tokens: ProseNumberToken[]) {
  if (!prose) return null;
  if (tokens.length === 0) {
    return <span>{prose}</span>;
  }

  const segments: Array<React.ReactNode> = [];
  let cursor = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.start > cursor) {
      segments.push(<Fragment key={`t-${i}-pre`}>{prose.slice(cursor, token.start)}</Fragment>);
    }

    segments.push(
      <mark
        key={`t-${i}-num`}
        className={cn(
          'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-xs underline decoration-2 underline-offset-2 tabular-nums',
          token.matched
            ? 'border-green/45 bg-green/12 text-green-ink decoration-green/70'
            : 'border-destructive/55 bg-destructive/15 font-semibold text-destructive-ink decoration-destructive'
        )}
        data-prose-status={token.matched ? 'matched' : 'untraceable'}
      >
        {token.matched ? (
          <CheckCircle2 aria-hidden="true" className="h-3 w-3 shrink-0" />
        ) : (
          <AlertTriangle aria-hidden="true" className="h-3 w-3 shrink-0" />
        )}
        {token.raw}
        <span className="sr-only">
          {token.matched ? ' (verified in uploaded data)' : ' (not found in uploaded data)'}
        </span>
      </mark>
    );

    cursor = token.end;
  }

  if (cursor < prose.length) {
    segments.push(<Fragment key="t-tail">{prose.slice(cursor)}</Fragment>);
  }

  return segments;
}

function GateStatusPill({ gate }: { gate: GateFinding }) {
  if (gate.status === 'fail') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-destructive/50 bg-destructive/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-destructive-ink">
        <AlertTriangle aria-hidden="true" className="h-3 w-3" />
        FAIL
      </span>
    );
  }
  if (gate.status === 'pass') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-green/45 bg-green/12 px-2.5 py-0.5 font-mono text-xs font-medium text-green-ink">
        <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
        PASS
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-background/90 px-2.5 py-0.5 font-mono text-xs text-muted-foreground">
      <MinusCircle aria-hidden="true" className="h-3 w-3" />
      IDLE
    </span>
  );
}

/** Dataset-agnostic Integrity Rules (SCHEMA + R1-R6, R8) and R7 Paper Claim Checker. */
export function FaultLabView() {
  const workingStore = useBenchStore((s) => s.workingStore);
  const gateFindings = useBenchStore((s) => s.gateFindings);
  const proseInput = useBenchStore((s) => s.proseInput);
  const proseAudit = useBenchStore((s) => s.proseAudit);
  const isIngesting = useBenchStore((s) => s.isIngesting);
  const auditProse = useBenchStore((s) => s.auditProse);
  const ingestFilesIntoSlot = useBenchStore((s) => s.ingestFilesIntoSlot);
  const openDataDrawer = useBenchStore((s) => s.openDataDrawer);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [expandedRefs, setExpandedRefs] = useState<Partial<Record<GateId, boolean>>>({});
  const [failuresOnly, setFailuresOnly] = useState(false);
  const [explainAll, setExplainAll] = useState(false);
  const [explanationOverrides, setExplanationOverrides] = useState<
    Partial<Record<GateId, boolean>>
  >({});
  const [undoProseDraft, setUndoProseDraft] = useState<string | null>(null);
  const [clipboardBlocked, setClipboardBlocked] = useState(false);
  const [copyAnnouncement, setCopyAnnouncement] = useState('');
  const [debouncedProseAnnouncement, setDebouncedProseAnnouncement] = useState('');

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const trimmed = proseInput.trim();
    const timer = window.setTimeout(() => {
      setDebouncedProseAnnouncement(
        trimmed
          ? `${proseAudit.matchedCount} verified, ${proseAudit.untraceableCount} untraceable in loaded files.`
          : ''
      );
    }, 400);
    return () => window.clearTimeout(timer);
  }, [proseInput, proseAudit.matchedCount, proseAudit.untraceableCount]);

  const datasetGates = gateFindings
    .filter((g) => g.id !== 'R7')
    .sort((a, b) => STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status]);

  const datasetFailingCount = datasetGates.filter((g) => g.status === 'fail').length;
  const effectiveFailuresOnly = failuresOnly && datasetFailingCount > 0;
  const visibleDatasetGates = effectiveFailuresOnly
    ? datasetGates.filter((g) => g.status === 'fail')
    : datasetGates;

  const failingCount = gateFindings.filter((g) => g.status === 'fail').length;
  const passingCount = gateFindings.filter((g) => g.status === 'pass').length;

  const loadedFiles: LoadedScopeFile[] = [
    ...Object.values(workingStore.manifest)
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
      .map((entry) => ({
        id: `manifest:${entry.key}`,
        fileName: entry.fileName,
        countLabel: `${entry.rowCount.toLocaleString()} ${entry.rowCount === 1 ? 'row' : 'rows'}`,
      })),
    ...workingStore.customCsvs.map((csv) => ({
      id: `csv:${csv.id}`,
      fileName: csv.fileName,
      countLabel: `${csv.rowCount.toLocaleString()} ${csv.rowCount === 1 ? 'row' : 'rows'}`,
    })),
    ...workingStore.customJsons.map((json) => ({
      id: `json:${json.id}`,
      fileName: json.fileName,
      countLabel: `${json.entryCount.toLocaleString()} ${json.entryCount === 1 ? 'entry' : 'entries'}`,
    })),
  ];

  const uniqueLedgerRows: ProseNumberToken[] = [];
  const seenLedgerKeys = new Set<string>();
  for (const token of proseAudit.tokens) {
    const key = `${token.raw}|${token.matched}|${token.sourceFile ?? ''}`;
    if (!seenLedgerKeys.has(key)) {
      seenLedgerKeys.add(key);
      uniqueLedgerRows.push(token);
    }
  }

  const hasProse = proseInput.trim().length > 0;
  const showRestoreDraft = undoProseDraft !== null && proseInput !== undoProseDraft;

  const buildReportMarkdown = (): string => {
    const lines: string[] = [
      '# ByzBench Integrity Report',
      `Loaded files (${loadedFiles.length}): ${
        loadedFiles.map((f) => `${f.fileName} (${f.countLabel})`).join(', ') || 'none'
      }`,
      '',
      '## Integrity Checks',
      ...gateFindings.map(
        (g) =>
          `- [${g.status.toUpperCase()}] ${g.id} (${GATE_DESCRIPTIONS[g.id].title}): ${g.summary}`
      ),
    ];

    if (uniqueLedgerRows.length > 0) {
      lines.push(
        '',
        '## Paper Claim Verification (R7)',
        ...uniqueLedgerRows.map((t) =>
          t.matched
            ? `- VERIFIED ${t.raw} -> ${t.sourceFile} (${t.provenanceRef})`
            : `- UNTRACEABLE ${t.raw} -> not found in loaded files`
        )
      );
    }

    return lines.join('\n');
  };

  const handleLoadExample = () => {
    const exampleClaim = buildExampleProseClaim(workingStore);
    if (proseInput.trim() && proseInput !== exampleClaim) {
      setUndoProseDraft(proseInput);
    }
    auditProse(exampleClaim);
  };

  const handleRestoreDraft = () => {
    if (undoProseDraft !== null) {
      auditProse(undoProseDraft);
      setUndoProseDraft(null);
    }
  };

  const handleClearProse = () => {
    if (proseInput.trim()) {
      setUndoProseDraft(proseInput);
    }
    auditProse('');
  };

  const scheduleAnnouncementReset = (delayMs: number) => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyAnnouncement('');
      copyTimerRef.current = null;
    }, delayMs);
  };

  const handleCopySummary = async () => {
    const reportText = buildReportMarkdown();

    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      setClipboardBlocked(true);
      setCopyAnnouncement('Clipboard access blocked. Use Download .md instead.');
      scheduleAnnouncementReset(3000);
      throw new Error('Clipboard access blocked');
    }

    try {
      await navigator.clipboard.writeText(reportText);
      setClipboardBlocked(false);
      setCopyAnnouncement('Integrity report copied to clipboard.');
      scheduleAnnouncementReset(2000);
    } catch (error) {
      setClipboardBlocked(true);
      setCopyAnnouncement('Clipboard access blocked. Use Download .md instead.');
      scheduleAnnouncementReset(3000);
      throw error;
    }
  };

  const handleDownloadReport = () => {
    const reportText = buildReportMarkdown();
    const blob = new Blob([reportText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'byzbench-integrity-report.md';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setCopyAnnouncement('Integrity report downloaded as Markdown.');
  };

  const handleDirectUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (selected.length > 0) {
      void ingestFilesIntoSlot(selected, 'custom');
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto px-4 pb-28 pt-36 sm:px-6 lg:pl-10 lg:pr-72 lg:pt-24 xl:pr-80">
      <div className="mx-auto max-w-4xl space-y-6 xl:max-w-5xl">
        {/* Workbench Header + Loaded Scope */}
        <section className="space-y-4 rounded-2xl border border-border bg-card/95 p-5 shadow-xl backdrop-blur-md">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand/40 bg-brand/12 text-brand">
                <ShieldCheck aria-hidden="true" className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h1 className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  Integrity &amp; Paper Claims
                </h1>
                <p className="text-sm leading-relaxed text-pretty break-words text-muted-foreground">
                  Checks uploaded datasets for hidden flaws and verifies that numbers in your draft
                  paper exist in your files.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-full border border-border bg-background/85 px-3 py-1.5 font-mono text-xs tabular-nums">
                <span className="text-green-ink">{passingCount} pass</span>
                <span className="text-muted-foreground">/</span>
                <span
                  className={cn(
                    failingCount > 0 ? 'font-semibold text-destructive-ink' : 'text-muted-foreground'
                  )}
                >
                  {failingCount} fail
                </span>
              </div>

              <ButtonCopy
                errorIcon={<AlertTriangle aria-hidden="true" className="h-4 w-4 text-destructive-ink" />}
                errorLabel="Clipboard Blocked"
                idleIcon={<Copy aria-hidden="true" className="h-4 w-4" />}
                idleLabel="Copy Report"
                loadingDuration={0}
                loadingLabel="Copying..."
                onCopy={handleCopySummary}
                successIcon={<Check aria-hidden="true" className="h-4 w-4 text-green-ink" />}
                successLabel="Copied"
              />

              {clipboardBlocked && (
                <SmoothButton
                  className="h-10 gap-2 px-4 text-sm hover:bg-muted hover:text-foreground"
                  onClick={handleDownloadReport}
                  prefix={<Download aria-hidden="true" className="h-4 w-4" />}
                  size="default"
                  type="button"
                  variant="outline"
                >
                  Download .md
                </SmoothButton>
              )}

              <span aria-live="polite" className="sr-only">
                {copyAnnouncement}
              </span>
            </div>
          </div>

          {/* Active Scope Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3 text-sm">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="font-medium text-muted-foreground">
                Checking {loadedFiles.length} uploaded file{loadedFiles.length === 1 ? '' : 's'}:
              </span>
              {loadedFiles.length === 0 ? (
                <span className="text-muted-foreground">None loaded</span>
              ) : (
                loadedFiles.map((file) => (
                  <Badge
                    key={file.id}
                    className="h-auto max-w-full gap-1.5 whitespace-normal border-border/80 bg-background/80 px-2 py-0.5 font-mono text-xs text-foreground"
                    variant="outline"
                  >
                    <CheckCircle2
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-green-ink"
                    />
                    <span className="break-all">{file.fileName}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      ({file.countLabel})
                    </span>
                  </Badge>
                ))
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                accept=".csv,.json,.geojson"
                aria-label="Upload CSV or JSON files"
                className="hidden"
                multiple
                onChange={handleDirectUpload}
                type="file"
              />
              <SmoothButton
                className="h-10 shrink-0 gap-2 px-4 text-sm hover:bg-muted hover:text-foreground"
                disabled={isIngesting}
                onClick={() => fileInputRef.current?.click()}
                prefix={<Plus aria-hidden="true" className="h-4 w-4" />}
                size="default"
                type="button"
                variant="outline"
              >
                {isIngesting ? 'Loading...' : 'Add CSV / JSON'}
              </SmoothButton>
              <SmoothButton
                className="h-10 shrink-0 gap-2 px-4 text-sm hover:bg-muted hover:text-foreground"
                onClick={openDataDrawer}
                prefix={<FolderOpen aria-hidden="true" className="h-4 w-4" />}
                size="default"
                type="button"
                variant="ghost"
              >
                Manage Files
              </SmoothButton>
            </div>
          </div>
        </section>

        {/* Dataset Integrity Checks (sorted Fail -> Pass -> Idle) */}
        <section aria-labelledby="integrity-checks-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h2
                className="font-display text-base font-semibold uppercase tracking-wider text-foreground"
                id="integrity-checks-heading"
              >
                Dataset Integrity Checks
              </h2>
              <p className="text-sm text-pretty break-words text-muted-foreground">
                Failures are shown first; rules evaluate any uploaded dataset equally.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {datasetFailingCount > 0 && (
                <SmoothButton
                  aria-pressed={effectiveFailuresOnly}
                  className={cn(
                    'h-9 gap-2 px-3.5 text-sm',
                    effectiveFailuresOnly
                      ? 'border-destructive/55 bg-destructive/12 text-destructive-ink hover:bg-destructive/18 hover:text-destructive-ink'
                      : 'hover:bg-muted hover:text-foreground'
                  )}
                  onClick={() => setFailuresOnly((prev) => !prev)}
                  prefix={<AlertTriangle aria-hidden="true" className="h-4 w-4" />}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Failures only
                </SmoothButton>
              )}

              <SmoothButton
                aria-pressed={explainAll}
                className={cn(
                  'h-9 gap-2 px-3.5 text-sm',
                  !explainAll && 'hover:bg-muted hover:text-foreground'
                )}
                onClick={() => {
                  setExplainAll((prev) => !prev);
                  setExplanationOverrides({});
                }}
                prefix={
                  explainAll ? (
                    <ChevronUp aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    <ChevronDown aria-hidden="true" className="h-4 w-4" />
                  )
                }
                size="sm"
                type="button"
                variant={explainAll ? 'secondary' : 'outline'}
              >
                Explain all rules
              </SmoothButton>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {visibleDatasetGates.map((gate) => {
              const isFail = gate.status === 'fail';
              const isIdle = gate.status === 'idle';
              const desc = GATE_DESCRIPTIONS[gate.id];
              const glossaryKey = GATE_GLOSSARY[gate.id];
              const isExpanded = Boolean(expandedRefs[gate.id]);
              const isExplanationOpen = explanationOverrides[gate.id] ?? (explainAll || isFail);
              const visibleRefs = isExpanded ? gate.sampleRefs : gate.sampleRefs.slice(0, 3);
              const hiddenRefCount = Math.max(0, gate.sampleRefs.length - 3);
              const explainPanelId = `gate-explain-${gate.id}`;

              return (
                <article
                  key={gate.id}
                  className={cn(
                    'flex min-w-0 flex-col justify-between gap-3 rounded-xl border p-4 transition-colors',
                    isFail
                      ? 'border-destructive/65 bg-destructive/10'
                      : isIdle
                        ? 'border-dashed border-border/70 bg-muted/25'
                        : 'border-border bg-card/95'
                  )}
                  data-gate-card={gate.id}
                >
                  <div className="space-y-2.5">
                    {/* Title Row */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="rounded-md border border-border/80 bg-background/85 px-1.5 py-0.5 font-mono text-xs font-semibold text-muted-foreground">
                          {gate.id}
                        </span>
                        <h3 className="font-display text-base font-semibold text-foreground">
                          {desc.title}
                        </h3>
                        {glossaryKey && <GlossaryHint term={glossaryKey} />}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {gate.affectedCount > 0 && (
                          <Badge
                            className="h-auto border-destructive/50 bg-destructive/15 px-2 py-0.5 font-mono text-xs font-semibold text-destructive-ink tabular-nums"
                            variant="outline"
                          >
                            {gate.affectedCount.toLocaleString()} affected
                          </Badge>
                        )}
                        <GateStatusPill gate={gate} />
                      </div>
                    </div>

                    {/* Prominent Live Finding Summary */}
                    <p
                      className={cn(
                        'text-sm leading-relaxed text-pretty break-words',
                        isFail
                          ? 'font-medium text-destructive-ink'
                          : isIdle
                            ? 'text-foreground/90'
                            : 'font-medium text-foreground'
                      )}
                    >
                      {gate.summary}
                    </p>

                    {/* Expandable Sample Refs on Failing Rules */}
                    {isFail && gate.sampleRefs.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1.5">
                          {visibleRefs.map((ref) => (
                            <span
                              key={ref}
                              className="max-w-full whitespace-normal break-all rounded border border-destructive/35 bg-background/85 px-2 py-0.5 font-mono text-xs text-destructive-ink"
                            >
                              {formatSampleRef(ref)}
                            </span>
                          ))}
                        </div>

                        {hiddenRefCount > 0 && (
                          <SmoothButton
                            aria-expanded={isExpanded}
                            className="h-9 gap-1.5 px-3 font-mono text-sm font-medium text-foreground/85 hover:bg-background/70 hover:text-foreground"
                            onClick={() =>
                              setExpandedRefs((prev) => ({
                                ...prev,
                                [gate.id]: !isExpanded,
                              }))
                            }
                            prefix={
                              isExpanded ? (
                                <ChevronUp aria-hidden="true" className="h-4 w-4" />
                              ) : (
                                <ChevronDown aria-hidden="true" className="h-4 w-4" />
                              )
                            }
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            {isExpanded
                              ? 'Show fewer samples'
                              : `Show +${hiddenRefCount} more sample${hiddenRefCount === 1 ? '' : 's'}`}
                          </SmoothButton>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Progressive Disclosure: What & Why */}
                  <div className="space-y-2 border-t border-border/60 pt-2">
                    <SmoothButton
                      aria-controls={explainPanelId}
                      aria-expanded={isExplanationOpen}
                      className="h-9 gap-1.5 px-3 text-sm font-medium text-muted-foreground hover:bg-background/75 hover:text-foreground"
                      onClick={() =>
                        setExplanationOverrides((prev) => ({
                          ...prev,
                          [gate.id]: !isExplanationOpen,
                        }))
                      }
                      prefix={
                        isExplanationOpen ? (
                          <ChevronUp aria-hidden="true" className="h-4 w-4" />
                        ) : (
                          <ChevronDown aria-hidden="true" className="h-4 w-4" />
                        )
                      }
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      What &amp; Why
                    </SmoothButton>

                    {isExplanationOpen && (
                      <div
                        className="space-y-1 text-sm leading-relaxed text-pretty break-words text-muted-foreground"
                        id={explainPanelId}
                      >
                        <p>
                          <span className="font-medium text-foreground">What it checks: </span>
                          {desc.what}
                        </p>
                        <p>
                          <span className="font-medium text-foreground">Why it matters: </span>
                          {desc.why}
                        </p>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* R7 Paper Claim Checker */}
        <section
          aria-labelledby="paper-claim-checker-heading"
          className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card/95 p-5 shadow-xl backdrop-blur-md"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <FileSearch aria-hidden="true" className="h-4 w-4 text-brand" />
                <span className="rounded-md border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-xs font-semibold text-muted-foreground">
                  R7
                </span>
                <h2
                  className="font-display text-base font-semibold text-foreground"
                  id="paper-claim-checker-heading"
                >
                  Paper Claim Checker
                </h2>
              </div>
              <p className="max-w-3xl text-sm leading-relaxed text-pretty break-words text-muted-foreground">
                <span className="font-medium text-foreground">What &amp; Why: </span>
                {GATE_DESCRIPTIONS.R7.what} {GATE_DESCRIPTIONS.R7.why}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {showRestoreDraft && (
                <SmoothButton
                  className="h-10 gap-2 px-4 text-sm hover:bg-muted hover:text-foreground"
                  onClick={handleRestoreDraft}
                  prefix={<RotateCcw aria-hidden="true" className="h-4 w-4" />}
                  size="default"
                  type="button"
                  variant="ghost"
                >
                  Restore Draft
                </SmoothButton>
              )}
              <SmoothButton
                className="h-10 gap-2 px-4 text-sm hover:bg-muted hover:text-foreground"
                onClick={handleLoadExample}
                prefix={<Sparkles aria-hidden="true" className="h-4 w-4" />}
                size="default"
                type="button"
                variant="outline"
              >
                Try Example Claim
              </SmoothButton>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-medium text-muted-foreground" htmlFor="r7-prose-input">
                Draft paragraph or table caption
              </label>
              {proseInput && (
                <SmoothButton
                  className="h-9 px-3.5 font-mono text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={handleClearProse}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Clear prose
                </SmoothButton>
              )}
            </div>
            <textarea
              aria-label="Report prose input for R7 number verification"
              className="min-h-28 w-full resize-y rounded-xl border border-border bg-background/85 p-3 font-sans text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              id="r7-prose-input"
              onChange={(e) => auditProse(e.target.value)}
              placeholder="Paste a paragraph or table caption from your paper to check every number against your uploaded files..."
              value={proseInput}
            />
          </div>

          <span aria-live="polite" className="sr-only">
            {hasProse ? debouncedProseAnnouncement : ''}
          </span>

          {!hasProse ? (
            <p className="border-t border-border/70 pt-3 text-sm text-pretty break-words text-muted-foreground">
              Highlighted numbers and exact source file citations will appear here once you paste or
              type text.
            </p>
          ) : (
            <div className="space-y-3 border-t border-border/70 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium text-foreground">Verification Preview</span>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span className="text-green-ink">{proseAudit.matchedCount} verified</span>
                  <span className="text-muted-foreground">·</span>
                  <span
                    className={cn(
                      proseAudit.untraceableCount > 0
                        ? 'font-semibold text-destructive-ink'
                        : 'text-muted-foreground'
                    )}
                  >
                    {proseAudit.untraceableCount} untraceable
                  </span>
                </div>
              </div>

              <div className="min-h-12 rounded-lg bg-background/60 p-3.5 text-sm leading-relaxed break-words text-foreground/95">
                {renderHighlightedProse(proseInput, proseAudit.tokens)}
              </div>

              {proseAudit.untraceableCount > 0 && loadedFiles.length > 0 && (
                <p className="text-sm text-pretty break-words text-muted-foreground">
                  Note: R7 checks only raw numbers present in the {loadedFiles.length} file
                  {loadedFiles.length === 1 ? '' : 's'} currently loaded above. Computed
                  percentages, dates, or numbers from unloaded experiments will appear untraceable
                  until those files are added.
                </p>
              )}

              {/* Extracted Claims Ledger (hairline-separated, horizontal scroll on mobile, zero nested card border) */}
              {uniqueLedgerRows.length > 0 && (
                <div className="space-y-2 border-t border-border/70 pt-3">
                  <h3
                    className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                    id="r7-ledger-heading"
                  >
                    Extracted Claims Ledger ({uniqueLedgerRows.length})
                  </h3>
                  <div className="overflow-x-auto">
                    <table
                      aria-labelledby="r7-ledger-heading"
                      className="w-full min-w-[560px] text-left text-sm"
                    >
                      <thead className="border-b border-border/70 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-medium" scope="col">
                            Number
                          </th>
                          <th className="px-3 py-2 font-medium" scope="col">
                            Status
                          </th>
                          <th className="px-3 py-2 font-medium" scope="col">
                            Source in Uploaded Files
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {uniqueLedgerRows.map((row) => (
                          <tr key={`${row.raw}|${row.matched}|${row.sourceFile ?? 'none'}`}>
                            <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-foreground tabular-nums">
                              {row.raw}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2">
                              {row.matched ? (
                                <span className="inline-flex items-center gap-1 font-medium text-green-ink">
                                  <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                                  Verified
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-destructive-ink">
                                  <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
                                  Not in loaded files
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2">
                              {row.matched ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="break-all font-mono text-foreground/90">
                                    {row.sourceFile} — {row.provenanceRef}
                                  </span>
                                  {row.matchKind && (
                                    <span
                                      className={cn(
                                        'inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-xs font-medium',
                                        row.matchKind === 'metric'
                                          ? 'border-green/40 bg-green/10 text-green-ink'
                                          : 'border-border bg-muted/60 text-foreground/85'
                                      )}
                                      data-match-kind={row.matchKind}
                                    >
                                      {row.matchKind === 'metric' ? 'Metric' : 'Count / Metadata'}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="break-words text-muted-foreground">
                                  No matching number found in loaded CSV/JSON data
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
