'use client';

import { createContext, useContext } from 'react';
import { OWN_DPS, type DpsMetric } from '../lib/dps-metric';

const DpsMetricContext = createContext<DpsMetric>(OWN_DPS);

/** Wrap a result in this, so every part of it names its numbers the same way. */
export const DpsMetricProvider = DpsMetricContext.Provider;

export function useDpsMetric(): DpsMetric {
  return useContext(DpsMetricContext);
}
