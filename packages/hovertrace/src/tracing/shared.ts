const registry = globalThis as typeof globalThis & { __hovertrace?: Map<string, unknown> }

/** Next.js bundles this package once per layer (pages, API routes, client rendering), so module state must live on globalThis. */
export function shared<T>(name: string, create: () => T): T {
  const values = (registry.__hovertrace ??= new Map())
  if (!values.has(name)) values.set(name, create())
  return values.get(name) as T
}
