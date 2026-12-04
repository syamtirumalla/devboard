import * as Tooltip from '@radix-ui/react-tooltip'

import type { HeatmapDay } from '../types/api'

interface GridCell {
  date: string
  count: number
  future: boolean
}

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

function buildGrid(days: HeatmapDay[]): {
  weeks: GridCell[][]
  monthMarkers: Array<{ index: number; label: string }>
} {
  const countMap: Record<string, number> = {}
  days.forEach((d) => {
    countMap[d.date] = d.count
  })

  const today = new Date()
  const start = new Date(today)
  start.setDate(start.getDate() - 364)
  start.setDate(start.getDate() - start.getDay())

  const weeks: GridCell[][] = []
  const monthMarkers: Array<{ index: number; label: string }> = []
  let lastMonth = -1
  let lastLabelWeek = -4
  const cursor = new Date(start)

  while (cursor <= today) {
    const weekIndex = weeks.length
    const week: GridCell[] = []
    for (let i = 0; i < 7; i += 1) {
      const dateStr = cursor.toISOString().split('T')[0]
      if (i === 0 && cursor.getMonth() !== lastMonth && cursor <= today) {
        lastMonth = cursor.getMonth()
        if (weekIndex - lastLabelWeek >= 3) {
          monthMarkers.push({ index: weekIndex, label: MONTH_LABELS[lastMonth] })
          lastLabelWeek = weekIndex
        }
      }
      week.push({
        date: dateStr,
        count: countMap[dateStr] || 0,
        future: cursor > today,
      })
      cursor.setDate(cursor.getDate() + 1)
    }
    weeks.push(week)
  }
  return { weeks, monthMarkers }
}

function levelClass(count: number): string {
  if (count === 0) return 'bg-subtle'
  if (count === 1) return 'bg-indigo-200 dark:bg-indigo-950'
  if (count <= 3) return 'bg-indigo-400 dark:bg-indigo-700'
  if (count <= 6) return 'bg-indigo-500 dark:bg-indigo-500'
  return 'bg-indigo-700 dark:bg-indigo-400'
}

interface ActivityHeatmapProps {
  days: HeatmapDay[]
}

export default function ActivityHeatmap({ days }: ActivityHeatmapProps) {
  const { weeks, monthMarkers } = buildGrid(days)
  const markerMap = new Map(monthMarkers.map((m) => [m.index, m.label]))

  return (
    <Tooltip.Provider delayDuration={150}>
      <section className="overflow-x-auto rounded-card border border-border bg-surface p-5 shadow-card">
        <div className="min-w-max">
          {/* Month labels */}
          <div className="mb-1.5 flex gap-[3px] pl-8 text-[11px] text-muted">
            {weeks.map((_, wi) => (
              <div key={wi} className="w-[11px] shrink-0">
                {markerMap.get(wi) ?? ''}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            {/* Weekday labels */}
            <div className="flex w-6 flex-col justify-between py-0.5 text-[10px] text-muted">
              <span></span>
              <span>Mon</span>
              <span></span>
              <span>Wed</span>
              <span></span>
              <span>Fri</span>
              <span></span>
            </div>

            {/* Grid */}
            <div className="flex gap-[3px]">
              {weeks.map((week, wi) => (
                <div key={wi} className="flex flex-col gap-[3px]">
                  {week.map((day, di) =>
                    day.future ? (
                      <div key={di} className="h-[11px] w-[11px]" />
                    ) : (
                      <Tooltip.Root key={di}>
                        <Tooltip.Trigger asChild>
                          <button
                            type="button"
                            aria-label={`${day.count} action${day.count !== 1 ? 's' : ''} on ${day.date}`}
                            className={`h-[11px] w-[11px] rounded-[2px] ${levelClass(day.count)}`}
                          />
                        </Tooltip.Trigger>
                        <Tooltip.Portal>
                          <Tooltip.Content
                            sideOffset={5}
                            className="z-50 rounded-control border border-border bg-elevated px-2.5 py-1 text-xs font-medium text-fg shadow-overlay"
                          >
                            {day.count} action{day.count !== 1 ? 's' : ''} on {day.date}
                            <Tooltip.Arrow className="fill-elevated" />
                          </Tooltip.Content>
                        </Tooltip.Portal>
                      </Tooltip.Root>
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Legend */}
          <div className="mt-4 flex items-center justify-end gap-1.5 text-xs text-muted">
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
      </section>
    </Tooltip.Provider>
  )
}
