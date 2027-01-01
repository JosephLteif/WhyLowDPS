'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import ModalIcon from './shared/ModalIcon';
import { useSimContext } from './SimContext';
import SimRunButton, { type SimTarget, type SimTargetOption } from './SimRunButton';
import { API_URL, fetchJson } from '../lib/api';
import { buildFightStylePayload } from '../lib/fight-style';
import {
  formatSimTime,
  formatUsd,
  limitResetDate,
  useSimEstimate,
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
          runs: fights.map((fight) => ({
            ...SIM_PRECISION,
            ...buildFightStylePayload(fight.fightStyle, fight.targetCount, fight.fightLength),
            threads,
          })),
        }
  );
  const modal = estimate?.modal;

  const processorSetting =
    maxThreads > 0
      ? {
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
        }
      : undefined;
  const options: SimTargetOption[] = [
    {
      value: 'pc',
      label: 'This PC',
      time: estimate ? formatSimTime(estimate.pc_seconds) : undefined,
      cost: 'free',
      setting: processorSetting,
    },
  ];
  // Standard is the cheaper one, so without room for it there is none for the other.
  const full = modal && !modal.standard.fits;
  const noRoom =
    modal && modal.spent_usd >= modal.monthly_cap_usd ? 'Limit reached' : 'Not enough left';
  const chosenSpeed = modal?.[speed].fits ? speed : 'standard';
  if (modal) {
    const simcLabel = modal.simc.state === 'ready' ? undefined : SIMC_LABEL[modal.simc.state];
    options.push({
      value: 'modal',
      label: 'Modal',
      icon: <ModalIcon />,
      time: formatSimTime(modal[chosenSpeed].seconds),
      cost: formatUsd(modal[chosenSpeed].usd),
      unavailable: full ? noRoom : modal.simc.usable ? undefined : simcLabel,
      setting: {
        label: 'Speed',
        value: chosenSpeed,
        onChange: (value) => setSpeed(value as ModalSpeed),
        choices: [
          { value: 'standard', label: SPEED_LABEL.standard },
          ...(modal.fast.fits ? [{ value: 'fast', label: SPEED_LABEL.fast }] : []),
        ],
      },
    });
    options.push({
      value: 'both',
      label: 'Both',
      time: formatSimTime(modal.both.seconds),
      cost: formatUsd(modal.both.usd),
      unavailable: modal.both.fits ? simcLabel : noRoom,
      setting: processorSetting,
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
    note = full ? (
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
        {modal.standard.seconds > estimate.pc_seconds * 0.8 &&
          'Modal is hardly faster for a sim this small. '}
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

  const choices: Record<SimTarget, SimSubmitOptions> = {
    pc: { threadsOverride },
    modal: { payload: { execution_mode: 'modal', modal_speed: chosenSpeed } },
    both: { threadsOverride, payload: { execution_mode: 'both', modal_speed: 'standard' } },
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
