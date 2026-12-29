import raw from './data/stack.json'
import type { StackBundle } from './types'

export const stack = raw as unknown as StackBundle

export const ROSTER_ORDER = [
  'Kermie',
  'Mattio',
  'Chin',
  'Coach Sully',
  'Ryan',
  'Norm',
  'Ian',
  'Kirsten',
] as const

export const ACTIVE_ROSTER = ROSTER_ORDER.filter((name) => name !== 'Kirsten')

export function rosterByName(name: string) {
  return stack.roster.find((member) => member.name === name)
}

export const MAIN_ROSTER_ORDER = [
  'Chin',
  'Coach Sully',
  'Ian',
  'Kermie',
  'Mattio',
  'Norm',
  'Ryan',
] as const
