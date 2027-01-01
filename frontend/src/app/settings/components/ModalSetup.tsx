import { formatUsd } from '../../lib/modal-estimate';

const STEPS = ['tools', 'sign_in', 'worker', 'key', 'check'] as const;

export interface ModalSetupProgress {
  state: 'running' | 'done' | 'failed';
  /** The step that runs, or that failed. */
  step: (typeof STEPS)[number];
  detail: string | null;
  sign_in_url: string | null;
  sign_in_code: string | null;
  error: string | null;
}

type Look = 'waiting' | 'running' | 'done' | 'failed';

const TITLES: Record<ModalSetupProgress['step'], string> = {
  tools: 'Get the setup tools',
  sign_in: 'You sign in on Modal’s website',
  worker: 'Add WhyLowDps to your Modal account',
  key: 'Create a key for this PC',
  check: 'Test the connection',
};

const explain = (path: string | null): Record<ModalSetupProgress['step'], string> => ({
  tools: 'Downloads about 50 MB to a temporary folder, which is deleted at the end.',
  sign_in:
    'Modal opens in your browser. Sign in, or create an account and add a card there. WhyLowDps never sees your password or card.',
  worker:
    'Adds an app called whylowdps-sim, which runs your sims. It costs nothing while no sim runs. The first time can take a few minutes.',
  key: `The key can start sims but cannot change your account. It is saved in ${path ?? 'a private file'} on this PC. WhyLowDps then gives up its access to the rest of your account.`,
  check: 'Asks the new app on Modal for its version. No sim runs.',
});

const LOOKS: Record<Look, { mark: string; markClass: string; titleClass: string; label: string }> =
  {
    waiting: {
      mark: '',
      markClass: 'border-white/20 text-zinc-300',
      titleClass: 'text-zinc-200',
      label: '',
    },
    running: {
      mark: '',
      markClass: 'border-gold border-t-transparent animate-spin motion-reduce:animate-none',
      titleClass: 'text-gold',
      label: 'In progress',
    },
    done: {
      mark: '✓',
      markClass: 'border-emerald-400/60 text-emerald-300',
      titleClass: 'text-zinc-300',
      label: 'Done',
    },
    failed: {
      mark: '!',
      markClass: 'border-red-400/60 text-red-300',
      titleClass: 'text-red-300',
      label: 'Failed',
    },
  };

function SignIn({ url, code }: { url: string; code: string | null }) {
  return (
    <div className="space-y-2 pt-1">
      <p className="text-zinc-100">Waiting for you to sign in.</p>
      {code && (
        <p className="text-zinc-300">
          If Modal asks for a code, enter{' '}
          <strong className="font-mono text-sm text-zinc-100">{code}</strong>
        </p>
      )}
      <p className="text-zinc-300">
        No page opened?{' '}
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-gold underline">
          Open Modal&apos;s sign-in page
        </a>
      </p>
    </div>
  );
}

/** What connecting does, step by step: before it starts, while it runs, and where it failed. */
export function ModalSetupSteps({
  setup,
  path,
}: {
  setup: ModalSetupProgress | null;
  path: string | null;
}) {
  const at = setup ? STEPS.indexOf(setup.step) : -1;
  const explanations = explain(path);
  return (
    <ol className="max-w-2xl space-y-3" aria-label="Steps to connect Modal">
      {STEPS.map((step, index) => {
        const look: Look =
          !setup || index > at
            ? 'waiting'
            : index < at
              ? 'done'
              : setup.state === 'failed'
                ? 'failed'
                : 'running';
        const { mark, markClass, titleClass, label } = LOOKS[look];
        return (
          <li
            key={step}
            className="flex gap-3 text-xs"
            aria-current={look === 'running' ? 'step' : undefined}
          >
            <span
              aria-hidden
              className={`mt-px flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] tabular-nums ${markClass}`}
            >
              {look === 'waiting' ? index + 1 : mark}
            </span>
            <div className="min-w-0 space-y-1">
              <p className={`text-sm ${titleClass}`}>
                {TITLES[step]}
                {label && <span className="sr-only"> ({label})</span>}
              </p>
              {look !== 'done' && <p className="text-zinc-400">{explanations[step]}</p>}
              {look === 'running' && setup?.detail && (
                <p className="text-zinc-100 tabular-nums">{setup.detail}…</p>
              )}
              {look === 'running' && setup?.sign_in_url && (
                <SignIn url={setup.sign_in_url} code={setup.sign_in_code} />
              )}
              {look === 'failed' && (
                <p role="alert" className="break-words text-red-300">
                  {setup?.error ?? 'It stopped without a reason.'}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function ModalCosts({ cap }: { cap: number }) {
  return (
    <p className="max-w-2xl text-xs text-zinc-300">
      Connecting is free. Afterwards Modal builds SimC once, for about $0.05. WhyLowDps stops using
      Modal at {formatUsd(cap)} a month, and you can change that limit here.
    </p>
  );
}
