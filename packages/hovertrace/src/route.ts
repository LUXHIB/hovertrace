import { load } from './store.ts'

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV !== 'development') return new Response(null, { status: 404 })
  const entry = load((await context.params).id)
  return new Response(JSON.stringify(entry ?? { error: 'Trace not found' }), {
    status: entry ? 200 : 404,
    headers: { 'content-type': 'application/json' },
  })
}
