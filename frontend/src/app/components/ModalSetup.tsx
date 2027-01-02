import { formatUsd } from '../lib/modal-estimate';
import type { ModalConnection, ModalMessage, ModalSetupProgress } from '../lib/useModalConnection';
import ModalIcon from './shared/ModalIcon';

const STEPS = ['tools', 'sign_in', 'worker', 'key', 'check'] as const;

type Look = 'waiting' | 'running' | 'done' | 'failed';

const TITLES: Record<ModalSetupProgress['step'], string> = {
  tools: 'Get the setup tools',
  sign_in: 'You sign in on Modal’s website',
  worker: 'Add WhyLowDps to your Modal account',
  key: 'Create a key for this PC',
  check: 'Test the connection',
};

const EXPLANATIONS: Record<ModalSetupProgress['step'], string> = {
  tools: 'Downloads about 50 MB to a temporary folder, which is deleted at the end.',
  sign_in:
    'Modal opens in your browser. Sign in, or create an account and add a card there. WhyLowDps never sees your password or card.',
  worker:
    'Adds an app called whylowdps-sim, which runs your sims. It costs nothing while no sim runs. The first time can take a few minutes.',
  key: 'The key can start sims but cannot change your account. It is saved with the app on this PC. WhyLowDps then gives up its access to the rest of your account.',
  check: 'Asks the new app on Modal for its version. No sim runs.',
};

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
function SetupSteps({ setup }: { setup: ModalSetupProgress | null }) {
  const at = setup ? STEPS.indexOf(setup.step) : -1;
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
              {look !== 'done' && <p className="text-zinc-400">{EXPLANATIONS[step]}</p>}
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

const MESSAGE_COLOR = {
  success: 'text-emerald-300',
  error: 'text-red-300',
  info: 'text-zinc-300',
};

export function ModalMessageText({ message }: { message: ModalMessage }) {
  if (!message) return null;
  return (
    <p
      role={message.type === 'error' ? 'alert' : 'status'}
      className={`text-xs ${MESSAGE_COLOR[message.type]}`}
    >
      {message.text}
    </p>
  );
}

export function ModalIntro() {
  return (
    <p className="mt-1 max-w-2xl text-xs text-zinc-400">
      Run big sims on fast rented computers and keep your PC free.{' '}
      <a
        href="https://modal.com/pricing"
        target="_blank"
        rel="noopener noreferrer"
        className="text-zinc-200 underline"
      >
        Modal
      </a>{' '}
      currently includes $30 of computing each month on its free plan, enough for well over 100 big
      sims. You need to add a card on Modal&apos;s site, and Modal charges it for anything above
      that. You choose where each sim runs when you start it.
    </p>
  );
}

const SECONDARY_BUTTON =
  'rounded-lg border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-semibold text-zinc-100 transition-colors hover:bg-white/10 disabled:opacity-50';

/** Connects an account: what will happen, how far it is, and the buttons. For the settings and the sim pages. */
export function ModalConnectSteps({
  connection,
  inWindow = false,
  onClose,
}: {
  connection: ModalConnection;
  inWindow?: boolean;
  /** After the user closes a failed setup. */
  onClose?: () => void;
}) {
  const { status, setup, settingUp, failed, busy, message, runSetup } = connection;
  return (
    <>
      {status?.available && (
        <>
          <p role="status" className="text-sm text-zinc-100">
            {settingUp
              ? `Connecting your Modal account. You can ${inWindow ? 'close this window' : 'leave this page'}, it continues.`
              : failed
                ? 'Connecting stopped. Nothing on this PC changed.'
                : 'What happens when you connect:'}
          </p>
          <SetupSteps setup={settingUp || failed ? setup : null} />
          <p className="max-w-2xl text-xs text-zinc-300">
            Connecting is free. Afterwards Modal gets SimC, which is usually free and otherwise
            about $0.05. WhyLowDps stops using Modal at {formatUsd(status.monthly_cap_usd)} a month,
            and you can change that limit {inWindow ? 'in Settings > Faster Sims' : 'here'}.
          </p>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {!settingUp && (
          <button
            type="button"
            onClick={() => void runSetup('setup')}
            disabled={!status || busy !== null}
            className="btn-modal px-5 py-2.5 text-sm"
          >
            {!failed && <ModalIcon />}
            {failed ? 'Try again' : 'Connect Modal'}
          </button>
        )}
        {(settingUp || failed) && (
          <button
            type="button"
            onClick={() => void runSetup('setup/cancel').then(() => failed && onClose?.())}
            disabled={busy !== null}
            className={SECONDARY_BUTTON}
          >
            {failed ? 'Close' : 'Cancel'}
          </button>
        )}
        <ModalMessageText message={message} />
      </div>
    </>
  );
}
