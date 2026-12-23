import { Building2 } from 'lucide-react'

const images = import.meta.glob<string>('./art/companies/*.{png,jpg,svg}', {
  eager: true,
  query: '?no-inline',
  import: 'default',
})
const logos = new Map(
  Object.entries(images).map(([path, url]) => [
    path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.')),
    url,
  ])
)

export function CompanyLogo({ name, size = 36 }: { name: string; size?: number }) {
  const src = logos.get(name)
  return src ? (
    <img className="ex-company-logo" src={src} width={size} height={size} alt="" />
  ) : (
    <Building2 aria-hidden />
  )
}
