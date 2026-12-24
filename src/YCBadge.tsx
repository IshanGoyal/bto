import './yc-badge.css'

export function YCBadge({ batches = [] }: { batches?: string[] }) {
  const label = ['Y Combinator', ...batches].join(' · ')
  return <span className="yc-mark" aria-label={label} title={label}>YC</span>
}
