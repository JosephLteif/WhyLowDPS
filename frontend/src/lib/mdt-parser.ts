import * as pako from 'pako';
import { PullInfo, SimcClipboardInfo } from './simc-parser';

/**
 * Dungeon names by MDT's own `dungeonIndex`, checked against the addon.
 * Unknown indexes get a neutral label, which is safer than a wrong name.
 */
const MDT_DUNGEON_MAP: Record<number, string> = {
  1: 'Black Rook Hold',
  2: 'Cathedral of Eternal Night',
  3: 'Court of Stars',
  4: 'Darkheart Thicket',
  5: 'Eye of Azshara',
  6: 'Halls of Valor',
  7: 'Maw of Souls',
  8: "Neltharion's Lair",
  9: 'Return to Karazhan: Lower',
  10: 'Return to Karazhan: Upper',
  11: 'Seat of the Triumvirate',
  12: 'The Arcway',
  13: 'Vault of the Wardens',
  15: "Atal'Dazar",
  16: 'Freehold',
  17: "Kings' Rest",
  18: 'Shrine of the Storm',
  19: 'Siege of Boralus',
  20: 'Temple of Sethraliss',
  21: 'The MOTHERLODE!!',
  22: 'The Underrot',
  23: 'Tol Dagor',
  24: 'Waycrest Manor',
  25: 'Operation: Mechagon - Junkyard',
  26: 'Operation: Mechagon - Workshop',
  29: 'De Other Side',
  30: 'Halls of Atonement',
  31: 'Mists of Tirna Scithe',
  32: 'Plaguefall',
  33: 'Sanguine Depths',
  34: 'Spires of Ascension',
  35: 'The Necrotic Wake',
  36: 'Theater of Pain',
  37: 'Tazavesh: Streets of Wonder',
  38: "Tazavesh: So'leah's Gambit",
  40: 'Grimrail Depot',
  41: 'Iron Docks',
  42: 'Ruby Life Pools',
  43: 'The Nokhud Offensive',
  44: 'The Azure Vault',
  45: "Algeth'ar Academy",
  46: 'Shadowmoon Burial Grounds',
  47: 'Temple of the Jade Serpent',
  48: 'Brackenhide Hollow',
  49: 'Halls of Infusion',
  50: 'Neltharus',
  51: 'Uldaman: Legacy of Tyr',
  77: 'The Vortex Pinnacle',
  100: "Dawn of the Infinite: Galakrond's Fall",
  101: "Dawn of the Infinite: Murozond's Rise",
  102: 'Waycrest Manor',
  103: 'Black Rook Hold',
  104: 'The Everbloom',
  105: 'Throne of the Tides',
  110: 'The Stonevault',
  111: 'The Dawnbreaker',
  112: 'Grim Batol',
  113: 'Ara-Kara, City of Echoes',
  114: 'City of Threads',
  115: 'Priory of the Sacred Flame',
  116: 'Cinderbrew Meadery',
  117: 'Darkflame Cleft',
  118: 'The Rookery',
  119: 'Operation: Floodgate',
  120: 'The MOTHERLODE!!',
  121: 'Theater of Pain',
  122: 'Operation: Mechagon - Workshop',
  123: "Eco-Dome Al'dani",
  130: 'Gate of the Setting Sun',
  131: "Mogu'shan Palace",
  132: 'Scarlet Halls',
  133: 'Scarlet Monastery',
  134: 'Scholomance',
  135: 'Shado-Pan Monastery',
  136: 'Siege of Niuzao Temple',
  137: 'Stormstout Brewery',
  138: 'Temple of the Jade Serpent',
  150: 'Pit of Saron',
  151: 'Skyreach',
  152: 'Windrunner Spire',
  153: "Magisters' Terrace",
  154: 'Maisara Caverns',
  155: 'Nexus-Point Xenas',
  160: 'Murder Row',
  161: 'Den of Nalorakk',
  162: 'The Blinding Vale',
  163: 'Voidscar Arena',
  164: 'Altar of Fangs',
};

const MDT_V2_PREFIX = '!~MDT2~';

const MDT_CHARSET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789()';

function decodeMdtBase64(input: string): Uint8Array {
  const output: number[] = [];
  let bitfield = 0;
  let bitfieldLen = 0;

  for (let i = 0; i < input.length; i++) {
    const index = MDT_CHARSET.indexOf(input[i]);
    if (index === -1) continue;

    bitfield |= index << bitfieldLen;
    bitfieldLen += 6;

    while (bitfieldLen >= 8) {
      output.push(bitfield & 0xff);
      bitfield >>>= 8;
      bitfieldLen -= 8;
    }
  }
  return new Uint8Array(output);
}

class AceSerializer {
  private tokens: string[];
  private tokenIdx: number = 0;
  private static readonly END_TABLE = Symbol('END_TABLE');
  private static readonly UNKNOWN = Symbol('UNKNOWN');

  constructor(data: string) {
    this.tokens = data.split('^');
    if (this.tokens[0] === '') this.tokenIdx = 1;
  }

  public deserialize(): any {
    if (this.tokenIdx >= this.tokens.length) return null;

    let token = this.tokens[this.tokenIdx++];
    if (token === 't') return AceSerializer.END_TABLE;
    if (token === '') return null;

    const type = token[0];
    let value = token.substring(1);

    // Skip version numbers
    if (this.tokenIdx <= 2 && !isNaN(parseInt(type, 10)) && value === '') {
      return this.deserialize();
    }

    switch (type) {
      case 'S':
        while (value.endsWith('~') && this.tokenIdx < this.tokens.length) {
          value += '^' + this.tokens[this.tokenIdx++];
        }
        return value.replace(/~./g, (m) => {
          if (m === '~~') return '~';
          if (m === '~^') return '^';
          return m;
        });
      case 'N':
        return parseFloat(value);
      case 'B':
      case 'b':
        return true;
      case 'F':
      case 'f':
        return false;
      case 'T':
        return this.readTable();
      case 'Z':
        return null;
      default:
        return AceSerializer.UNKNOWN;
    }
  }

  private readTable(): any {
    const table: any = {};

    while (true) {
      const key = this.deserialize();
      if (key === AceSerializer.END_TABLE || this.tokenIdx > this.tokens.length || key === null)
        break;
      if (key === AceSerializer.UNKNOWN) continue;

      const val = this.deserialize();
      if (val === AceSerializer.END_TABLE) break;

      if (val !== AceSerializer.UNKNOWN) {
        table[key] = val;
      }
    }

    return table;
  }
}

/**
 * Lua tables with keys 1..n are exported as arrays. Turn them back into
 * 1-based objects so both forms read the same.
 */
function luaTable(value: any): Record<string, any> {
  if (Array.isArray(value)) {
    return Object.fromEntries(value.map((entry, index) => [String(index + 1), entry]));
  }
  return value && typeof value === 'object' ? value : {};
}

/** CBOR stores a number in the shortest exact form, which can be 16 bits. */
function readFloat16(raw: number): number {
  const sign = raw & 0x8000 ? -1 : 1;
  const exponent = (raw >> 10) & 0x1f;
  const fraction = raw & 0x3ff;
  if (exponent === 0) return sign * fraction * 2 ** -24;
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}

/** Decoder for the CBOR subset that MDT v2 exports contain. */
function decodeCbor(bytes: Uint8Array): any {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = new TextDecoder();
  let pos = 0;

  const take = (length: number): number => {
    const start = pos;
    if (length > bytes.length - start) throw new Error('Truncated MDT data');
    pos += length;
    return start;
  };
  const readLength = (info: number): number => {
    if (info < 24) return info;
    if (info === 24) return view.getUint8(take(1));
    if (info === 25) return view.getUint16(take(2));
    if (info === 26) return view.getUint32(take(4));
    if (info === 27) return Number(view.getBigUint64(take(8)));
    throw new Error('Unsupported MDT data');
  };

  const read = (depth: number): any => {
    if (depth > 64) throw new Error('MDT data is nested too deeply');
    const head = view.getUint8(take(1));
    const major = head >> 5;
    const info = head & 31;
    if (major === 7) {
      if (info === 20) return false;
      if (info === 21) return true;
      if (info === 22 || info === 23) return null;
      if (info === 25) return readFloat16(view.getUint16(take(2)));
      if (info === 26) return view.getFloat32(take(4));
      if (info === 27) return view.getFloat64(take(8));
      throw new Error('Unsupported MDT data');
    }

    const length = readLength(info);
    if (major === 0) return length;
    if (major === 1) return -1 - length;
    if (major === 2 || major === 3) {
      const start = take(length);
      return text.decode(bytes.subarray(start, start + length));
    }
    if (major === 4) {
      const list: any[] = [];
      for (let i = 0; i < length; i++) list.push(read(depth + 1));
      return list;
    }
    if (major === 5) {
      const entries: [string, any][] = [];
      for (let i = 0; i < length; i++) {
        const key = String(read(depth + 1));
        entries.push([key, read(depth + 1)]);
      }
      return Object.fromEntries(entries);
    }
    return read(depth + 1); // tag: keep only the tagged value
  };

  return read(0);
}

function decodeMdtV2(input: string): any {
  const binary = atob(input.slice(MDT_V2_PREFIX.length).trim());
  const inflated = pako.inflateRaw(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  if (!inflated?.length) throw new Error('Empty MDT data');
  return decodeCbor(inflated);
}

function decodeMdtV1(input: string): any {
  let dataPart = input;
  if (dataPart.startsWith('!')) {
    const parts = dataPart.split('!');
    dataPart = parts.length >= 3 ? parts[2] : parts[1];
  }

  const decoded = decodeMdtBase64(dataPart);
  let decompressedBytes: Uint8Array;
  try {
    decompressedBytes = pako.inflate(decoded);
  } catch {
    decompressedBytes = pako.inflateRaw(decoded);
  }
  return new AceSerializer(new TextDecoder().decode(decompressedBytes)).deserialize();
}

export function isMdtString(input: string): boolean {
  const trimmed = input.trim();
  if (trimmed.startsWith(MDT_V2_PREFIX)) return true;
  return trimmed.startsWith('!') && (trimmed.includes('(', 5) || trimmed.includes(')', 5));
}

export function parseMdtString(input: string): SimcClipboardInfo | null {
  try {
    const trimmed = input.trim();
    let data = trimmed.startsWith(MDT_V2_PREFIX) ? decodeMdtV2(trimmed) : decodeMdtV1(trimmed);

    if (!data || typeof data !== 'object') return null;

    if (!data.pulls && !data.pulle && data.value && typeof data.value === 'object') {
      data = { ...data, ...data.value };
    }

    const dungeonIndex = Number(data.currentDungeonIdx || data.dungeonIndex || 0);
    const dungeonName = MDT_DUNGEON_MAP[dungeonIndex] || `MDT Dungeon ${dungeonIndex}`;
    const level = data.difficulty ? String(data.difficulty) : null;
    const pulls: PullInfo[] = [];

    const rawPulls = luaTable(data.pulls || data.pulle);

    // Sort keys to ensure pulls are in order
    const pullKeys = Object.keys(rawPulls).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));

    pullKeys.forEach((key) => {
      const pullData = luaTable(rawPulls[key]);

      const enemies: { name: string; count: number }[] = [];

      Object.entries(pullData).forEach(([eKey, val]) => {
        const enemyIdx = parseInt(eKey, 10);
        // MDT enemy keys are numeric. Values list the pulled clones of that enemy.
        const count = typeof val === 'number' ? val : Object.keys(luaTable(val)).length;
        if (!isNaN(enemyIdx) && count > 0) {
          enemies.push({ name: `MDT Enemy ${enemyIdx}`, count });
        }
      });

      if (enemies.length > 0) {
        pulls.push({
          pull: key.padStart(2, '0'),
          name: pullData.note || `Pull ${key}`,
          bloodlust: !!(pullData.bl || pullData.bloodlust),
          progress: null,
          delay: null,
          totalHealth: null,
          enemies,
        });
      }
    });

    return {
      kind: 'dungeon',
      title: `${dungeonName} (MDT Route)`,
      dungeon: dungeonName,
      level,
      maxTime: null,
      pullCount: pulls.length,
      pulls,
      extras: [
        'Imported from MDT String',
        data.week ? `MDT Week ${data.week}` : null,
        data.affix ? `Affix Set ${data.affix}` : null,
      ].filter((v): v is string => !!v),
    };
  } catch (err) {
    console.error('[MDT] Error during parsing:', err);
    return null;
  }
}

export function convertMdtToSimc(info: SimcClipboardInfo): string {
  if (info.kind !== 'dungeon') return '';
  let output = `fight_style=DungeonRoute\nenemy="${info.title}"\n`;
  if (info.dungeon) output += `dungeon="${info.dungeon}"\n`;
  if (info.level) output += `keystone_level=${info.level}\n`;

  info.pulls.forEach((pull, idx) => {
    const bl = pull.bloodlust ? '1' : '0';
    const enemies = pull.enemies.map((e) => `"${e.name}":${e.count}`).join('|');
    output += `raid_events+=/pull,pull=${pull.pull || String(idx + 1).padStart(2, '0')},bloodlust=${bl},enemies=${enemies}\n`;
  });
  return output;
}
