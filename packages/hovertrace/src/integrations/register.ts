if (process.env.NODE_ENV === 'production') {
  console.warn('Hovertrace is off because NODE_ENV is production. Remove --import hovertrace/register from production commands.')
} else {
  const { start } = await import('./node/start.ts')
  start(process.cwd())
}
