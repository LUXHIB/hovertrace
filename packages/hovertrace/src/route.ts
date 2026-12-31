import { load } from './store.ts'

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV !== 'development') return new Response(null, { status: 404 })
  const { id } = await context.params
  const entry = load(id) ?? (id.startsWith('content-') ? [] : undefined)
  return new Response(JSON.stringify(entry ?? { error: 'Trace not found' }), {
    status: entry ? 200 : 404,
    headers: { 'content-type': 'application/json' },
  })
}
