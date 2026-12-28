/**
 * The MCP server as people download it, made with every build of the app into its `mcp` folder:
 * - planbreeze.mcpb: the extension for Claude Desktop (a zip with a manifest: github.com/modelcontextprotocol/mcpb);
 * - planbreeze-mcp.tgz: an npm package, run from its address with npx;
 * - planbreeze-mcp.mjs: the server by itself, in one file.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { strToU8, zipSync } from 'fflate'
import { build } from 'vite'
import type { Plugin } from 'vite'
import { CONNECTOR, HOME } from '../src/agent/protocol.ts'
import { allTools } from './tools.ts'

const ROOT = fileURLToPath(new URL('.', import.meta.url)).replace(/[\\/]mcp[\\/]?$/, '')
const DESCRIPTION = 'Design floor plans and interiors in Planbreeze: rooms, furniture, finishes, lights and pictures in 3D.'
const REPO = 'https://github.com/ahmadwael28/planbreeze'

/** The server and all it uses, in one file. */
async function bundle() {
  const out = await build({
    configFile: false,
    root: ROOT,
    logLevel: 'warn',
    ssr: { noExternal: true },
    build: {
      ssr: join(ROOT, 'mcp/server.ts'),
      write: false,
      target: 'node20',
      minify: true,
      rolldownOptions: {
        // (ws speeds up with these where they're installed; it does without.)
        external: ['bufferutil', 'utf-8-validate'],
        output: { format: 'es', entryFileNames: 'server.mjs', codeSplitting: false },
      },
    },
  })
  const files = (Array.isArray(out) ? out : [out]).flatMap((o) => ('output' in o ? o.output : []))
  if (files.length !== 1 || files[0].type !== 'chunk') throw new Error(`The MCP server should be one file, not ${files.map((f) => f.fileName).join(', ')}`)
  const { code } = files[0]
  return code.startsWith('#!') ? code : `#!/usr/bin/env node\n${code}`
}

const manifest = () => ({
  manifest_version: '0.3',
  name: 'planbreeze',
  display_name: 'Planbreeze',
  version: CONNECTOR,
  description: DESCRIPTION,
  long_description:
    'Claude designs in the Planbreeze plan open in your browser, while you watch: it draws rooms with doors and windows, furnishes them, chooses floors, walls, ceilings and lights, checks for what doesn’t fit, and looks at the result in 3D.\n\nThe first time it’s needed, Planbreeze opens and asks what Claude may work on: the open plan, a copy of it, or all your plans. You can undo any change, and disconnect it whenever you like. It works on your computer alone; what Claude reads of your plan goes to Claude, like anything else in the conversation.',
  author: { name: 'Planbreeze', url: HOME },
  homepage: HOME,
  documentation: `${REPO}/blob/main/docs/mcp.md`,
  support: `${REPO}/issues`,
  privacy_policies: [`${HOME}privacy.html`],
  icon: 'icon.png',
  keywords: ['floor plan', 'interior design', 'architecture', '3D', 'home'],
  server: {
    type: 'node',
    entry_point: 'server/index.mjs',
    mcp_config: { command: 'node', args: ['${__dirname}/server/index.mjs'], env: { PLANBREEZE_URL: '${user_config.address}' } },
  },
  tools: allTools().map(({ name, description }) => ({ name, description })),
  compatibility: { platforms: ['darwin', 'win32', 'linux'], runtimes: { node: '>=20.0.0' } },
  user_config: {
    address: { type: 'string', title: 'Planbreeze’s address', description: 'Where Planbreeze is, if you use a copy of your own.', default: HOME, required: false },
  },
})

const README = `# Planbreeze MCP server

${DESCRIPTION}

It works in the plan open in your browser (${HOME}), once you allow it there. How to set it up: ${REPO}/blob/main/docs/mcp.md
`

const packageJson = () => ({
  name: 'planbreeze-mcp',
  version: CONNECTOR,
  description: DESCRIPTION,
  type: 'module',
  bin: { 'planbreeze-mcp': 'server.mjs' },
  engines: { node: '>=20' },
  homepage: HOME,
  repository: { type: 'git', url: `git+${REPO}.git` },
})

/** A tar file, as npm packs one: a header of 512 bytes for each file, and its bytes. */
function tar(files: Record<string, { data: Uint8Array; mode?: number }>) {
  const parts: Uint8Array[] = []
  for (const [name, { data, mode = 0o644 }] of Object.entries(files)) {
    const head = Buffer.alloc(512)
    const octal = (n: number, at: number, length: number) => head.write(`${n.toString(8).padStart(length - 1, '0')}\0`, at)
    head.write(name, 0)
    octal(mode, 100, 8)
    octal(0, 108, 8)
    octal(0, 116, 8)
    octal(data.length, 124, 12)
    // (Always the same date, so the same source makes the same file.)
    octal(499162500, 136, 12)
    head.write('        ', 148)
    head.write('0', 156)
    head.write('ustar\0' + '00', 257)
    const sum = head.reduce((a, b) => a + b, 0)
    head.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148)
    parts.push(head, data, Buffer.alloc((512 - (data.length % 512)) % 512))
  }
  return Buffer.concat([...parts, Buffer.alloc(1024)])
}

/** Everything there is to download, by name. */
export async function downloads(): Promise<Record<string, Uint8Array>> {
  const [code, icon] = await Promise.all([bundle(), readFile(join(ROOT, 'mcp/icon.png'))])
  const json = (x: unknown) => strToU8(`${JSON.stringify(x, null, 2)}\n`)
  const server = strToU8(code)
  return {
    'planbreeze-mcp.mjs': server,
    'planbreeze.mcpb': zipSync({ 'manifest.json': json(manifest()), 'icon.png': [new Uint8Array(icon), { level: 0 }], server: { 'index.mjs': server } }, { level: 9, mtime: new Date(2026, 0, 1) }),
    'planbreeze-mcp.tgz': gzipSync(
      tar({
        'package/package.json': { data: json(packageJson()) },
        'package/README.md': { data: strToU8(README) },
        'package/server.mjs': { data: server, mode: 0o755 },
      }),
      { level: 9 },
    ),
  }
}

/** Made with the app's build, beside it; in development, when they're asked for. */
export function mcpDownloads(): Plugin[] {
  let out = ''
  let failed = false
  return [
    {
      name: 'planbreeze-mcp-build',
      apply: 'build',
      configResolved: (c) => void (out = resolve(c.root, c.build.outDir, 'mcp')),
      buildEnd: (e) => void (failed = !!e),
      async closeBundle() {
        if (failed) return
        await mkdir(out, { recursive: true })
        for (const [name, data] of Object.entries(await downloads())) await writeFile(join(out, name), data)
      },
    },
    {
      name: 'planbreeze-mcp-dev',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use('/mcp/', (req, res, next) => {
          const name = (req.url ?? '').replace(/^\/|\?.*$/g, '')
          if (!/^planbreeze[\w.-]*$/.test(name)) return next()
          downloads().then((files) => {
            if (!files[name]) return next()
            res.setHeader('Content-Type', name.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream')
            res.end(files[name])
          }, next)
        })
      },
    },
  ]
}
