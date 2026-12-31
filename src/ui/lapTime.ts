/** m:ss.mmm, or a dash before there is anything to show. */
export const lapTime = (ms: number | null): string => {
  if (ms === null) return '—'
  const whole = Math.round(ms)
  const seconds = (whole % 60_000) / 1000
  return `${Math.floor(whole / 60_000)}:${seconds.toFixed(3).padStart(6, '0')}`
}
