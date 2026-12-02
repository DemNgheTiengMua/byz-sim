import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ErrorBoundaryProps {
  children: ReactNode;
  onClearMemory?: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/** Isolates module render failures so TopNav and RightDrawer recovery controls stay responsive. */
export class ViewErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ViewErrorBoundary caught module render error:', error, info.componentStack);
  }

  private handleResetView = () => {
    this.setState({ error: null });
  };

  private handleClearAndReset = () => {
    this.props.onClearMemory?.();
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <div className="flex h-full w-full items-center justify-center p-4 pt-24 pb-24 sm:p-8">
        <div
          className="w-full max-w-lg rounded-2xl border border-destructive/50 bg-card/95 p-6 shadow-2xl backdrop-blur-xl sm:p-8"
          role="alert"
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-destructive/40 bg-destructive/12 text-destructive">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="font-display text-xl font-bold tracking-tight text-foreground">
                View failed to render
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                An unexpected error interrupted this module. Loaded files remain isolated in memory.
              </p>
            </div>
          </div>

          <pre className="mt-4 max-h-32 overflow-y-auto rounded-lg border border-destructive/25 bg-background/85 p-3 font-mono text-xs whitespace-pre-wrap break-all text-destructive">
            {this.state.error.message || 'Unknown module rendering error'}
          </pre>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <Button
              className="min-h-10 gap-2"
              onClick={this.handleResetView}
              size="sm"
              type="button"
              variant="outline"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry View
            </Button>
            {this.props.onClearMemory && (
              <Button
                className="min-h-10"
                onClick={this.handleClearAndReset}
                size="sm"
                type="button"
                variant="destructive"
              >
                Clear Loaded Data &amp; Reset
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
