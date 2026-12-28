import ComboSummary from '../ComboSummary';

interface TopGearQuickSelectProps {
  comboCount: number;
  maxCombinations: number;
  isComputing?: boolean;
  limitReached?: boolean;
  hasSelection: boolean;
  vaultCount: number;
  allVaultSelected: boolean;
  catalystCount: number;
  allCatalystSelected: boolean;
  onToggleVault: () => void;
  onToggleCatalyst: () => void;
  onSelectAll: () => void;
  onSelectAllEligible: () => void;
  onClear: () => void;
  comboBreakdown?: string | null;
}

export default function TopGearQuickSelect({
  comboCount,
  maxCombinations,
  isComputing = false,
  limitReached = false,
  vaultCount,
  catalystCount,
  allCatalystSelected,
  onToggleVault,
  onToggleCatalyst,
  onSelectAll,
  onSelectAllEligible,
  onClear,
  comboBreakdown = null,
}: TopGearQuickSelectProps) {
  const breakdownPlaceholder = '0 combinations and your equipped gear';

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex items-center gap-2">
        {vaultCount > 0 && (
          <button
            type="button"
            onClick={onToggleVault}
            className="btn-sm"
          >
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
        <button
          type="button"
          onClick={onSelectAll}
          className="btn-sm"
        >
          All
        </button>
        <button
          type="button"
          onClick={onSelectAllEligible}
          className="btn-sm"
          title="Select all eligible items"
        >
          Eligible
        </button>
        <button
          type="button"
          onClick={onClear}
          className="btn-sm"
        >
          Clear
        </button>
        <ComboSummary
          comboCount={comboCount}
          maxCombinations={maxCombinations}
          isComputing={isComputing}
          limitReached={limitReached}
        />
      </div>
      <p
        className={`min-h-[18px] text-right text-2xs font-medium ${
          comboBreakdown ? 'text-emerald-300/90' : 'invisible'
        }`}
      >
        {comboBreakdown || breakdownPlaceholder}
      </p>
    </div>
  );
}
