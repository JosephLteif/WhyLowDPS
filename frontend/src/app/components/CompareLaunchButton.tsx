'use client';

import { useEffect, useState, type ReactNode } from 'react';
import ModalWindow, { type ModalView } from './ModalWindow';
import ModalIcon from './shared/ModalIcon';
import { useSimContext } from './SimContext';
import SimRunButton, {
  type SimTarget,
  type SimTargetOption,
  type SimTargetSetting,
} from './SimRunButton';
import { API_URL, fetchJson } from '../lib/api';
import { buildFightStylePayload } from '../lib/fight-style';
import {
  classAndSpecLines,
  formatSimTime,
  formatTimeRange,
  formatUsd,
  formatUsdRange,
  isRough,
  limitResetDate,
  useSimEstimate,
  type ModalForecast,
  type ModalSimc,
  type ModalSpeed,
} from '../lib/modal-estimate';
import {
  getPresetThreads,
  SIM_PRECISION,
  SIMULATION_PERFORMANCE_PRESETS,
} from '../lib/sim-performance';
import { useModalConnection } from '../lib/useModalConnection';
import type { SimSubmitOptions } from '../lib/useSimSubmit';

interface CompareLaunchButtonProps {
  children: ReactNode;
  onSubmit: (choice: SimSubmitOptions) => void;
  disabled: boolean;
  submitting: boolean;
  dataTour?: string;
  /** How many setups the sim compares with the equipped gear, for the estimate. */
  setups: number;
  /** How many trinkets this PC tests first, to pick the ones to pair. */
  quickTests?: number;
}

const DEFAULT = 'default';

/** Workers times cores, from `Speed` in `backend/core/src/modal_offload/budget.rs`. */
const SPEED_LABEL: Record<ModalSpeed, string> = {
  standard: 'Standard, 64 cores',
  fast: 'Fast, 256 cores',
};

/** Why the PC and Modal cannot share a sim, or Modal cannot sim yet. */
const SIMC_LABEL: Record<Exclude<ModalSimc['state'], 'ready'>, string> = {
  updating: 'Updating SimC',
  limit: 'SimC is out of date',
  failed: 'SimC is out of date',
};

/** The menu shows the whole range. The button shows one number while that range is too wide to help. */
function expected(forecast: { seconds: number; seconds_range: [number, number] }) {
  const time = formatTimeRange(forecast.seconds_range);
  const rough = isRough(forecast.seconds_range);
  return { time, rough, shortTime: rough ? `about ${formatSimTime(forecast.seconds)}` : time };
}

function expectedCost(forecast: ModalForecast) {
  const cost = formatUsdRange(forecast.usd_range);
  const short = isRough(forecast.usd_range) && forecast.usd >= 0.01;
  return { cost, shortCost: short ? `about ${formatUsd(forecast.usd)}` : cost };
}

/** Starts a sim that compares setups, here or in the user's Modal account. Always back to this PC on a new visit, so
 * nobody spends money without choosing to. */
export default function CompareLaunchButton(props: CompareLaunchButtonProps) {
  const {
    scenarios,
    fightStyle,
    targetCount,
    fightLength,
    threads: savedThreads,
    simcInput,
  } = useSimContext();
  const [target, setTarget] = useState<SimTarget>('pc');
  const [speed, setSpeed] = useState<ModalSpeed>('standard');
  const [processorUse, setProcessorUse] = useState<string>(DEFAULT);
  const [maxThreads, setMaxThreads] = useState(0);
  const [view, setView] = useState<ModalView | 'closed' | null>(null);
  // Keeps following a setup after its window is closed, so the menu gets Modal when it is done.
  const connection = useModalConnection(view !== null);
  const account = connection.status?.available ? connection.status : null;

  useEffect(() => {
    let current = true;
    fetchJson<{ threads?: number }>(`${API_URL}/health`)
      .then((health) => {
        if (current) setMaxThreads(health?.threads ?? 0);
      })
      // Without it there is only the saved default.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  const preset = SIMULATION_PERFORMANCE_PRESETS.find(({ label }) => label === processorUse);
  const threadsOverride =
    preset && maxThreads ? getPresetThreads(maxThreads, preset.pct) : undefined;
  const threads = threadsOverride ?? savedThreads;
  const fights = scenarios.length > 0 ? scenarios : [{ fightStyle, targetCount, fightLength }];
  const estimate = useSimEstimate(
    props.disabled
      ? null
      : {
          setups: props.setups,
          ...(props.quickTests && { quick_tests: props.quickTests }),
          character: classAndSpecLines(simcInput),
          runs: fights.map((fight) => ({
            ...SIM_PRECISION,
            fight_style: fight.fightStyle,
            ...buildFightStylePayload(fight.fightStyle, fight.targetCount, fight.fightLength),
            threads,
          })),
        },
    [connection.connected, account?.monthly_cap_usd, account?.simc?.state].join()
  );
  const modal = estimate?.modal;
  const offer = estimate?.offer;

  const processorSettings: SimTargetSetting[] =
    maxThreads > 0
      ? [
          {
            label: 'Processor use',
            value: processorUse,
            onChange: setProcessorUse,
            choices: [
              { value: DEFAULT, label: 'Your default' },
              ...SIMULATION_PERFORMANCE_PRESETS.map(({ label, pct }) => ({
                value: label,
                label: `${label}, ${getPresetThreads(maxThreads, pct)} threads`,
              })),
            ],
          },
        ]
      : [];
  const options: SimTargetOption[] = [
    {
      value: 'pc',
      label: 'This PC',
      ...(estimate && expected(estimate.pc)),
      cost: 'free',
      settings: processorSettings,
    },
  ];
  /** Standard is the cheaper speed, so without room for it there is none for the other. */
  const chosenSpeed = (forecasts: Record<ModalSpeed, ModalForecast>) =>
    forecasts[speed].fits ? speed : 'standard';
  const speedSetting = (
    label: string,
    forecasts: Record<ModalSpeed, ModalForecast>
  ): SimTargetSetting => ({
    label,
    value: chosenSpeed(forecasts),
    onChange: (value) => setSpeed(value as ModalSpeed),
    choices: [
      { value: 'standard', label: SPEED_LABEL.standard },
      ...(forecasts.fast.fits ? [{ value: 'fast', label: SPEED_LABEL.fast }] : []),
    ],
  });
  const noRoom =
    modal && modal.spent_usd >= modal.monthly_cap_usd ? 'Limit reached' : 'Not enough left';
  if (modal) {
    const alone = modal[chosenSpeed(modal)];
    const both = modal.both[chosenSpeed(modal.both)];
    const simcLabel = modal.simc.state === 'ready' ? undefined : SIMC_LABEL[modal.simc.state];
    options.push({
      value: 'modal',
      label: 'Modal',
      icon: <ModalIcon />,
      ...expected(alone),
      ...expectedCost(alone),
      unavailable: !alone.fits ? noRoom : modal.simc.usable ? undefined : simcLabel,
      settings: [speedSetting('Speed', modal)],
    });
    options.push({
      value: 'both',
      label: 'Both',
      ...expected(both),
      ...expectedCost(both),
      unavailable: both.fits ? simcLabel : noRoom,
      settings: [speedSetting('Modal speed', modal.both), ...processorSettings],
    });
  }
  const chosen = options.find((option) => option.value === target && !option.unavailable);

  const current = chosen ?? options[0];
  const noteFor = (leaveMenu: () => void): ReactNode => {
    const link = (text: string, opens: ModalView) => (
      <button
        type="button"
        onClick={() => {
          leaveMenu();
          setView(opens);
        }}
        className="text-gold underline"
      >
        {text}
      </button>
    );
    let note: ReactNode = null;
    if (modal) {
      const used = `$${modal.spent_usd.toFixed(2)} of $${modal.monthly_cap_usd.toFixed(2)} used`;
      note = !modal.standard.fits ? (
        <>
          {used}. The limit starts over on {limitResetDate()}. {link('Change limit', 'limit')}
        </>
      ) : (
        <>
          {props.quickTests && current.value === 'modal'
            ? `This PC tests the ${props.quickTests} trinkets first, which is free. `
            : null}
          {modal.simc.state === 'updating' &&
            'Modal is getting the SimC version of this PC, which can take a few minutes. '}
          {(modal.simc.state === 'failed' || modal.simc.state === 'limit') && (
            <>Modal does not have the SimC version of this PC. {link('See why', 'simc')}. </>
          )}
          {modal.standard.seconds > estimate.pc.seconds * 0.8 &&
            'Modal is hardly faster for a sim this small. '}
          {used} on Modal this month.
        </>
      );
    } else if (offer) {
      note = `Modal rents out fast computers. Its free plan includes $30 a month, and this sim would use about ${formatUsd(Math.max(0.01, offer.usd))}.`;
    }

    if (current.rough) {
      note = (
        <>
          <span className="block">
            This is a first guess, until a sim with this spec and fight style has finished on{' '}
            {current.value === 'pc' ? 'this PC' : 'Modal'}.
          </span>
          {note && <span className="mt-1.5 block">{note}</span>}
        </>
      );
    }
    return note;
  };

  const onModal = (mode: 'modal' | 'both', forecasts?: Record<ModalSpeed, ModalForecast>) => ({
    execution_mode: mode,
    modal_speed: forecasts ? chosenSpeed(forecasts) : 'standard',
  });
  const choices: Record<SimTarget, SimSubmitOptions> = {
    pc: { threadsOverride },
    modal: { payload: onModal('modal', modal ?? undefined) },
    both: { threadsOverride, payload: onModal('both', modal?.both) },
  };

  return (
    <>
      <SimRunButton
        onSubmit={() => props.onSubmit(choices[chosen?.value ?? 'pc'])}
        disabled={props.disabled}
        submitting={props.submitting}
        dataTour={props.dataTour}
        target={chosen?.value ?? 'pc'}
        options={options}
        onTargetChange={setTarget}
        offer={
          offer
            ? {
                label: 'Modal',
                icon: <ModalIcon />,
                time: formatTimeRange(offer.seconds_range),
                button: connection.settingUp ? 'Connecting…' : 'Connect',
                onConnect: () => setView('connect'),
              }
            : undefined
        }
        note={noteFor}
      >
        {props.children}
      </SimRunButton>
      {view && view !== 'closed' && (
        <ModalWindow view={view} connection={connection} onClose={() => setView('closed')} />
      )}
    </>
  );
}
