/** Fonte com serifa do leitor, para tudo o que é desenhado em canvas. */
export const SERIF = '"Literata Variable", Georgia, serif'

/** O que é desenhado em canvas só sai certo depois que a fonte chegou. */
export function fonts(): Promise<unknown> {
  return Promise.all([
    document.fonts.load(`16px ${SERIF}`),
    document.fonts.load(`italic 16px ${SERIF}`),
    document.fonts.load(`600 16px ${SERIF}`),
  ]).catch(() => undefined)
}
