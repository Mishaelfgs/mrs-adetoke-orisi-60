import { existsSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** Runs the files in /api during `npm run dev`, the way Vercel does in production. */
function localApi(): Plugin {
  return {
    name: 'local-api',
    apply: 'serve',
    configureServer(server) {
      for (const [key, value] of Object.entries(loadEnv(server.config.mode, process.cwd(), ''))) {
        process.env[key] ??= value
      }
      server.middlewares.use(async (req, res, next) => {
        const name = req.url?.match(/^\/api\/([a-z-]+)(?:\?|$)/)?.[1]
        if (!name || !existsSync(`api/${name}.ts`)) return next()
        try {
          const module = await server.ssrLoadModule(`/api/${name}.ts`)
          const method = req.method ?? 'GET'
          if (!module[method]) {
            res.statusCode = 405
            return res.end()
          }
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          const response: Response = await module[method](new Request(`http://${req.headers.host}${req.url}`, {
            method,
            headers: { 'content-type': req.headers['content-type'] ?? '', 'x-real-ip': req.socket.remoteAddress ?? '' },
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          }))
          res.writeHead(response.status, Object.fromEntries(response.headers))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (error) {
          next(error)
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), tailwindcss(), localApi()],
})
