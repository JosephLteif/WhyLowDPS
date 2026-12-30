import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

export type NoticeVariant = 'default' | 'success' | 'warning' | 'error' | 'info';

/** The surface every notification shares, whatever is inside. */
export const NOTICE_SURFACE =
  'pointer-events-auto relative w-full overflow-hidden rounded-xl border bg-surface/95 shadow-2xl shadow-black/40 backdrop-blur-sm';

const VARIANTS = {
  default: { border: 'border-border', icon: 'bg-gold/10 text-gold', Icon: Info },
  success: {
    border: 'border-emerald-500/30',
    icon: 'bg-emerald-500/10 text-emerald-300',
    Icon: CheckCircle2,
  },
  warning: {
    border: 'border-amber-500/30',
    icon: 'bg-amber-500/10 text-amber-300',
    Icon: AlertCircle,
  },
  error: { border: 'border-red-500/30', icon: 'bg-red-500/10 text-red-300', Icon: AlertCircle },
  info: { border: 'border-sky-500/30', icon: 'bg-sky-500/10 text-sky-300', Icon: Info },
};

type NoticeCardProps = Omit<ComponentPropsWithoutRef<'div'>, 'title'> & {
  title: string;
  description?: ReactNode;
  variant?: NoticeVariant;
  icon?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  /** Percent done. Null when it is not known yet, undefined for no bar. */
  progress?: number | null;
  /** Small lines under the progress bar, such as speed and size. */
  details?: string[];
  actions?: ReactNode;
};

export default function NoticeCard({
  title,
  description,
  variant = 'default',
  icon,
  onDismiss,
  dismissLabel = `Dismiss ${title}`,
  progress,
  details = [],
  actions,
  className = '',
  children,
  ...rest
}: NoticeCardProps) {
  const { border, icon: iconColors, Icon } = VARIANTS[variant];
  return (
    <div className={`${NOTICE_SURFACE} p-4 ${border} ${className}`} {...rest}>
      <div className="flex items-start gap-3">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconColors}`}
        >
          {icon ?? <Icon className="h-4 w-4" strokeWidth={2} />}
        </div>
        <div className="min-w-0 flex-1 pt-1.5">
          <p className="text-sm font-semibold text-zinc-100">{title}</p>
          {description ? (
            <div className="mt-1 text-xs leading-5 break-words text-zinc-400">{description}</div>
          ) : null}
          {progress !== undefined && (
            <div
              role="progressbar"
              aria-label={title}
              aria-valuenow={progress ?? undefined}
              className="mt-2 h-1 overflow-hidden rounded-full bg-zinc-800"
            >
              <div
                className={`from-gold-dark to-gold h-full rounded-full bg-gradient-to-r ${
                  progress === null ? 'w-1/3 animate-pulse' : 'transition-[width] duration-200'
                }`}
                style={progress === null ? undefined : { width: `${progress}%` }}
              />
            </div>
          )}
          {details.length > 0 && (
            <div className="text-2xs mt-2 space-y-0.5 text-zinc-400 tabular-nums">
              {details.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}
          {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions}</div> : null}
        </div>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            className="focus-visible:ring-gold/60 rounded-md p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-200 focus-visible:ring-2 focus-visible:outline-none"
            aria-label={dismissLabel}
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        ) : null}
      </div>
      {children}
    </div>
  );
}
