import { createFeedbackHandler } from '../../server/feedback.js'
import { netlifyHandler } from '../../server/netlify.js'

export const config = { path: '/api/feedback' }
export default netlifyHandler(createFeedbackHandler())
