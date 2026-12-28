import CustomSelect from '../components/shared/CustomSelect';
import type { SourceSettings, useSourceDrops } from './useSourceDrops';

interface CraftedOptionsProps {
  crafted: ReturnType<typeof useSourceDrops>['crafted'];
  onChange: (patch: SourceSettings) => void;
}

/** One set of crafting choices, used for every crafted item. */
export default function CraftedOptions({ crafted, onChange }: CraftedOptionsProps) {
  return (
    <div data-tour="drop-finder-settings" className="card space-y-3 p-4 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {crafted.levels.length > 0 && (
          <div>
            <p className="label-text">Item level</p>
            <CustomSelect
              ariaLabel="Item level"
              value={String(crafted.level ?? '')}
              options={crafted.levels.map((level) => ({
                value: String(level),
                label: String(level),
              }))}
              onChange={(value) => onChange({ craftedLevel: Number(value) })}
            />
          </div>
        )}
        <div>
          <p className="label-text">Secondary stats</p>
          <CustomSelect
            ariaLabel="Secondary stats"
            value={crafted.pair?.token ?? ''}
            placeholder="Choose stats"
            options={crafted.pairOptions.map((option) => ({
              value: option.token,
              label: option.label,
              icon: option.icon,
            }))}
            onChange={(value) => onChange({ craftedStats: value })}
          />
        </div>
        {crafted.singleOptions.length > 0 && (
          <div>
            <p className="label-text">Items with one stat</p>
            <CustomSelect
              ariaLabel="Items with one stat"
              value={crafted.single?.token ?? ''}
              placeholder="Choose a stat"
              options={crafted.singleOptions.map((option) => ({
                value: option.token,
                label: option.label,
              }))}
              onChange={(value) => onChange({ craftedSingleStat: value })}
            />
          </div>
        )}
        {crafted.embellishments.length > 0 && (
          <div>
            <p className="label-text">Embellishment</p>
            <CustomSelect
              ariaLabel="Embellishment"
              value={String(crafted.embellishmentId ?? '')}
              options={[
                { value: '', label: 'None' },
                ...crafted.embellishments.map((option) => ({
                  value: String(option.item_id),
                  label: option.name,
                  icon: option.icon,
                })),
              ]}
              onChange={(value) => onChange({ craftedEmbellishment: Number(value) || undefined })}
            />
          </div>
        )}
      </div>
      <p className="text-xs text-zinc-300">
        Used for all crafted items. Items that cannot reach this item level use their highest one.
        Embellished items that would go over the game&apos;s equip limit are skipped.
      </p>
    </div>
  );
}
