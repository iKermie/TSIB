import { NIGHTLY_RECAPS, type NightlyRecap } from './nightlyRecaps'
import { WEEKEND_RECAPS, type WeekendRecapData } from './weekendRecaps'
import coverVariants from './recapCoverVariants.json'

export interface Announcement {
  id: string
  /** Small all-caps tag above the headline, e.g. 'BREAKING NEWS · DEC 21'. */
  badge: string
  headline: string
  quote?: { text: string; by: string }
  body?: string
  /** Graphic: thumb is shown in the panel, full opens in the lightbox. Both live in public/. */
  image?: { thumb: string; full: string; fallback?: string; alt: string; width: number; height: number }
  /** Button target: a tab id, 'market/flash-bets' to jump straight to Tonight's Flash Bets, or 'weekend-recaps/<id>' to open a recap. */
  cta?: { label: string; go: string }
  /** Optional ISO time after which the announcement hides itself. */
  expiresAt?: string
}

// Optional hand-written announcements (breaking news, etc.). Newest first.
// Anything listed here that hasn't expired shows ABOVE the automatic latest-recap card.
// Leave empty when there's nothing custom to announce.
export const CUSTOM_ANNOUNCEMENTS: Announcement[] = []

// ---------------------------------------------------------------------------
// Automatic latest-recap announcement.
// The recap card is built from the newest recap across nightly + weekend recaps,
// so adding a recap to nightlyRecaps.ts / weekendRecaps.json updates Home
// Announcements with no edits here.
// ---------------------------------------------------------------------------

interface DatedRecap {
  kind: 'nightly' | 'weekend'
  id: string
  label: string
  short: string
  record: string
  games: number
  highlights: string[]
  caption?: string
  cover?: string
  coverLabel?: string
  /** Sort key: YYYYMMDD of the last day the recap covers. */
  endKey: number
}

const VARIANTS = coverVariants as Record<string, { full: string; thumb: string }>

function yearOf(label: string) {
  const m = label.match(/\b(20\d{2})\b/)
  return m ? Number(m[1]) : 2026
}

function nightlyEndKey(r: NightlyRecap) {
  const m = r.id.match(/^nightly-(\d{2})(\d{2})$/)
  if (!m) return 0
  return yearOf(r.label) * 10000 + Number(m[1]) * 100 + Number(m[2])
}

function weekendEndKey(r: WeekendRecapData) {
  const m = r.id.match(/^(\d{2})(\d{2})-(\d{2})(\d{2})$/)
  if (!m) return 0
  const startMonth = Number(m[1])
  const endMonth = Number(m[3])
  // A weekend that crosses New Year's ends in the following year.
  const year = yearOf(r.label) + (endMonth < startMonth ? 1 : 0)
  return year * 10000 + endMonth * 100 + Number(m[4])
}

/** Every recap (nightly + weekend), newest first. Ties go to the nightly recap. */
export function allRecapsNewestFirst(): DatedRecap[] {
  const nightly: DatedRecap[] = NIGHTLY_RECAPS.map((r) => ({
    kind: 'nightly',
    id: r.id,
    label: r.label,
    short: r.short,
    record: r.record,
    games: r.games,
    highlights: r.highlights,
    caption: r.caption,
    cover: r.slides[0]?.file,
    coverLabel: r.slides[0]?.label,
    endKey: nightlyEndKey(r),
  }))
  const weekend: DatedRecap[] = WEEKEND_RECAPS.map((r) => ({
    kind: 'weekend',
    id: r.id,
    label: r.label,
    short: r.short,
    record: r.record,
    games: r.games,
    highlights: r.highlights,
    caption: r.caption,
    cover: r.slides?.[0]?.file,
    coverLabel: r.slides?.[0]?.label,
    endKey: weekendEndKey(r),
  }))
  return [...nightly, ...weekend].sort((a, b) => b.endKey - a.endKey || (a.kind === b.kind ? 0 : a.kind === 'nightly' ? -1 : 1))
}

export function newestRecap() {
  return allRecapsNewestFirst()[0] ?? null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** 'Christmas Eve Night · Dec 24, 2026' -> 'Dec 24'; 'Dec 18–20, 2026' -> 'Dec 18–20'. */
function dateText(r: DatedRecap) {
  const src = r.kind === 'nightly' ? r.label.split('·').pop() ?? r.label : r.label
  const m = src.match(/([A-Z][a-z]{2})\s+(\d{1,2}(?:\s*[–-]\s*(?:[A-Z][a-z]{2}\s+)?\d{1,2})?)/)
  if (m) return `${m[1]} ${m[2]}`
  const end = r.endKey % 10000
  return `${MONTHS[Math.floor(end / 100) - 1] ?? ''} ${end % 100}`.trim()
}

/** 'Christmas Eve Night · Dec 24, 2026' -> 'Christmas Eve Night'. */
function nightName(r: DatedRecap) {
  return (r.label.split('·')[0] ?? r.label).trim()
}

function summary(r: DatedRecap) {
  if (r.kind === 'nightly' && r.caption) {
    const first = r.caption.split('\n\n')[0].trim()
    if (first) return first
  }
  const lead = `Weekend recap: ${r.record} over ${r.games} group games.`
  const extra = r.highlights.slice(0, 2).join(' ')
  return extra ? `${lead} ${extra}` : lead
}

function coverImage(r: DatedRecap): Announcement['image'] {
  if (!r.cover) return undefined
  const variant = VARIANTS[r.cover]
  const alt = r.coverLabel ?? `${r.label} recap cover`
  return {
    thumb: variant?.thumb ?? r.cover,
    full: variant?.full ?? r.cover,
    fallback: r.cover,
    alt,
    width: 1080,
    height: 1350,
  }
}

/** Builds the Home Announcements card for the newest recap. */
export function latestRecapAnnouncement(): Announcement | null {
  const r = newestRecap()
  if (!r) return null
  const date = dateText(r)
  const nightly = r.kind === 'nightly'
  return {
    id: `${r.id}-recap`,
    badge: `${nightly ? 'SESSION WRAP' : 'WEEKEND WRAP'} · ${date.toUpperCase()}`,
    headline: `${(nightly ? nightName(r) : `${date} Weekend`).toUpperCase()} RECAP IS LIVE`,
    body: summary(r),
    image: coverImage(r),
    cta: { label: `See the ${date} ${nightly ? 'Nightly' : 'Weekend'} Recap →`, go: `weekend-recaps/${r.id}` },
  }
}

/** Custom (unexpired) announcements first, then the automatic latest-recap card. */
export function activeAnnouncements(now = Date.now()) {
  const custom = CUSTOM_ANNOUNCEMENTS.filter((row) => !row.expiresAt || now < new Date(row.expiresAt).getTime())
  const recap = latestRecapAnnouncement()
  return recap ? [...custom, recap] : custom
}
