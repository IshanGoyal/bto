import type { Directory, PublicPerson, PublicCredit } from './directory'

export function fold(value: string) {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim()
}

// Related terms are evaluated on one cited work at a time. A sector can
// recall a company for a broad search but never supplies a specific skill.
type Topic = { words: RegExp; sectors: string[]; commercial: boolean }
const topics = new Map<string, Topic>()
function topic(names: string, phrases: string, sectors = '', commercial = false) {
  const words = new RegExp('(?:^| )(?:' + phrases + ')(?: |$)')
  for (const term of names.split('|'))
    topics.set(term, { words, sectors: sectors ? sectors.split(' ') : [], commercial })
}
function market(names: string, phrases: string, sectors = '') {
  topic(names, phrases, sectors, true)
}
market(
  'fintech|fin tech|financial technology|financial services',
  'fintech|financial technology|payments?|payouts?|card issuing|banking|stablecoins?|payment processing|merchant acquiring|merchant onboarding|chargebacks?|checkout|digital wallets?|cross border transfers?|underwriting|lending|bank transfers?|payroll|financial infrastructure|neobanks?|credit cards?|debit cards?|expense management',
  'finance fintech'
)
market(
  'payments|payment|payment processing|payment infrastructure|payments infrastructure|payment systems|payments platform|payment platform',
  'payments?|payouts?|merchant acquiring|payment processing|checkout|card transactions?|payment settlement|money movement|ach transfers?|money transfers?|card processing|payment cards?|card issuing|remittances?'
)
market('stablecoins|stablecoin|stablecoin payments', 'stablecoins?|usdc|usdt|digital dollar')
market('ach|ach payments|ach transfers', 'ach|automated clearing house')
market(
  'digital wallets|digital wallet|wallets|crypto wallets',
  '(?:digital |crypto |self custodial |mobile |stablecoin )?wallets?|apple pay|google pay'
)
market(
  'banking|digital banking|neobanks|neobank',
  'banking|bank accounts?|neobanks?|checking accounts?|core banking|bank transfers?'
)
market(
  'banking infrastructure|banking as a service|baas',
  'banking infrastructure|embedded banking|core banking|bank connectivity|bank integrations?|banking apis?|bank transfers?|bank account verification|bank linking|bank account linking|ach|banking as a service|open banking'
)
market('credit cards|credit card', 'credit cards?')
market('debit cards|debit card', 'debit cards?')
market(
  'cards|card payments',
  '(?:credit|debit|corporate|payment|virtual) cards?|card (?:payments?|transactions?|issuing|networks?|authorization|processing|readers?)'
)
market(
  'card issuing|issuing|card issuance',
  'card issuing|card issuance|issuing cards?|card creation|virtual cards?|issuing api|issuing platform'
)
market(
  'merchant acquiring|acquiring|payfac|payment facilitation',
  'merchant acquiring|acquirers?|acquiring banks?|acquiring platform|merchant onboarding|payfac|payment facilitation|submerchants?'
)
market(
  'open banking',
  'open banking|bank connectivity|bank account linking|bank linking|bank data access|bank data apis?|account linking|account aggregation'
)
market(
  'banking apis|banking api|bank api|bank apis',
  'banking apis?|bank apis?|bank integrations?|banking as a service|bank account apis?|open banking api|bank data apis?'
)
market(
  'cross border payments|international payments|money transfer|remittances',
  'cross border (?:money |bank )?(?:payments?|transfers?|transactions?)|international (?:money |bank )?(?:transfers?|payments?)|remittances?|foreign exchange|currency conversion'
)
market(
  'payment routing|payment orchestration',
  'payment routing|payment orchestration|transaction routing|routing payments|acquirer routing|routing card payments?|provider switching|retries across acquirers'
)
market(
  'fraud prevention|fraud|fraud detection|fraud risk',
  'fraud(?:ulent)?|fraud detection|anti fraud|chargeback prevention|fraud scoring'
)
market(
  'chargebacks|chargeback|payment disputes',
  'chargebacks?|payment disputes?|dispute management|dispute evidence|card disputes?'
)
market(
  'kyc|know your customer|identity verification',
  'kyc|know your customer|identity verification|customer verification|identity checks'
)
market(
  'anti money laundering|aml|transaction monitoring',
  'anti money laundering|aml|transaction monitoring|suspicious transactions?|financial crime'
)
market(
  'credit underwriting|credit risk|underwriting',
  'credit (?:risk|scoring|decisioning|underwriting|decisions?)|loan (?:decisions?|underwriting)|underwriting (?:models?|credit|loans?)|lending decisions?|underwriting'
)
market(
  'small business lending|smb lending|business lending',
  'small business (?:lending|loans?|financing|credit)|smb lending|merchant (?:lending|loans?|financing|cash advances?)|business loans?|business lending'
)
market(
  'lending|loans|consumer credit|bnpl|buy now pay later',
  'loans?|lending|borrowers?|bnpl|buy now pay later|installment payments?|consumer credit'
)
market(
  'corporate cards|spend management|expense management|expenses',
  'expense(?:s| reporting| policy| management| reports?)?|reimbursements?|corporate cards?|spend (?:management|controls?)|expense receipts?'
)
market('payroll|payroll software', 'payroll|paychecks?|direct deposits?|pay runs?')
market('billing', 'billing|invoicing|invoices?|bill pay')
market(
  'subscription billing|recurring payments|subscriptions',
  'subscriptions?|recurring (?:billing|payments?|charges?)|metered billing|usage based billing|billing cycles?'
)
market(
  'tax software|taxes|tax tech|tax automation',
  'tax (?:filing|forms?|calculations?|automation|preparation|returns?|software|engines?)|sales tax|income tax|taxes|vat|turbotax'
)
market(
  'insurance|insurtech|insurance technology',
  'insurance|insurtech|insurance technology|claims processing|insurance policies|insurance pricing'
)
market(
  'trading infrastructure|brokerage|trading|capital markets',
  'trading|brokerage|trade execution|order books?|stock trades?|market data|market making'
)
market('point of sale|pos', 'point of sale|pos systems?|card readers?|square register')
market(
  'ledger|ledgers|accounting|reconciliation',
  'ledgers?|double entry|accounting|reconciliation|reconciling'
)
market('checkout', 'checkout|payment buttons?')
market(
  'crypto|blockchain|web3',
  'crypto|blockchains?|ethereum|bitcoin|stablecoins?|web3|onchain|solana',
  'crypto'
)
topic(
  'artificial intelligence|ai|machine learning|ml',
  'machine learning|deep learning|neural networks?|artificial intelligence|ai models?|language models?',
  'ai'
)
// “ML engineers” needs evidence of ML on the engineering credit. The
// employer's industry alone is enough only for a broad topic search.
const mlSkill: Topic = {
  words:
    /\b(?:ml|mlops|machine learning|deep learning|neural networks?|language models?|llms?|reinforcement learning|model training|model inference)\b/,
  sectors: [],
  commercial: false,
}
const aiSkill: Topic = {
  ...mlSkill,
  words: new RegExp(mlSkill.words.source + '|\\b(?:ai|artificial intelligence)\\b'),
}
topic(
  'agents|ai agents|agentic ai|ai agent|agentic workflows',
  '(?:coding|software|autonomous|browser|computer use|language|web|llm|ai) agents?|agentic|agents? (?:for|framework|tools?|evaluation|platform|workflows?|orchestration)|computer use'
)
topic(
  'llm|llms|large language models|language models|foundation models',
  'llms?|language models?|foundation models?|gpt [0-9]+'
)
topic(
  'ml infrastructure|ai infrastructure|model infrastructure',
  '(?:ai|model|ml|inference|training|gpu|machine learning) infrastructure|model serving|inference platform|distributed training'
)
topic(
  'evals|llm evals|llm evaluation|model evaluation|ai evaluation',
  '(?:llm|model|ai|language model|agent|model behavior|language models) (?:evals?|evaluations?|benchmarks?)|(?:evaluating|benchmarking|evaluation of) (?:large )?(?:llms?|language models?|ai models?)|swe bench|model grading|gpt [0-9]+ evals?'
)
topic('reinforcement learning|rl|rlhf', 'reinforcement learning|rlhf|rlvr|rl training|deep rl')
topic(
  'speech recognition|speech to text|asr',
  'speech recognition|speech to text|asr|whisper|transcription'
)
topic(
  'text to speech|tts|voice synthesis|speech synthesis',
  'text to speech|tts|speech synthesis|voice synthesis|speech generation'
)
topic(
  'computer vision|vision ai',
  'computer vision|object detection|image segmentation|image recognition|image classification|visual perception|depth estimation|semantic segmentation|vision models?'
)
topic(
  '3d reconstruction|3d vision',
  '3d reconstruction|scene reconstruction|gaussian splatting|neural radiance fields?|reconstructing 3d|3d vision|photogrammetry'
)
topic(
  'recommendations|recommender systems|recommendation systems|personalization',
  'recommenders?|recommendation (?:models?|systems?|engines?|algorithms?|ranking)|personalized (?:ranking|recommendations?)|app recommendations?'
)
topic(
  'gpu kernels|gpu kernel',
  'gpu kernels?|cuda kernels?|kernel fusion|triton kernels?|kernel optimization|kernel generation'
)
topic('rust|rust programming', 'rust|rustc|rustlang')
topic('cuda|gpu programming', 'gpu kernels?|cuda|kernel fusion|triton kernels?|gpu programming')
topic(
  'chips|semiconductors|chip design',
  'semiconductors?|chip design|silicon design|asic|chiplets?|accelerator hardware|chip engineering|microprocessors?|silicon photonics|optical i o'
)
topic('gpus|gpu', 'gpus?|cuda|graphics processors?')
topic(
  'silicon photonics|optical computing',
  'silicon photonics?|optical interconnects?|photonic (?:integrated circuits?|chips?)|optical i o'
)
topic('quantum|quantum computing', 'quantum|qubits?|quantum computing', 'quantum')
topic(
  'quantum error correction|qec',
  'quantum error correction|quantum error correcting|logical qubits?|fault tolerant quantum|surface codes?|qec'
)
market(
  'devtools|developer tool|developer tools|developer tooling|developer experience',
  'developer tools?|code editors?|software development kits?|development environments?|developer experience|developer platform|developer infrastructure|ides?|sdks?|developer tooling',
  'dev'
)
topic(
  'database|databases|database systems|database infrastructure',
  'databases?|postgres(?:ql)?|sql|query optimiz(?:er|ation)|key value stores?|transaction processing|column stores?|data warehouses?|olap|mysql|distributed storage'
)
topic(
  'distributed systems|distributed computing',
  'distributed (?:systems?|databases?|computing|training|transactions?|storage|consensus)|consensus protocol|data replication|replica consistency|fault tolerant systems?|sharding'
)
market(
  'cloud infrastructure|cloud computing|cloud',
  'cloud infrastructure|cloud computing|serverless|cloud platform|cloud services?|edge infrastructure|container orchestration|kubernetes|cloud networking|cloud compute|edge computing'
)
market(
  'data observability|data quality',
  'data observability|data quality|data lineage|data freshness|pipeline monitoring|data reliability'
)
market('observability|monitoring', 'observability|tracing|monitoring|telemetry|profiling|metrics')
topic(
  'robotics|robots|robot',
  'robots?|robotics|robotic|humanoids?|locomotion|grippers?',
  'robotics'
)
market(
  'warehouse automation|warehouse robotics',
  'warehouse (?:robotics|robots?|automation|operations|management|sorting)|robotic picking|sortation|automated warehouses?'
)
market(
  'autonomous vehicles|self driving|autonomous driving|robotaxis',
  'autonomous (?:driving|vehicles?|trucks?|trucking)|self driving|robotaxis?|driverless|autonomous cars?'
)
market(
  'satellite imagery|earth observation|remote sensing',
  'satellite (?:imagery|images?|data|imaging)|earth observation|remote sensing|geospatial imagery'
)
market(
  'electric aircraft|evtol|electric aviation',
  'electric (?:aircraft|aviation|planes?|propulsion)|evtol|air taxis?'
)
topic(
  'batteries|energy storage|battery',
  'battery|batteries|energy storage|electrolytes?|lithium ion'
)
topic(
  'solid state batteries|solid state battery',
  'solid state batter(?:y|ies)|solid electrolytes?|solid state electrolytes?|all solid state'
)
market(
  'fusion energy|fusion|nuclear fusion',
  'fusion energy|fusion reactors?|fusion power|tokamaks?|fusion magnets?|high temperature superconducting magnets?|fusion plasma|nuclear fusion'
)
market(
  'grid storage|grid batteries|grid scale storage',
  'grid (?:scale )?(?:storage|energy storage|batteries|battery)|stationary storage|long duration (?:energy )?storage|utility scale (?:battery|storage)|battery storage'
)
market(
  'carbon removal|carbon capture|direct air capture',
  'carbon (?:dioxide )?(?:capture|removal|sequestration)|direct air capture|co2 capture|carbon mineralization'
)
market(
  'climate tech|climate|climatetech',
  'carbon accounting|carbon removal|emissions data|climate|decarbonization',
  'climate'
)
market('industrial design', 'industrial design|industrial designer|product design engineer')
market(
  'construction technology|construction tech|contech',
  'construction (?:management|technology|software|projects?|planning|data|platform|sites?|workflows?)|building information modeling|bim|construction tech'
)
market(
  'healthcare operations',
  'healthcare operations|medical billing|hospital operations|patient scheduling|medical claims|insurance claims|provider app|appointments?|clinic(?:al)? workflows?|care coordination|patient intake|revenue cycle|clinical scheduling|practice management'
)
market(
  'patient scheduling|appointment scheduling|medical scheduling|clinical scheduling',
  '(?:patient|appointment|medical|clinical) scheduling|scheduling (?:patient )?appointments?|appointment booking|booking appointments?'
)
market(
  'health tech|healthtech|healthcare',
  'healthcare operations|healthcare software|health care operations|healthcare data|revenue cycle|medical billing|hospital operations|patient scheduling|health systems?|medical claims',
  'health'
)
topic(
  'medical imaging|radiology',
  'medical imaging|radiology|medical images?|dicom|pacs|radiologists?|radiography'
)
market(
  'marketplaces|marketplace|online marketplaces',
  'marketplaces?|two sided markets?|seller platforms?'
)
market(
  'ecommerce|e commerce|online commerce',
  'e commerce|ecommerce|online shopping|online stores?|commerce platform|shopping cart',
  'commerce'
)
market(
  'edtech|education technology|education software',
  'edtech|education technology|language learning|online learning platform|learning app|learning management systems?|education platform|lesson personalization',
  'education'
)
topic(
  'video generation|generative video|text to video',
  'video generation|video generators?|video synthesis|generative video|video diffusion|text to video|sora 2|video models?'
)

const weakRole =
  /^(?:team member|member|listed affiliation|list only|profile|profile excerpt|directory|author record|publication affiliation|fixer|student|work history|investor|advisor|past affiliation)$/
const senior =
  /\b(?:founder|cofounder|ceo|cto|cso|coo|cfo|vp|president|chief|director|chairman|executive)\b/
const founder = /\b(?:founder|cofounder)\b/
// The query parser and spelling suggestions share one vocabulary. Longer
// phrases must be recognized before their constituent words (e.g. SWE).
const roles = new Map<string, string>()
function role(name: string, aliases: string) {
  for (const term of [name, ...aliases.split('|')]) roles.set(term, name)
}
role('engineer', 'engineers|engineering')
role('engineering manager', 'engineering managers|manager of engineering|managers of engineering')
role('engineering leadership', 'engineering leaders|engineering leader')
role(
  'engineering director',
  'engineering directors|director of engineering|directors of engineering'
)
role('head of engineering', 'heads of engineering')
role(
  'vp of engineering',
  'vps of engineering|vp engineering|engineering vp|engineering vps|vice president of engineering|vice presidents of engineering|vice president engineering'
)
role(
  'developer',
  'developers|software engineer|software engineers|software engineering|software developer|software developers|software development engineer|software development engineers|swe|swes'
)
role('research engineer', 'research engineers|research engineering')
role('research scientist', 'research scientists')
role('data scientist', 'data scientists')
role('product manager', 'product managers')
role('staff', 'staff members|staff member')
role(
  'technical staff',
  'member of technical staff|members of technical staff|member of the technical staff|members of the technical staff|mts'
)
role('project contributor', 'project contributors')
role('founder', 'founders')
role('cofounder', 'cofounders|co founder|co founders')
role('maintainer', 'maintainers')
role('operator', 'operators')
role('practitioner', 'practitioners')
role('builder', 'builders')
role('designer', 'designers')
role('researcher', 'researchers')

export function topicTerms(): string[] {
  return [...topics.keys()]
}
export function roleTerms(): string[] {
  return [...roles.keys()]
}

const position = new RegExp(
  '\\b(?:' +
    roleTerms()
      .filter((term) => term !== 'staff')
      .sort((a, b) => b.length - a.length)
      .join('|') +
    ')\\b'
)
// Mask only the ambiguous words, keeping positions intact. This preserves
// “developer tools” as a topic and “engineering manager” as a single role.
const embedded =
  /\b(?:developer(?= (?:tools?|tooling|experience|platform|infrastructure|productivity|relations|advocacy|librar(?:y|ies))\b)|swe(?= (?:bench\b|\d))|(?:software|research)(?= engineering (?:managers?|directors?|leaders?|leadership)\b))/g
const stop =
  /\b(?:show|find|me|people|who|is|are|has|have|had|works?|working|worked|built|builds?|building|in|on|at|from|of|with|for|the|and|a|an|by|team|employees?|company)\b/g
// Preserve the entire phrase, including "work" in "work visa". Dropping it
// as filler would turn an immigration question into a company roster.
const literalPhrase =
  /\b(?:(?:work|student|travel|employment|business|immigrant) visas?|visa (?:sponsorship|requirements?|applications?|status|processing)|check (?:deposits?|payments?|processing|cashing|fraud|clearing)|linear (?:algebra|regression|programming|attention|models?|optimization)|root cause(?: analysis)?|swe \d+(?: \d+)*|requests library|library requests)\b/
const ambiguous = new Set([
  'check',
  'root',
  'linear',
  'circle',
  'scale',
  'fair',
  'figure',
  'wise',
  'square',
  'modal',
  'ramp',
  'tempo',
  'visa',
  'luma',
  'block',
  'cfs',
])
const lists = new WeakMap<Directory['companies'], { term: string; org: string }[]>()
function entities(companies: Directory['companies']) {
  let pairs = lists.get(companies)
  if (!pairs) {
    pairs = companies
      .flatMap((c) => [c.name, ...c.aliases].map((name) => ({ term: fold(name), org: c.name })))
      .sort((a, b) => b.term.length - a.term.length)
    lists.set(companies, pairs)
  }
  return pairs
}
export function investorIntent(q: string, companies: Directory['companies'], selectedTeam = '') {
  const raw = fold(q || selectedTeam)
  if (!raw) return
  const literal = literalPhrase.exec(raw)
  let rest = raw,
    org = ''
  if (!topics.has(raw))
    for (const pair of entities(companies)) {
      const at = (' ' + raw + ' ').indexOf(' ' + pair.term + ' ')
      if (at < 0) continue
      const before = raw.slice(0, at).trim()
      const followsRole = roles.has(before.replace(/ at$/, ''))
      if (
        (pair.term === 'scale' && /\bat scale$/.test(raw) && !followsRole) ||
        (literal && at >= literal.index && at < literal.index + literal[0].length)
      )
        continue
      if (
        ambiguous.has(pair.term) &&
        raw !== pair.term &&
        at > 0 &&
        !followsRole &&
        !/\b(?:from|at|for|with|in)$/.test(before)
      )
        continue
      org = pair.org
      const after = raw.slice(at + pair.term.length).replace(/^ s /, ' ')
      rest = (before + ' ' + after).replace(/ +/g, ' ').trim()
      break
    }
  // In “staff software engineer”, staff is a qualifier on the specific
  // profession. By itself it still requires a sourced staff title.
  const match =
    !topics.has(rest) &&
    (position.exec(rest.replace(embedded, (s) => ' '.repeat(s.length))) || /\bstaff\b/.exec(rest))
  const role = match ? roles.get(match[0]) : undefined
  if (match)
    rest = (rest.slice(0, match.index) + ' ' + rest.slice(match.index + match[0].length)).trim()
  if (!topics.has(rest)) {
    rest = rest
      .replace(stop, (word) => (literal && word === 'work' ? word : ' '))
      .replace(/ +/g, ' ')
      .trim()
  }
  // Recognize "engineers at Meta" without treating "meta analysis" as a firm.
  if (!org && role && rest === 'meta' && companies.some((c) => c.name === 'Meta AI')) {
    org = 'Meta AI'
    rest = ''
  }
  const key =
    role && /^(?:ml|machine learning)$/.test(rest)
      ? mlSkill
      : role && /^(?:ai|artificial intelligence)$/.test(rest)
        ? aiSkill
        : topics.get(rest)
  if (
    !key &&
    !org &&
    !role &&
    !literal &&
    !/^(?:gpu inference|open source|open source c\+\+|fusion magnets|robotics battery systems|starlink|payments platform)$/.test(
      rest
    )
  )
    return
  // Leave long natural language and relationship questions to contextual search.
  if (!key && rest.split(' ').length > 4) return
  const words = key ? [] : rest.split(' ').filter(Boolean)
  // A selected company must constrain the cited role/work as well as the
  // person. Someone may legitimately have different roles at two companies.
  const scope = fold(selectedTeam)
  const team = scope && entities(companies).find((p) => p.term === scope)?.org
  return { org: org || team || '', role, key, words, rest, raw, team, literal: literal?.[0] }
}

type Intent = NonNullable<ReturnType<typeof investorIntent>>
export function companyTopic(q: string, c: Directory['companies'][number]) {
  const key = topics.get(fold(q))
  if (!key) return undefined
  const text = fold(c.focus)
  return (
    key.sectors.includes(c.sector) ||
    key.words.test(text) ||
    (key.sectors.includes('finance') && financial.test(text))
  )
}
const financial =
  /\b(?:fintech|payments?|stablecoins?|digital wallets?|payroll|card issuing|card processing|card networks?|usdc|issuing cards|money transfers?)\b/
const token = (s: string, term: string) => (' ' + s + ' ').includes(' ' + term + ' ')
function present(text: string, word: string) {
  if (token(text, word)) return true
  if (word.length <= 3) return false
  if (word.endsWith('s')) return token(text, word.slice(0, -1))
  return token(text, word + 's')
}
const cleanOrg = (s: string) => fold(s.replace(/ \((United States|United Kingdom)\)$/, ''))
const host = (c: PublicCredit) => (c.kind === 'Organization' ? c.title : c.org)
type Fact = {
  work: PublicCredit
  text: string
  role: string
  job: string
  company?: string
  affiliation: string
  field?: string
  focus: string
  leader: boolean
  primary: boolean
}
export function evidence(
  p: PublicPerson,
  companies: Map<string, Directory['companies'][number]>,
  aliases: Map<string, string>
) {
  const works = p.credits.filter((c) => c.kind !== 'Achievement')
  // A reviewed work can sit outside the original credit list, e.g. on an
  // Olympiad profile. Its citation and author role still travel with the hit.
  if (p.basis)
    for (const s of p.basis.sources.slice(0, 2)) {
      if (
        works.some((c) => c.url === s.url) ||
        /^(?:additional source|profile source)/i.test(s.text)
      )
        continue
      if (!s.url || !s.text) continue
      works.push({
        kind: p.basis.execution === 'research' ? 'Paper' : 'Project',
        title: s.text,
        role:
          p.basis.execution === 'research'
            ? 'Research credit'
            : p.basis.execution === 'writing'
              ? 'Technical writing'
              : 'Project credit',
        url: s.url,
        year: s.published?.slice(0, 4),
      })
    }
  const leader = !!p.leadership || senior.test(fold(p.role || '')) || p.basis?.role === 'Founder'
  return works.map((work): Fact => {
    const affiliation = host(work) || ''
    const company = aliases.get(cleanOrg(affiliation))
    const team = company && companies.get(company)
    // Only this credit's explicit role can qualify it. In particular, do
    // not project a person's current title onto work from another company.
    const proof = work.roleProof
    const job =
      proof &&
      affiliation &&
      /^https:\/\//.test(proof.url) &&
      URL.canParse(proof.url) &&
      proof.url.replace(/\/$/, '') === work.url.replace(/\/$/, '')
        ? fold(proof.title)
        : ''
    // An updated title supersedes an older organization label. On a
    // project, retain the byline separately from the person's job.
    const role = (work.kind === 'Organization' && job) || fold(work.role)
    const primary = work.kind === 'Project' && !weakRole.test(role)
    // Retain same-source team qualifiers such as “Codex” even if the
    // reviewed job title is shorter. Only job/role qualify the position.
    const text = fold(
      [work.title, work.role, job, work.specialty, ...(work.topics || [])].join(' ')
    )
    return {
      work,
      text,
      role,
      job,
      affiliation,
      company,
      leader: leader || senior.test(role) || senior.test(job),
      primary,
      field: team ? team.sector : undefined,
      focus: team ? fold(team.focus) : '',
    }
  })
}

// Titles and credited roles are distinct from article titles and topics.
// "Engineering" can describe a verified specialty, not a precise job title.
const developer =
  /\b(?:swe|software (?:development )?engineer|software developer)\b(?! (?:advocate|relations|recruiter|bench))|\bdeveloper$/
const manager = /\b(?:engineering manager|manager (?:of )?engineering)\b/
const leadership =
  /\b(?:engineering (?:lead|leader|leadership|director)|(?:director|head|vp|svp|vice president) (?:of )?(?:\w+ ){0,3}engineering)\b/
const nonEngineer =
  /\b(?:recruit\w*|student|manager|director|vp|svp|president|head of|management|leadership)\b/
const technicalStaff =
  /\b(?:mts|member of (?:the )?technical staff)\b|^(?:senior )?technical staff\b/

function qualifiedRole(intent: Intent, f: Fact) {
  const title = (pattern: RegExp) => pattern.test(f.role) || pattern.test(f.job)
  // A generic project credit such as “Developer” isn't a job title.
  const job = (pattern: RegExp) =>
    pattern.test(f.job) || (f.work.kind === 'Organization' && pattern.test(f.role))
  switch (intent.role) {
    case 'project contributor':
      return f.primary
    case 'operator':
    case 'practitioner':
    case 'builder':
      return !f.leader && !weakRole.test(f.role) && f.work.kind !== 'Paper'
    case 'engineer':
      return (
        job(developer) ||
        [f.role, f.job, fold(f.work.specialty || '')].some(
          (value) =>
            /\bengineer\b/.test(value) ||
            (/\bengineering\b/.test(value) && !nonEngineer.test(value))
        )
      )
    case 'engineering manager':
      return job(manager)
    case 'engineering leadership':
      return job(leadership) || job(manager)
    case 'engineering director':
      return job(/\b(?:engineering director|director (?:of )?(?:\w+ ){0,3}engineering)\b/)
    case 'head of engineering':
      return job(/\bhead of (?:\w+ ){0,3}engineering\b/)
    case 'vp of engineering':
      return job(
        /\b(?:engineering (?:vp|vice president)|(?:[es]?vp|vice president) (?:of )?(?:\w+ ){0,3}engineering)\b/
      )
    case 'developer':
      return job(developer)
    case 'research engineer':
      return title(/\bresearch engineer\b/)
    case 'research scientist':
      return job(/\bresearch scientist\b/)
    case 'data scientist':
      return job(/\bdata scientist\b/)
    case 'product manager':
      return job(/\bproduct manager\b/)
    case 'staff':
      return job(/\b(?:staff|mts)\b/)
    case 'technical staff':
      return title(technicalStaff)
    case 'founder':
      return title(founder)
    case 'cofounder':
      return title(/\bco ?founder\b/)
    case 'researcher':
      return f.work.kind === 'Paper' || title(/\bresearch/)
    case 'maintainer':
      return title(/\bmaintainer\b/)
    case 'designer':
      return title(/\b(?:designer|product design|industrial design)\b/)
    default:
      return true
  }
}
function relevant(f: Fact, p: PublicPerson, query: Intent, roster: boolean) {
  const { key, words, org, rest } = query
  if ((org && f.company !== org) || (query.team && f.company !== query.team)) return
  if (query.literal && !token(f.text, query.literal)) return
  const paper = f.work.kind === 'Paper'
  const companyOnly = !!org && !rest && !query.role
  // A list alone is not practitioner evidence. Keep the complete roster
  // when visitors explicitly open a company or a network.
  if (
    companyOnly &&
    !roster &&
    weakRole.test(f.role) &&
    /^https:\/\/(?:www\.)?(?:x|twitter)\.com\//.test(f.work.url)
  )
    return
  if (!companyOnly) {
    if (!qualifiedRole(query, f)) return
    if (
      f.work.kind === 'Organization' &&
      (weakRole.test(f.role) || /^(?:directory|profile excerpt)/.test(f.role))
    )
      return
    if (paper && (key?.commercial || (!p.basis && !f.company))) return
  }
  // The word AI in a company name such as Meta AI is not a skill.
  const subject =
    (key === mlSkill || key === aiSkill) && f.work.kind === 'Organization'
      ? f.text.slice(fold(f.work.title).length)
      : f.text
  let hit = key?.words.test(subject)
  if (
    key &&
    ['chargeback', 'chargebacks'].includes(rest) &&
    /\b(?:stablecoins?|escrow|crypto)\b/.test(f.text) &&
    !/\bchargebacks?\b/.test(f.text)
  )
    return
  if (key && rest === 'distributed systems' && /\bphysical connections\b/.test(f.text)) return
  if (
    key &&
    ['llm evals', 'llm evaluation'].includes(rest) &&
    !/\b(?:llms?|language models?|gpt|agentic|swe bench)\b/.test(f.text)
  )
    return
  if (key && rest === 'cloud infrastructure' && /\b(?:pricing|price)\b/.test(f.text)) return
  if (
    key &&
    rest === 'insurance technology' &&
    !/\b(?:underwriting|claims?|policies|insurance products?|insurance pricing|insurance apps?|premiums?)\b/.test(
      f.text
    )
  )
    return
  if (key && rest === 'trading infrastructure' && /\b(?:report on|bibliography)\b/.test(f.text))
    return
  if (key && rest === 'banking apis' && /\bbank (?:transactions?|accounts?)\b/.test(f.text))
    hit = true
  if (
    key &&
    rest === 'autonomous driving' &&
    f.company === 'Waymo' &&
    /\b(?:motion|planning|perception|driving)\b/.test(f.text)
  )
    hit = true
  if (
    key &&
    ['fusion energy', 'fusion', 'nuclear fusion'].includes(rest) &&
    f.company === 'Commonwealth Fusion Systems' &&
    !paper
  )
    hit = true
  if (
    key &&
    ['warehouse automation', 'warehouse robotics'].includes(rest) &&
    f.company === 'Amazon Robotics' &&
    !paper
  )
    hit = true
  if (
    key &&
    ['subscription billing', 'subscriptions', 'recurring payments'].includes(rest) &&
    hit &&
    !/\b(?:bill(?:ing)?|charges?|payments?|invoices?|renewals?|pricing|revenue|usage based|meters?)\b/.test(
      f.text
    )
  )
    return
  if (
    key &&
    rest === 'stablecoin payments' &&
    hit &&
    !/\b(?:payments?|transfers?|sending|accepting|receiving|payouts?|withdrawals?|paying|settlement|deposits?|charges?|checkout|remittances?|settling|transactions?)\b/.test(
      f.text
    )
  )
    return
  if (
    key &&
    rest === 'credit underwriting' &&
    hit &&
    !/\b(?:credit|lending|loans?|borrowers?|financing)\b/.test(f.text)
  )
    return
  if (key && rest === 'silicon photonics' && hit && !/\bsilicon\b/.test(f.text)) return
  if (key && rest === 'banking apis' && hit && !/\bapis?\b/.test(f.text)) return
  if (
    key &&
    rest === 'data observability' &&
    hit &&
    !/\b(?:observability|lineage|freshness|pipeline|monitoring|reliability|checking|checks)\b/.test(
      f.text
    )
  )
    return
  let field = false
  if (key && !hit) {
    if (paper || !key.sectors.length) return
    field =
      key.sectors.includes(f.field || '') ||
      (!f.company &&
        f.affiliation === p.org &&
        p.fields.some((id) => key.sectors.includes(id)) &&
        founder.test(f.role)) ||
      (key.sectors.includes('finance') && financial.test(f.focus))
    if (!field) return
  }
  if (words.length) {
    // “Technical staff” on a superseded label or a project about senior
    // staff does not establish seniority in the credited position.
    if (query.role && words.includes('staff') && !/\bstaff\b/.test(f.job || f.role)) return
    const context = [f.text, fold(f.affiliation)].join(' ')
    if (
      !words.every(
        (w) =>
          present(context, w) ||
          (w === 'robotics' && f.field === 'robotics') ||
          (w === 'fusion' && f.company === 'Commonwealth Fusion Systems') ||
          (w === 'gpu' && present(context, 'gpus'))
      )
    )
      return
  }
  // Direct projects come first. A role, a company category and a byline
  // are different levels of evidence and cannot be summed into a score.
  const titleHit = key?.words.test(fold(f.work.title))
  const directRole = f.work.kind === 'Organization' && key?.words.test(f.role)
  const sectorOnly = key && field
  const specific = f.primary && titleHit && !sectorOnly
  // A cited product in the company's own payments business is a
  // stronger financial technology match than an incidental payment reference.
  const corePayments =
    specific &&
    key?.sectors.includes('finance') &&
    f.field === 'finance' &&
    /\b(?:payments?|checkout|card networks?)\b/.test(f.focus) &&
    /\b(?:payments?|payouts?|chargebacks?|checkout|stablecoins?)\b/.test(f.text)
  const tier = paper
    ? 'research'
    : weakRole.test(f.role)
      ? 'listing'
      : f.leader
        ? 'leadership'
        : corePayments
          ? 'financialProduct'
          : directRole && query.role
            ? 'specificRole'
            : specific
              ? 'project'
              : directRole
                ? 'directRole'
                : f.primary
                  ? field
                    ? 'companyProject'
                    : !key
                      ? 'project'
                      : 'credited'
                  : field
                    ? 'companyRole'
                    : 'role'
  return { tier, work: f.work, affiliation: f.company || f.affiliation, topic: !!hit }
}
const tiers = [
  'financialProduct',
  'specificRole',
  'project',
  'directRole',
  'credited',
  'role',
  'companyProject',
  'companyRole',
  'leadership',
  'research',
  'listing',
]
type Row = { p: PublicPerson; work: PublicCredit; facts: Fact[] }
export function investorRows<T extends Row>(rows: T[], intent: Intent, roster = false) {
  // A project's release date cannot date an otherwise undated job title.
  // For non-role queries retain the original publication ordering.
  const recent = (work: PublicCredit) =>
    intent.role && work.roleProof ? work.roleProof.year || '' : work.published || work.year || ''
  const compare = (
    a: { tier: string; work: PublicCredit },
    b: { tier: string; work: PublicCredit }
  ) => tiers.indexOf(a.tier) - tiers.indexOf(b.tier) || recent(b.work).localeCompare(recent(a.work))
  const hits = rows.flatMap((r) => {
    let best: ReturnType<typeof relevant>
    for (const f of r.facts) {
      const a = relevant(f, r.p, intent, roster)
      if (a && (!best || compare(a, best) < 0)) best = a
    }
    return best ? [{ r, ...best }] : []
  })
  hits.sort((a, b) => compare(a, b) || a.r.p.name.localeCompare(b.r.p.name))
  // Within a tier show different teams and independent works before repeating a paper.
  const teams = new Map<string, number>(),
    sources = new Map<string, number>()
  const ordered = hits
    .map((h) => {
      const k = h.tier + ' ' + (h.affiliation || h.work.url),
        url = h.work.url
      const round = teams.get(k) || 0,
        repeat = sources.get(url) || 0
      teams.set(k, round + 1)
      sources.set(url, repeat + 1)
      return { ...h, round, repeat }
    })
    .sort(
      (a, b) =>
        // A shared team page can document several recent roles. Diversify
        // tied credits without putting an undated source ahead of those roles.
        (intent.role && compare(a, b)) ||
        Number(a.repeat > 0) - Number(b.repeat > 0) ||
        tiers.indexOf(a.tier) - tiers.indexOf(b.tier) ||
        a.round - b.round ||
        a.repeat - b.repeat
    )
  return ordered.map(({ r, work }) => ({ ...r, work }))
}
