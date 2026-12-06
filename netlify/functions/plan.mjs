import { createPlanHandler } from '../../server/feedback.js'
import { netlifyHandler } from '../../server/netlify.js'

export const config = { path: '/api/plan' }
export default netlifyHandler(createPlanHandler())
