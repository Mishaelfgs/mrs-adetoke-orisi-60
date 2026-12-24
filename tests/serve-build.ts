// Serves a production build plus /api, with the real headers from vercel.json.
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { registerHooks } from 'node:module'
import { extname, join } from 'node:path'
import { build } from 'vite'

// The API uses ".js" import paths, as Vercel needs. Point them at the ".ts" files here.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && specifier.endsWith('.js') && context.parentURL?.includes('/api/')) {
      const ts = specifier.replace(/\.js$/, '.ts')
      if (existsSync(new URL(ts, context.parentURL))) return next(ts, context)
    }
    return next(specifier, context)
  },
})

const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
}

export async function serveBuild(port: number, outDir: string, supabaseUrl: string) {
  await build({ logLevel: 'error', build: { outDir, emptyOutDir: true, reportCompressedSize: false } })
  const api: Record<string, Record<string, (r: Request) => Promise<Response>>> = {}
  for (const name of ['messages', 'media', 'ai']) api[name] = await import(new URL(`../api/${name}.ts`, import.meta.url).href)
  const headers = Object.fromEntries((JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers as { key: string; value: string }[])
    .map(({ key, value }) => [key, value.replaceAll('https://*.supabase.co', supabaseUrl)]))
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, `http://localhost:${port}`)
    const name = url.pathname.match(/^\/api\/([a-z]+)$/)?.[1]
    if (name) {
      const chunks: Buffer[] = []
      for await (const c of req) chunks.push(c as Buffer)
      const response = await api[name][req.method!](new Request(url, {
        method: req.method, headers: { 'content-type': req.headers['content-type'] ?? '' }, body: chunks.length ? Buffer.concat(chunks) : undefined,
      }))
      res.writeHead(response.status, { ...headers, ...Object.fromEntries(response.headers) })
      return res.end(Buffer.from(await response.arrayBuffer()))
    }
    let file = join(outDir, url.pathname)
    if (!extname(file) || !existsSync(file)) file = join(outDir, 'index.html')
    res.writeHead(200, { ...headers, 'Content-Type': types[extname(file)] ?? 'application/octet-stream' })
    res.end(readFileSync(file))
  })
  await new Promise<void>((resolve) => server.listen(port, resolve))
  return { close: () => { server.closeAllConnections(); server.close() } }
}
