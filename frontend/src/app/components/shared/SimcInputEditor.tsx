'use client';

import { useRef, useState, type ReactNode, type UIEvent } from 'react';

type SimcInputEditorProps = {
  title: string;
  /** Shown at the end of the title row. */
  actions?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  onPaste?: (value: string) => void;
  placeholder: string;
};

function renderSimcLine(line: string) {
  if (!line) return null;

  if (/^\s*#\s*Checksum:/i.test(line)) {
    return <span className="text-amber-300">{line}</span>;
  }
  if (/^\s*#/.test(line)) {
    return <span className="text-zinc-400">{line}</span>;
  }

  const kv = line.match(/^(\s*)([A-Za-z0-9_.-]+)(\s*=\s*)(.*)$/);
  if (!kv) return <span className="text-zinc-300">{line}</span>;

  const [, indent, key, sep, rawValue] = kv;
  const valueClass =
    /^".*"$/.test(rawValue) || /^[A-Za-z_/-]+$/.test(rawValue)
      ? 'text-emerald-300'
      : /^\d+(?:\.\d+)?$/.test(rawValue)
        ? 'text-sky-300'
        : 'text-zinc-300';

  return (
    <>
      <span className="text-zinc-300">{indent}</span>
      <span className="text-gold">{key}</span>
      <span className="text-zinc-400">{sep}</span>
      <span className={valueClass}>{rawValue}</span>
    </>
  );
}

export default function SimcInputEditor({
  title,
  actions,
  value,
  onChange,
  onPaste,
  placeholder,
}: SimcInputEditorProps) {
  const [expanded, setExpanded] = useState(false);
  const preRef = useRef<HTMLPreElement | null>(null);
  const editorHeight = expanded ? 'h-[28rem]' : 'h-40';

  const syncScroll = (e: UIEvent<HTMLTextAreaElement>) => {
    if (!preRef.current) return;
    preRef.current.scrollTop = e.currentTarget.scrollTop;
    preRef.current.scrollLeft = e.currentTarget.scrollLeft;
  };

  const lines = value.split('\n');

  // Keep text metrics aligned between pre and textarea so colorized text matches cursor positions.
  const typographyClasses = 'font-mono text-xs leading-[1.6] whitespace-pre px-4 py-3';

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">{title}</h2>
        <div className="flex items-center gap-2">
          {(value || expanded) && (
            <button
              type="button"
              onClick={() => setExpanded((current) => !current)}
              aria-expanded={expanded}
              className="btn-sm"
            >
              {expanded ? 'Collapse' : 'Expand'}
            </button>
          )}
          {actions}
        </div>
      </div>
      <div className="relative w-full rounded-lg border border-border bg-surface-2 shadow-sm transition-all duration-150 focus-within:border-gold/50 focus-within:ring-2 focus-within:ring-gold/20">
        <pre
          ref={preRef}
          aria-hidden
          className={`pointer-events-none absolute inset-0 ${editorHeight} scrollbar-none w-full overflow-hidden ${typographyClasses}`}
        >
          {value ? (
            lines.map((line, idx) => (
              <span key={idx}>
                {renderSimcLine(line)}
                {idx < lines.length - 1 ? '\n' : null}
              </span>
            ))
          ) : (
            <span className="text-zinc-400 opacity-0">{placeholder}</span>
          )}
        </pre>
        <textarea
          data-tour="simc-input-field"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={(e) => onPaste?.(e.clipboardData.getData('text'))}
          onScroll={syncScroll}
          placeholder={placeholder}
          spellCheck={false}
          className={`relative block ${editorHeight} w-full resize-none overflow-auto bg-transparent text-transparent placeholder-zinc-500 caret-zinc-100 focus:outline-none ${typographyClasses}`}
        />
      </div>
    </div>
  );
}
