// Раздаёт папку проекта. Сборки и зависимостей нет.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('.', import.meta.url))
const PORT = Number(process.env.PORT ?? 4173)
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.sql': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
}

const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost')
    const file = join(ROOT, pathname === '/' ? 'index.html' : decodeURIComponent(pathname))
    const type = TYPES[extname(file)]
    const isHidden = relative(ROOT, file).split(/[\\/]/).some((part) => part.startsWith('.')) // .git и выход из папки
    if (!type || isHidden) throw new Error('Not found')
    const body = await readFile(file)
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }).end(body)
  } catch {
    response.writeHead(404).end('Not found')
  }
})

server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error
  console.error(`Порт ${PORT} занят. Запустите на другом: PORT=5000 npm start (в PowerShell: $env:PORT=5000; npm start)`)
  process.exit(1)
})
server.listen(PORT, '127.0.0.1', () => console.log(`Откройте http://localhost:${PORT}`))
