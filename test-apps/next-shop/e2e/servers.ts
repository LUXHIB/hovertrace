import { spawn, type ChildProcess } from 'node:child_process'
import { connect } from 'node:net'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')

function isOpen(port: number): Promise<boolean> {
  return new Promise((done) => {
    const socket = connect(port, '127.0.0.1')
    socket.once('connect', () => (socket.destroy(), done(true)))
    socket.once('error', () => done(false))
  })
}

async function start(port: number, command: string, args: string[]): Promise<ChildProcess | undefined> {
  if (await isOpen(port)) return undefined
  const server = spawn(resolve(root, 'node_modules/.bin', command), args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await isOpen(port)) return server
    if (server.exitCode !== null) break
    await new Promise((done) => setTimeout(done, 250))
  }
  server.kill()
  throw new Error(`${command} did not start on port ${port}`)
}

export async function startServers(): Promise<() => void> {
  if (!(await isOpen(54329))) throw new Error('The database is not running. Start it with `pnpm db`.')
  const live = await start(4480, 'tsx', ['live/server.ts'])
  const shop = await start(4478, 'next', ['dev', '--hostname', '127.0.0.1', '--port', '4478'])
  return () => {
    live?.kill()
    shop?.kill()
  }
}
