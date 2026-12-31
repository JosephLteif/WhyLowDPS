'use client';

import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';

interface SetupBarState {
  openTitle: string | null;
  toggle: (title: string) => void;
}

const SetupBarContext = createContext<SetupBarState | null>(null);

/** Null outside the bar, where a section draws its own card. */
export const useSetupBar = () => useContext(SetupBarContext);

/** Keeps the sim settings side by side, with the open one below them. */
export default function SetupBar({ header, children }: { header: ReactNode; children: ReactNode }) {
  const [openTitle, setOpenTitle] = useState<string | null>(null);
  const state = useMemo(
    () => ({
      openTitle,
      toggle: (title: string) => setOpenTitle((open) => (open === title ? null : title)),
    }),
    [openTitle]
  );
  return (
    <SetupBarContext.Provider value={state}>
      <div className="card">
        {header}
        {/* Clipped only while closed, so an open drop-down can reach past a short panel. */}
        <div className={`flex flex-wrap rounded-b-xl ${openTitle ? '' : 'overflow-hidden'}`}>
          {children}
        </div>
      </div>
    </SetupBarContext.Provider>
  );
}
