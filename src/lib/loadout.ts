import catalog from '../data/casesCatalog.json'
import type { Skin } from './cases'

export type LoadoutSlotKey =
  | 'classic' | 'shorty' | 'frenzy' | 'ghost' | 'bandit' | 'sheriff'
  | 'stinger' | 'spectre' | 'bucky' | 'judge'
  | 'bulldog' | 'guardian' | 'warden' | 'phantom' | 'vandal' | 'melee'
  | 'marshal' | 'outlaw' | 'operator' | 'ares' | 'odin'

export interface LoadoutSlotDef {
  key: LoadoutSlotKey
  label: string
  weapon: string
}

export interface LoadoutCategoryDef {
  title: string
  slots: LoadoutSlotDef[]
}

export interface LoadoutColumnDef {
  id: string
  categories: LoadoutCategoryDef[]
}

export const LOADOUT_COLUMNS: LoadoutColumnDef[] = [
  {
    id: 'col-sidearms',
    categories: [
      {
        title: 'SIDEARMS',
        slots: [
          { key: 'classic', label: 'CLASSIC', weapon: 'Classic' },
          { key: 'shorty', label: 'SHORTY', weapon: 'Shorty' },
          { key: 'frenzy', label: 'FRENZY', weapon: 'Frenzy' },
          { key: 'ghost', label: 'GHOST', weapon: 'Ghost' },
          { key: 'bandit', label: 'BANDIT', weapon: 'Bandit' },
          { key: 'sheriff', label: 'SHERIFF', weapon: 'Sheriff' },
        ],
      },
    ],
  },
  {
    id: 'col-smgs-shotguns',
    categories: [
      {
        title: 'SMGS',
        slots: [
          { key: 'stinger', label: 'STINGER', weapon: 'Stinger' },
          { key: 'spectre', label: 'SPECTRE', weapon: 'Spectre' },
        ],
      },
      {
        title: 'SHOTGUNS',
        slots: [
          { key: 'bucky', label: 'BUCKY', weapon: 'Bucky' },
          { key: 'judge', label: 'JUDGE', weapon: 'Judge' },
        ],
      },
    ],
  },
  {
    id: 'col-rifles-melee',
    categories: [
      {
        title: 'RIFLES',
        slots: [
          { key: 'bulldog', label: 'BULLDOG', weapon: 'Bulldog' },
          { key: 'guardian', label: 'GUARDIAN', weapon: 'Guardian' },
          { key: 'warden', label: 'WARDEN', weapon: 'Warden' },
          { key: 'phantom', label: 'PHANTOM', weapon: 'Phantom' },
          { key: 'vandal', label: 'VANDAL', weapon: 'Vandal' },
        ],
      },
      {
        title: 'MELEE',
        slots: [
          { key: 'melee', label: 'MELEE', weapon: 'Melee' },
        ],
      },
    ],
  },
  {
    id: 'col-snipers-lmg',
    categories: [
      {
        title: 'SNIPER RIFLES',
        slots: [
          { key: 'marshal', label: 'MARSHAL', weapon: 'Marshal' },
          { key: 'outlaw', label: 'OUTLAW', weapon: 'Outlaw' },
          { key: 'operator', label: 'OPERATOR', weapon: 'Operator' },
        ],
      },
      {
        title: 'MACHINE GUNS',
        slots: [
          { key: 'ares', label: 'ARES', weapon: 'Ares' },
          { key: 'odin', label: 'ODIN', weapon: 'Odin' },
        ],
      },
    ],
  },
]

export const ALL_LOADOUT_SLOTS: LoadoutSlotDef[] = LOADOUT_COLUMNS.flatMap((col) =>
  col.categories.flatMap((cat) => cat.slots),
)

const SLOT_SET = new Set<string>(ALL_LOADOUT_SLOTS.map((s) => s.key))

export function loadoutSlotForSkin(skin: Skin | undefined): LoadoutSlotKey | null {
  if (!skin) return null
  if (skin.rarity === 'mythic') return 'melee'
  const key = String(skin.weapon || '').trim().toLowerCase()
  return SLOT_SET.has(key) ? (key as LoadoutSlotKey) : null
}

const STANDARD_SKIN_MAP = new Map<LoadoutSlotKey, Skin>()
for (const s of catalog.skins as Skin[]) {
  if (s.rarity !== 'standard') continue
  const slot = loadoutSlotForSkin(s)
  if (slot && !STANDARD_SKIN_MAP.has(slot)) {
    STANDARD_SKIN_MAP.set(slot, s)
  }
}

export function standardSkinForSlot(slot: LoadoutSlotKey): Skin | undefined {
  return STANDARD_SKIN_MAP.get(slot)
}

export function rarityPipCounts(skin: Skin | undefined): { filled: number; total: number } {
  if (!skin || skin.rarity === 'standard') return { filled: 1, total: 1 }
  const variantCount = Math.max(1, skin.variants.length)
  const tierBase: Record<string, number> = {
    select: 2,
    deluxe: 4,
    premium: 5,
    ultra: 6,
    exclusive: 6,
    mythic: 7,
  }
  const base = tierBase[skin.rarity] ?? 3
  const total = Math.min(7, Math.max(base, variantCount + 2))
  const filled = Math.min(total, base)
  return { filled, total }
}
