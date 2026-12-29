import { CLASS_COLORS } from './types';

const SPEC_ICONS: Record<string, Record<string, string>> = {
  deathknight: {
    blood: 'spell_deathknight_bloodpresence',
    frost: 'spell_deathknight_frostpresence',
    unholy: 'spell_deathknight_unholypresence',
  },
  demonhunter: {
    devourer: 'classicon_demonhunter_void',
    havoc: 'ability_demonhunter_specdps',
    vengeance: 'ability_demonhunter_spectank',
  },
  druid: {
    balance: 'spell_nature_starfall',
    feral: 'ability_druid_catform',
    guardian: 'ability_racial_bearform',
    restoration: 'spell_nature_healingtouch',
  },
  evoker: {
    augmentation: 'classicon_evoker_augmentation',
    devastation: 'classicon_evoker_devastation',
    preservation: 'classicon_evoker_preservation',
  },
  hunter: {
    beastmastery: 'ability_hunter_bestialdiscipline',
    marksmanship: 'ability_hunter_focusedaim',
    survival: 'ability_hunter_camouflage',
  },
  mage: {
    arcane: 'spell_holy_magicalsentry',
    fire: 'spell_fire_firebolt02',
    frost: 'spell_frost_frostbolt02',
  },
  monk: {
    brewmaster: 'spell_monk_brewmaster_spec',
    mistweaver: 'spell_monk_mistweaver_spec',
    windwalker: 'spell_monk_windwalker_spec',
  },
  paladin: {
    holy: 'spell_holy_holybolt',
    protection: 'ability_paladin_shieldofthetemplar',
    retribution: 'spell_holy_auraoflight',
  },
  priest: {
    discipline: 'spell_holy_powerwordshield',
    holy: 'spell_holy_guardianspirit',
    shadow: 'spell_shadow_shadowwordpain',
  },
  rogue: {
    assassination: 'ability_rogue_deadlybrew',
    outlaw: 'ability_rogue_waylay',
    subtlety: 'ability_stealth',
  },
  shaman: {
    elemental: 'spell_nature_lightning',
    enhancement: 'spell_shaman_improvedstormstrike',
    restoration: 'spell_nature_magicimmunity',
  },
  warlock: {
    affliction: 'spell_shadow_deathcoil',
    demonology: 'spell_shadow_metamorphosis',
    destruction: 'spell_shadow_rainoffire',
  },
  warrior: {
    arms: 'ability_warrior_savageblow',
    fury: 'ability_warrior_innerrage',
    protection: 'ability_warrior_defensivestance',
  },
};

// Longest name first, so "demon hunter" is not read as "hunter".
const CLASS_KEYS = Object.keys(SPEC_ICONS).sort((a, b) => b.length - a.length);

/** Icon and class colour for a label such as "Unholy Death Knight"; null for an unknown class. */
export function specLook(label?: string | null): { icon: string; color: string } | null {
  const key = (label ?? '').toLowerCase().replace(/[^a-z]/g, '');
  const classKey = CLASS_KEYS.find((candidate) => key.endsWith(candidate));
  if (!classKey) return null;
  const spec = key.slice(0, -classKey.length);
  return {
    icon: SPEC_ICONS[classKey][spec] ?? `classicon_${classKey}`,
    // Some class colours are too dark to read as text, so lighten all of them.
    color: `color-mix(in srgb, ${CLASS_COLORS[classKey]} 70%, white)`,
  };
}
