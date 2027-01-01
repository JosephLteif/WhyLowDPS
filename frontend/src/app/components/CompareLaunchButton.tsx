'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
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
  formatTimeRange,
  formatUsdRange,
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
import type { SimSubmitOptions } from '../lib/useSimSubmit';

interface CompareLaunchButtonProps {
  children: ReactNode;
  onSubmit: (choice: SimSubmitOptions) => void;
  disabled: boolean;
  submitting: boolean;
  dataTour?: string;
  /** How many setups the sim compares with the equipped gear, for the estimate. */
  setups: number;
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
          character: classAndSpecLines(simcInput),
          runs: fights.map((fight) => ({
            ...SIM_PRECISION,
            fight_style: fight.fightStyle,
            ...buildFightStylePayload(fight.fightStyle, fight.targetCount, fight.fightLength),
            threads,
          })),
        }
  );
  const modal = estimate?.modal;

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
      time: estimate ? formatTimeRange(estimate.pc.seconds_range) : undefined,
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
      time: formatTimeRange(alone.seconds_range),
      cost: formatUsdRange(alone.usd_range),
      unavailable: !alone.fits ? noRoom : modal.simc.usable ? undefined : simcLabel,
      settings: [speedSetting('Speed', modal)],
    });
    options.push({
      value: 'both',
      label: 'Both',
      time: formatTimeRange(both.seconds_range),
      cost: formatUsdRange(both.usd_range),
      unavailable: both.fits ? simcLabel : noRoom,
      settings: [speedSetting('Modal speed', modal.both), ...processorSettings],
    });
  }
  const chosen = options.find((option) => option.value === target && !option.unavailable);

  const link = (text: string) => (
    <Link href="/settings?tab=modal" className="text-gold underline">
      {text}
    </Link>
  );
  let note: ReactNode = null;
  if (modal) {
    const used = `$${modal.spent_usd.toFixed(2)} of $${modal.monthly_cap_usd.toFixed(2)} used`;
    note = !modal.standard.fits ? (
      <>
        {used}. The limit starts over on {limitResetDate()}. {link('Change limit')}
      </>
    ) : (
      <>
        {modal.simc.state === 'updating' &&
          'Modal is getting the SimC version of this PC, which takes a few minutes. '}
        {(modal.simc.state === 'failed' || modal.simc.state === 'limit') && (
          <>Modal does not have the SimC version of this PC. {link('See why')}. </>
        )}
        {modal.standard.seconds > estimate.pc.seconds * 0.8 &&
          'Modal is hardly faster for a sim this small. '}
        {!modal.known &&
          'These estimates are rough until a sim with this spec and fight style has run on Modal. '}
        {used} on Modal this month.
      </>
    );
  } else if (estimate?.this_pc) {
    note = (
      <>
        <ModalIcon className="mr-1.5 inline h-4 w-4" />
        {link('Connect Modal')} to run big sims faster, on computers you rent there.
      </>
    );
  }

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
    <SimRunButton
      onSubmit={() => props.onSubmit(choices[chosen?.value ?? 'pc'])}
      disabled={props.disabled}
      submitting={props.submitting}
      dataTour={props.dataTour}
      target={chosen?.value ?? 'pc'}
      options={options}
      onTargetChange={setTarget}
      note={note}
    >
      {props.children}
    </SimRunButton>
  );
}
