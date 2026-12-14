import './wave-mark.css'

// Each repeat is 40 units wide. The extra periods cover the disc while both
// transforms run, so hovering never restarts the underlying swell.
const line = 'M-100 0 q10 -4.2 20 0' + ' t20 0'.repeat(7)

export function WaveMark() {
  return (
    <svg className="wave-mark" aria-hidden="true" viewBox="1 1 38 38">
      <g className="swell" fill="none" stroke="white" strokeWidth="1.28">
        {[12, 16, 20, 24, 28, 32].map((y, i) => (
          <g key={y} transform={`translate(${i * 0.48} ${y})`}>
            <g className="surf" style={{ animationDelay: `${i * 55}ms` }}>
              <path d={line} vectorEffect="non-scaling-stroke" />
            </g>
          </g>
        ))}
      </g>
      <g fill="white" className="spray">
        <circle cx="15" cy="12" r="1.25" />
        <circle cx="21" cy="12" r="1.6" />
        <circle cx="26" cy="12" r="1" />
      </g>
    </svg>
  )
}
