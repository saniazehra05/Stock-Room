import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'

const DATA_DIR = path.resolve(process.cwd(), '.pgdata')
const PORT = Number(process.env.PG_PORT || 5433)

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port })
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => {
      resolve(false)
    })
  })
}

async function main() {
  const [, , cmd, ...args] = process.argv
  if (!cmd) {
    console.error('Usage: node scripts/with-db.mjs <command> [args...]')
    process.exit(1)
  }

  let db = null
  let server = null
  const alreadyRunning = await isPortOpen(PORT)

  if (!alreadyRunning) {
    mkdirSync(DATA_DIR, { recursive: true })
    db = new PGlite(DATA_DIR)
    await db.waitReady
    server = new PGLiteSocketServer({
      db,
      host: '127.0.0.1',
      port: PORT,
    })
    await server.start()
    console.log(`[with-db] PGlite listening on 127.0.0.1:${PORT}`)
  }

  const child = spawn(cmd, args, {
    stdio: 'inherit',
    shell: true,
    env: process.env,
  })

  const cleanup = async () => {
    if (child.pid) {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'])
      } else {
        child.kill('SIGTERM')
      }
    }
    if (server) await server.stop().catch(() => {})
    if (db) await db.close().catch(() => {})
  }

  process.on('SIGINT', async () => {
    await cleanup()
    process.exit(0)
  })
  process.on('SIGTERM', async () => {
    await cleanup()
    process.exit(0)
  })

  child.on('exit', async (code) => {
    if (server) await server.stop().catch(() => {})
    if (db) await db.close().catch(() => {})
    process.exit(code ?? 1)
  })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
