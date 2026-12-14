import { memo } from 'react'
// Isolines from an analytic height field sampled along the continental shelf.
function shelf(index: number, reverse = false) {
  const line = []
  for (let n = -60; n <= 1260; n += 6) {
    const x = reverse ? 1200 - n : n,
      t = index / 53
    const curve =
      140 * Math.exp(-((n - 430 - t * 220) ** 2) / 40000) +
      62 * Math.exp(-((n - 1000) ** 2) / 16000)
    const y =
      15 +
      t * 365 +
      curve * (1 - t * 0.7) +
      28 * Math.sin(n * 0.006 + 1.3 * t) +
      19 * Math.cos(n * 0.011 - 1.6 * t) +
      7 * Math.sin(n * 0.023 + 5 * t) +
      3 * Math.cos(n * 0.036 + t * 9) -
      n * 0.33
    line.push((line.length ? 'L' : 'M') + x + ' ' + (reverse ? 740 - y : y).toFixed(1))
  }
  return line.join('')
}
export default memo(function Contours() {
  return (
    <div className="contours" aria-hidden="true">
      <svg viewBox="0 0 1200 740" preserveAspectRatio="none">
        {[true, false].map((reverse) => (
          <g key={String(reverse)}>
            {Array.from({ length: 50 }, (_, i) => (
              <path key={i} strokeWidth={i % 8 === 0 ? 1.15 : 0.78} d={shelf(i, reverse)} />
            ))}
          </g>
        ))}
      </svg>
    </div>
  )
})
