import { Radio, X } from 'lucide-react';
import { GlossaryHint } from '@/components/layout/GlossaryHint';
import SmoothButton from '@/components/smoothui/smooth-button';
import type { MapClientSummary } from '@/core/mapData';
import type { SensorFeature } from '@/core/types';

interface SensorInspectorProps {
  sensor: SensorFeature | null;
  clientSummary: MapClientSummary | null;
  isClientIsolated: boolean;
  onIsolateClient: (client: string | null) => void;
  onCloseSensor: () => void;
}

function formatFinite(value: unknown, digits: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : 'null';
}

export function SensorInspector({
  sensor,
  clientSummary,
  isClientIsolated,
  onIsolateClient,
  onCloseSensor,
}: SensorInspectorProps) {
  if (!sensor && !clientSummary) return null;

  const props = sensor?.properties;
  const coords = sensor?.geometry.coordinates;

  return (
    <aside
      aria-label="Spatial inspector"
      className="pointer-events-auto max-h-[min(220px,28dvh)] w-[min(17.5rem,calc(100vw-6.75rem))] overflow-y-auto rounded-xl border border-border/80 bg-card/94 text-card-foreground shadow-xl backdrop-blur-md md:max-h-[min(360px,calc(100dvh-var(--map-top-clearance,84px)-32px))] md:w-80 md:overflow-y-auto"
    >
      {clientSummary && (
        <div className="px-3.5 py-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="h-3 w-3 shrink-0 rounded-full ring-1 ring-white/25"
                style={{ backgroundColor: clientSummary.color }}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <h3 className="truncate font-mono text-sm font-semibold text-foreground">
                    {clientSummary.client}
                  </h3>
                  <GlossaryHint term="Client" />
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {clientSummary.sensorCount} Sensors · {clientSummary.corridorNames.join(', ')}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {isClientIsolated ? (
                <SmoothButton
                  aria-label="Show all Clients"
                  className="h-9 px-3.5 text-sm font-medium text-brand hover:bg-brand/10"
                  onClick={() => onIsolateClient(null)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Show All
                </SmoothButton>
              ) : (
                <SmoothButton
                  aria-label={`Isolate ${clientSummary.client}`}
                  className="h-9 px-3.5 text-sm font-medium text-brand hover:bg-brand/10"
                  onClick={() => onIsolateClient(clientSummary.client)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Isolate Client
                </SmoothButton>
              )}
              {isClientIsolated && !props && (
                <SmoothButton
                  aria-label="Close inspector"
                  className="h-9 w-9 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  onClick={() => onIsolateClient(null)}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <X className="h-4 w-4" />
                </SmoothButton>
              )}
            </div>
          </div>

          <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 border-t border-border/60 pt-2 text-sm sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Mean daytime flow</span>
              <span className="font-mono font-medium tabular-nums">
                {formatFinite(clientSummary.meanDaytime2019, 1)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Local gain</span>
              <span
                className={
                  typeof clientSummary.localGain === 'number' &&
                  Number.isFinite(clientSummary.localGain)
                    ? 'font-mono font-semibold text-green-ink tabular-nums'
                    : 'font-mono text-muted-foreground'
                }
                title={
                  clientSummary.localGain === null
                    ? 'Upload local_gain.json in Data & Control to compare Global vs. Local MAE'
                    : undefined
                }
              >
                {formatFinite(clientSummary.localGain, 2)}
              </span>
            </div>
            {clientSummary.localGain === null && (
              <p className="pt-0.5 text-xs text-muted-foreground sm:col-span-2">
                Upload <span className="font-mono text-foreground">local_gain.json</span> in{' '}
                <span className="font-medium text-foreground">Data &amp; Control</span> to populate
                Local gain.
              </p>
            )}
            {typeof clientSummary.maeGlobal === 'number' &&
              Number.isFinite(clientSummary.maeGlobal) &&
              typeof clientSummary.maeLocal === 'number' &&
              Number.isFinite(clientSummary.maeLocal) && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Global MAE</span>
                    <span className="font-mono tabular-nums">
                      {clientSummary.maeGlobal.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Local MAE</span>
                    <span className="font-mono text-green-ink tabular-nums">
                      {clientSummary.maeLocal.toFixed(2)}
                    </span>
                  </div>
                </>
              )}
          </div>
        </div>
      )}

      {props && coords && (
        <div className="border-t border-border/70 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Radio className="h-4 w-4 text-brand" />
              Sensor {props.id}
              <GlossaryHint term="Sensor" />
            </span>
            <SmoothButton
              aria-label="Close sensor details"
              className="h-9 w-9 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
              onClick={onCloseSensor}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              <X className="h-4 w-4" />
            </SmoothButton>
          </div>

          <dl className="mt-1.5 space-y-1 text-sm">
            <div className="flex items-center justify-between">
              <dt className="flex items-center gap-1 text-muted-foreground">
                Corridor (fwy)
                <GlossaryHint term="Corridor" />
              </dt>
              <dd className="font-mono font-medium text-foreground">{props.fwy}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Client</dt>
              <dd className="font-mono font-medium text-foreground">{props.client}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Lanes</dt>
              <dd className="font-mono tabular-nums">{props.lanes}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Daytime flow (2019, veh/5m)</dt>
              <dd className="font-mono font-semibold text-foreground tabular-nums">
                {formatFinite(props.mean_daytime_2019, 2)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Lat / Lng</dt>
              <dd className="font-mono text-sm text-muted-foreground tabular-nums">
                {formatFinite(coords[1], 4)}, {formatFinite(coords[0], 4)}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </aside>
  );
}
