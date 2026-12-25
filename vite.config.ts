import { defineConfig, type Plugin } from 'vite'

/**
 * Junta código, estilo e fontes no próprio index.html. O resultado é um arquivo
 * só, que abre com dois cliques, sem servidor e sem internet.
 */
function singleFile(): Plugin {
  return {
    name: 'single-file',
    enforce: 'post',
    // Por último: antes disso o Vite ainda não resolveu os `import()`, e o PDF não abriria.
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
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
        // Ícone de celular e manifesto são arquivos à parte, que aqui não existem.
        html = html.replace(/\s*<link rel="(?:apple-touch-icon|manifest)"[^>]*>/g, '')
        if (html.includes('__VITE_PRELOAD__')) this.error('sobrou um import() por resolver')
        page.source = html
      },
    },
  }
}

/** `vite build` gera o site, que baixa cada som só quando ele toca; com `--mode arquivo`, um arquivo só. */
export default defineConfig(({ mode }) => {
  const single = mode === 'arquivo'
  return {
    base: './',
    publicDir: single ? false : 'public',
    plugins: single ? [singleFile()] : [],
    build: {
      target: 'es2022',
      outDir: single ? 'dist-arquivo' : 'dist',
      assetsInlineLimit: single ? Number.MAX_SAFE_INTEGER : 0,
      modulePreload: false,
      chunkSizeWarningLimit: single ? 32_000 : 4_000,
      rolldownOptions: { output: { codeSplitting: !single } },
    },
  }
})
