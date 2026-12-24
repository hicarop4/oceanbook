import { defineConfig, type Plugin } from 'vite'

/** `import dados from 'x.wasm?base64'`: conteúdo binário como texto base64. */
function base64(): Plugin {
  return {
    name: 'base64',
    enforce: 'pre',
    async load(id) {
      if (!id.endsWith('?base64')) return null
      const bytes: Uint8Array & { toString(encoding: 'base64'): string } = await this.fs.readFile(id.slice(0, -'?base64'.length))
      return { code: `export default ${JSON.stringify(bytes.toString('base64'))}`, moduleType: 'js' }
    },
  }
}

/**
 * Junta código, estilo e fontes no próprio index.html. O resultado é um arquivo
 * só, que abre com dois cliques, sem servidor e sem internet.
 */
function singleFile(): Plugin {
  return {
    name: 'single-file',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const page = bundle['index.html']
      if (page?.type !== 'asset') return
      let html = String(page.source)
      const inline = (pattern: RegExp, text: string) => {
        if (!pattern.test(html)) this.error(`index.html sem ${pattern}`)
        html = html.replace(pattern, () => text)
      }
      for (const [name, file] of Object.entries(bundle)) {
        const path = name.replaceAll('.', '\\.')
        if (file.type === 'chunk') {
          // Essas sequências encerrariam ou confundiriam a tag <script>.
          const code = file.code.replace(/<\/(?=script)/gi, '<\\/').replace(/<!--/g, '<\\!--')
          inline(new RegExp(`\\s*<script[^>]*src="[^"]*${path}"[^>]*></script>`), '')
          html = html.replace('</body>', () => `<script type="module">${code}</script>\n  </body>`)
        } else if (name.endsWith('.css')) {
          inline(new RegExp(`<link[^>]*href="[^"]*${path}"[^>]*>`), `<style>${file.source}</style>`)
        } else continue
        delete bundle[name]
      }
      page.source = html
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [base64(), singleFile()],
  build: {
    target: 'es2022',
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    modulePreload: false,
    chunkSizeWarningLimit: 16_000,
  },
})
