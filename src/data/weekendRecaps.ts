import data from './weekendRecaps.json'

export interface RecapSlide { file: string; label: string }
export interface RecapGameLine { type: string; map: string; score: string; result: string; members: string[]; mvp: string }
export interface RecapDay { day: string; record: string; games: number; avg: number; lines: RecapGameLine[] }
export interface RecapAvg { name: string; score: number; record: string; games: number }
export interface WeekendRecapData {
  id: string
  label: string
  short: string
  record: string
  games: number
  squads: { type: string; record: string; games: number }[]
  days: RecapDay[]
  avg: RecapAvg[]
  inactive: string[]
  top: { name: string; score: number; agent: string; map: string; day: string }
  highlights: string[]
  slides?: RecapSlide[]
  caption?: string
}

export const WEEKEND_RECAPS = data as WeekendRecapData[]
