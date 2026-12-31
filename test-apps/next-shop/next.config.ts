import { resolve } from 'node:path'
import { withHovertrace } from 'hovertrace/next'

export default withHovertrace({ turbopack: { root: resolve(import.meta.dirname, '../..') } })
