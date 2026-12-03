import {
  Content as PopoverContent,
  Portal as PopoverPortal,
  Root as PopoverRoot,
  Trigger as PopoverTrigger,
} from '@radix-ui/react-popover';
import { Compass, Globe, Layers } from 'lucide-react';
import type { CartoBasemapStyle, MapMode, ThemeMode } from '@/core/types';
import { cn } from '@/lib/utils';

interface MapLayersPopoverProps {
  pitch25D: boolean;
  onSetPitch25D: (pitch25D: boolean) => void;
  showFlowPillars: boolean;
  onSetShowFlowPillars: (show: boolean) => void;
  mapMode: MapMode;
  theme: ThemeMode;
  cartoStyle: CartoBasemapStyle;
  onSetCartoStyle: (style: CartoBasemapStyle) => void;
}

export function MapLayersPopover({
  pitch25D,
  onSetPitch25D,
  showFlowPillars,
  onSetShowFlowPillars,
  mapMode,
  theme,
  cartoStyle,
  onSetCartoStyle,
}: MapLayersPopoverProps) {
  const isOffline = mapMode === 'offline';

  return (
    <PopoverRoot>
      <PopoverTrigger asChild>
        <button
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-card/90 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-md transition-colors hover:bg-muted/80"
          type="button"
        >
          <Layers className="h-3.5 w-3.5 text-brand" />
          Layers
        </button>
      </PopoverTrigger>

      <PopoverPortal>
        <PopoverContent
          align="end"
          className="z-50 w-72 rounded-xl border border-border bg-card/96 p-3.5 text-card-foreground shadow-2xl backdrop-blur-md outline-none"
          sideOffset={8}
        >
          <h4 className="pb-2 text-xs font-semibold tracking-wide text-foreground uppercase">
            Map Layers & Camera
          </h4>

          <div className="divide-y divide-border/60 border-t border-border/60 text-xs">
            <div className="flex items-center justify-between gap-2 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <Compass className="h-3.5 w-3.5" />
                Projection
              </span>
              <div className="inline-flex rounded-md border border-border/70 bg-background/60 p-0.5">
                <button
                  aria-pressed={pitch25D}
                  className={cn(
                    'cursor-pointer rounded px-2 py-1 text-[11px] font-medium transition-colors',
                    pitch25D ? 'bg-brand/15 text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                  onClick={() => onSetPitch25D(true)}
                  type="button"
                >
                  2.5D (45°)
                </button>
                <button
                  aria-pressed={!pitch25D}
                  className={cn(
                    'cursor-pointer rounded px-2 py-1 text-[11px] font-medium transition-colors',
                    !pitch25D ? 'bg-brand/15 text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                  onClick={() => onSetPitch25D(false)}
                  type="button"
                >
                  2D (0°)
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-muted-foreground">2.5D Flow Pillars</span>
              <button
                aria-pressed={showFlowPillars}
                className={cn(
                  'cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors',
                  showFlowPillars
                    ? 'border-brand/40 bg-brand/12 text-foreground'
                    : 'border-border/70 bg-background/60 text-muted-foreground hover:text-foreground',
                )}
                onClick={() => onSetShowFlowPillars(!showFlowPillars)}
                type="button"
              >
                {showFlowPillars ? 'Visible' : 'Hidden'}
              </button>
            </div>

            <div className="pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Globe className="h-3.5 w-3.5" />
                  Carto Basemap
                </span>
                {isOffline && (
                  <span className="text-[11px] text-muted-foreground">Online only</span>
                )}
              </div>

              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  aria-pressed={cartoStyle === 'auto'}
                  className={cn(
                    'rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors',
                    isOffline
                      ? 'cursor-not-allowed border-border/40 text-muted-foreground/60'
                      : cartoStyle === 'auto'
                        ? 'cursor-pointer border-brand/40 bg-brand/12 text-foreground'
                        : 'cursor-pointer border-border/70 text-muted-foreground hover:text-foreground',
                  )}
                  disabled={isOffline}
                  onClick={() => onSetCartoStyle('auto')}
                  type="button"
                >
                  {theme === 'dark' ? 'Dark Matter' : 'Positron'}
                </button>
                <button
                  aria-pressed={cartoStyle === 'voyager'}
                  className={cn(
                    'rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors',
                    isOffline
                      ? 'cursor-not-allowed border-border/40 text-muted-foreground/60'
                      : cartoStyle === 'voyager'
                        ? 'cursor-pointer border-brand/40 bg-brand/12 text-foreground'
                        : 'cursor-pointer border-border/70 text-muted-foreground hover:text-foreground',
                  )}
                  disabled={isOffline}
                  onClick={() => onSetCartoStyle('voyager')}
                  type="button"
                >
                  Voyager
                </button>
              </div>
            </div>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  );
}
