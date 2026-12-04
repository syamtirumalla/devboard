import type { HeatmapDay } from '../types/api'

interface GridCell {
  date: string
  count: number
  future: boolean
}

function buildGrid(days: HeatmapDay[]): GridCell[][] {
  const countMap: Record<string, number> = {}
  days.forEach((d) => {
    countMap[d.date] = d.count
  })

  const today = new Date()
  const start = new Date(today)
  start.setDate(start.getDate() - 364)
  start.setDate(start.getDate() - start.getDay())

  const weeks: GridCell[][] = []
  const cursor = new Date(start)
  while (cursor <= today) {
    const week: GridCell[] = []
    for (let i = 0; i < 7; i += 1) {
      const dateStr = cursor.toISOString().split('T')[0]
      week.push({
        date: dateStr,
        count: countMap[dateStr] || 0,
        future: cursor > today,
      })
      cursor.setDate(cursor.getDate() + 1)
    }
    weeks.push(week)
  }
  return weeks
}

function levelClass(count: number): string {
  if (count === 0) return 'bg-white/[0.06]'
  if (count === 1) return 'bg-[#667eea]/35'
  if (count <= 3) return 'bg-[#667eea]/60'
  if (count <= 6) return 'bg-[#667eea]/85'
  return 'bg-[#667eea]'
}

interface ActivityHeatmapProps {
  days: HeatmapDay[]
}

export default function ActivityHeatmap({ days }: ActivityHeatmapProps) {
  const weeks = buildGrid(days)

  return (
    <div className="mb-8 overflow-x-auto rounded-[20px] border border-white/10 bg-white/5 p-7 backdrop-blur-xl">
      <div className="flex min-w-max gap-[3px]">
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-col gap-[3px]">
            {week.map((day, di) => (
              <div
                key={di}
                title={
                  day.future
                    ? ''
                    : `${day.count} action${day.count !== 1 ? 's' : ''} on ${day.date}`
                }
                className={`h-[11px] w-[11px] rounded-[2px] ${
                  day.future ? 'bg-transparent' : levelClass(day.count)
                }`}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-1.5 text-xs text-white/30">
        <span>Less</span>
        {[0, 1, 3, 6, 8].map((c) => (
          <div
            key={c}
            className={`h-[11px] w-[11px] rounded-[2px] ${levelClass(c)}`}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  )
}
