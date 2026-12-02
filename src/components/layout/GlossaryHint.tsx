import { HelpCircle } from 'lucide-react';
import RichTooltip from '@/components/smoothui/rich-popover';
import { GLOSSARY_HINTS } from '@/core/constants';

interface GlossaryHintProps {
  term: keyof typeof GLOSSARY_HINTS;
}

export function GlossaryHint({ term }: GlossaryHintProps) {
  const entry = GLOSSARY_HINTS[term];
  if (!entry) return null;

  return (
    <RichTooltip
      description={entry.definition}
      icon={<HelpCircle className="h-3.5 w-3.5 text-brand" />}
      side="top"
      title={entry.title}
      trigger={
        <button
          aria-label={`Explain ${entry.title}`}
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          type="button"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>
      }
    />
  );
}
