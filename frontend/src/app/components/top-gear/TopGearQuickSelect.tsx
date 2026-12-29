interface TopGearQuickSelectProps {
  vaultCount: number;
  catalystCount: number;
  allCatalystSelected: boolean;
  onToggleVault: () => void;
  onToggleCatalyst: () => void;
  onSelectAll: () => void;
  onSelectAllEligible: () => void;
  onClear: () => void;
}

export default function TopGearQuickSelect({
  vaultCount,
  catalystCount,
  allCatalystSelected,
  onToggleVault,
  onToggleCatalyst,
  onSelectAll,
  onSelectAllEligible,
  onClear,
}: TopGearQuickSelectProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {vaultCount > 0 && (
        <button type="button" onClick={onToggleVault} className="btn-sm">
          Vault
        </button>
      )}
      {catalystCount > 0 && (
        <button
          type="button"
          onClick={onToggleCatalyst}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
            allCatalystSelected
              ? 'bg-purple-400/20 text-purple-300 ring-1 ring-purple-400/30'
              : 'text-purple-300 hover:bg-purple-400/10'
          }`}
        >
          Catalyst
        </button>
      )}
      <button type="button" onClick={onSelectAll} className="btn-sm">
        Select all
      </button>
      <button
        type="button"
        onClick={onSelectAllEligible}
        className="btn-sm"
        title="Skips items for other specs and items far below your gear"
      >
        Select suitable
      </button>
      <button
        type="button"
        onClick={onClear}
        className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/5 hover:text-white"
      >
        Clear
      </button>
    </div>
  );
}
