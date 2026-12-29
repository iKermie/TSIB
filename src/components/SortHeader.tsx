export function SortHeader({
  label,
  active,
  dir,
  numeric,
  onClick,
}: {
  label: string
  active: boolean
  dir: 'asc' | 'desc'
  numeric?: boolean
  onClick: () => void
}) {
  return (
    <th className={numeric ? 'num sortable' : 'sortable'} onClick={onClick} aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      {label}
      {active ? (dir === 'desc' ? ' ▼' : ' ▲') : ''}
    </th>
  )
}

export function nextSort<T extends string>(current: T, dir: 'asc' | 'desc', key: T): { key: T; dir: 'asc' | 'desc' } {
  if (current === key) return { key, dir: dir === 'desc' ? 'asc' : 'desc' }
  return { key, dir: 'desc' }
}

export function compareValues(a: string | number | null, b: string | number | null, dir: 'asc' | 'desc') {
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  const result = typeof a === 'string' || typeof b === 'string' ? String(a).localeCompare(String(b)) : a - b
  return dir === 'asc' ? result : -result
}
