// Ordinary processes only see the bundled ledgers (empty examples in the
// public checkout). An isolated importer can supply authenticated data before
// the first Store import. Never resolve these through an environment path.
import roles from './roles.json'
import practitioners from './practitioners.json'
import alumni from './alumni.json'
import contributions from './contributions.json'
import formationReviews from './formation-reviews.json'
import formationSeed from './formation-seed.json'
import summaries from './project-summaries.json'
import verified from './verified-work.json'

export const ledgers = {
  roles,
  practitioners,
  alumni,
  contributions,
  formationReviews,
  formationSeed,
  summaries,
  verified,
}
