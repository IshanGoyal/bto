import fs from 'node:fs'
fs.mkdirSync('data',{recursive:true})
const write=(path,content)=>{if(!fs.existsSync(path))fs.writeFileSync(path,content,{flag:'wx'})}
const sample = ['Cedar', 'Reed', 'Willow', 'Bay', 'Iris', 'Rye', 'Juniper', 'Fern']
const companies = ['Tidepool Demo', 'Beacon Demo'].map((name) => ({
  name,
  sector: 'ai',
  aliases: [],
  focus: 'Synthetic sample',
}))
const people = sample.map((n, i) => {
  const org = companies[i % 2].name
  const project = ['Example language tools', 'Example developer tools'][i % 2]
  const url = 'https://example.invalid/work/' + (i % 2)
  const role = i < 2 ? 'Co-creator' : 'Contributor'
  const work = {
    kind: 'Project',
    title: project,
    role,
    source: 'Example',
    ...(i < 6 && { evidence: 'Reviewed', date: '2025-12-10' }),
    detail: 'Synthetic profile for testing project search and navigation.',
    skills: ['TypeScript'],
    url,
    captured: '2026-01-01',
  }
  return {
    id: 'demo-' + i,
    name: n + ' Example',
    aliases: [],
    org,
    role,
    sectors: ['ai'],
    kind: 'Contributor',
    shaper: [],
    claims: [
      work,
      {
        ...work,
        kind: 'Organization',
        title: org,
        role: i === 0 ? 'Co-founder' : role,
        url: 'https://example.invalid/team/' + (i % 2),
      },
    ],
    meetings: {
      [org]: {
        status: 'Company',
        proof: 'https://example.invalid/team/' + (i % 2),
        role,
        built: work.detail,
        why: 'Use this example to test evidence review and note-taking.',
        workUrl: url,
        rank: 1 + Math.floor(i / 2),
      },
    },
  }
})
const catalog = {
  people,
  sectors: [
    {
      id: 'ai',
      name: 'Artificial intelligence',
      topic: 'artificial intelligence',
      labels: ['Software'],
    },
  ],
  updated: '2026-01-01',
  sources: [],
}
const builders = people.map((p) => ({
  id: p.id,
  name: p.name,
  sectors: p.sectors,
  links: [
    {
      key: 'shared',
      work: p.claims[0].title,
      role: p.role,
      detail: p.claims[0].detail,
      url: p.claims[0].url,
    },
  ],
}))
for (const [k, v] of Object.entries({
  showcase: companies.map(({ name: team, focus }, i) => ({
    team, focus, field: 'ai', kind: 'Project',
    title: people[i].claims[0].title, url: people[i].claims[0].url,
    members: people.filter(p => p.org === team).map(({ id, name, role }) => ({ id, name, role })),
  })),
  catalog,
  companies: { companies, people: [], captured: catalog.updated },
  builders,
  credits: {},
  pubmed: {},
  arfurgrok: { posts: [], checked: catalog.updated },
  discovery: { fresh: [], cursors: {} },
}))
  write('data/' + k + '.json', JSON.stringify(v, null, 2) + '\n')
