import type { BookSource } from '../source'
import { SERIF } from '../../fonts'
import { canvasBook, fonts } from './canvas-book'

// Machado de Assis, Dom Casmurro (1899), domínio público.
const CHAPTERS: { title: string; paragraphs: string[] }[] = [
  {
    title: 'Do título',
    paragraphs: [
      'Uma noite destas, vindo da cidade para o Engenho Novo, encontrei no trem da Central um rapaz aqui do bairro, que eu conheço de vista e de chapéu. Cumprimentou-me, sentou-se ao pé de mim, falou da lua e dos ministros, e acabou recitando-me versos. A viagem era curta, e os versos pode ser que não fossem inteiramente maus. Sucedeu, porém, que, como eu estava cansado, fechei os olhos três ou quatro vezes; tanto bastou para que ele interrompesse a leitura e metesse os versos no bolso.',
      '— Continue, disse eu acordando.',
      '— Já acabei, murmurou ele.',
      '— São muito bonitos.',
      'Vi-lhe fazer um gesto para tirá-los outra vez do bolso, mas não passou do gesto; estava amuado. No dia seguinte entrou a dizer de mim nomes feios, e acabou alcunhando-me Dom Casmurro. Os vizinhos, que não gostam dos meus hábitos reclusos e calados, deram curso à alcunha, que afinal pegou. Nem por isso me zanguei. Contei a anedota aos amigos da cidade, e eles, por graça, chamam-me assim, alguns em bilhetes: “Dom Casmurro, domingo vou jantar com você.”',
      'Não consultes dicionários. Casmurro não está aqui no sentido que eles lhe dão, mas no que lhe pôs o vulgo de homem calado e metido consigo. Dom veio por ironia, para atribuir-me fumos de fidalgo. Tudo por estar cochilando! Também não achei melhor título para a minha narração; se não tiver outro daqui até ao fim do livro, vai este mesmo. O meu poeta do trem ficará sabendo que não lhe guardo rancor. E com pequeno esforço, sendo o título seu, poderá cuidar que a obra é sua. Há livros que apenas terão isso dos seus autores; alguns nem tanto.',
    ],
  },
  {
    title: 'Do livro',
    paragraphs: [
      'Agora que expliquei o título, passo a escrever o livro. Antes disso, porém, digamos os motivos que me põem a pena na mão.',
      'Vivo só, com um criado. A casa em que moro é própria; fi-la construir de propósito, levado de um desejo tão particular que me vexa imprimi-lo, mas vá lá. Um dia, há bastantes anos, lembrou-me reproduzir no Engenho Novo a casa em que me criei na antiga Rua de Matacavalos, dando-lhe o mesmo aspecto e economia daquela outra, que desapareceu. Construtor e pintor entenderam bem as indicações que lhes fiz: é o mesmo prédio assobradado, três janelas de frente, varanda ao fundo, as mesmas alcovas e salas. Na principal destas, a pintura do teto e das paredes é mais ou menos igual, umas grinaldas de flores miúdas e grandes pássaros que as tomam nos bicos, de espaço a espaço.',
      'O mais é também análogo e parecido. Tenho chacarinha, flores, legume, uma casuarina, um poço e lavadouro. Uso louça velha e mobília velha. Enfim, agora, como outrora, há aqui o mesmo contraste da vida interior, que é pacata, com a exterior, que é ruidosa.',
      'O meu fim evidente era atar as duas pontas da vida, e restaurar na velhice a adolescência. Pois, senhor, não consegui recompor o que foi nem o que fui. Em tudo, se o rosto é igual, a fisionomia é diferente. Se só me faltassem os outros, vá; um homem consola-se mais ou menos das pessoas que perde; mas falto eu mesmo, e esta lacuna é tudo.',
    ],
  },
  {
    title: 'A denúncia',
    paragraphs: [
      'Ia a entrar na sala de visitas, quando ouvi proferir o meu nome e escondi-me atrás da porta. A casa era a da Rua de Matacavalos, o mês novembro, o ano é que é um tanto remoto, mas eu não hei de trocar as datas à minha vida só para agradar às pessoas que não amam histórias velhas; o ano era de 1857.',
      '— D. Glória, a senhora persiste na ideia de meter o nosso Bentinho no seminário? É mais que tempo, e já agora pode haver uma dificuldade.',
      '— Que dificuldade?',
      '— Uma grande dificuldade.',
    ],
  },
]

const PAGE = { width: 420, height: 616 }
const MARGIN = { x: 50, top: 70, bottom: 74 }
const BODY = 15
const LEADING = 23.4
const INK = '#26221c'
const TEXT_WIDTH = PAGE.width - MARGIN.x * 2
const LINES = Math.floor((PAGE.height - MARGIN.top - MARGIN.bottom) / LEADING)

type Line =
  | { kind: 'chapter'; number: number; text: string }
  | { kind: 'text'; words: string[]; indent: number; last: boolean }
  | { kind: 'blank' }

export async function novelSample(): Promise<BookSource> {
  await fonts()
  const body = compose()
  const pages = [titlePage, colophon, ...body.map((lines, i) => (ctx: CanvasRenderingContext2D) => textPage(ctx, lines, i + 3))]
  return canvasBook({ id: 'amostra:dom-casmurro', title: 'Dom Casmurro', author: 'Machado de Assis', page: PAGE }, pages)
}

/** Quebra o texto em linhas e as linhas em páginas, com capítulo sempre em página nova. */
function compose(): Line[][] {
  const ctx = document.createElement('canvas').getContext('2d')!
  ctx.font = `${BODY}px ${SERIF}`
  const pages: Line[][] = []
  CHAPTERS.forEach((chapter, index) => {
    const lines: Line[] = [{ kind: 'chapter', number: index + 1, text: chapter.title }, ...blanks(6)]
    for (const [i, paragraph] of chapter.paragraphs.entries()) lines.push(...breakLines(ctx, paragraph, i === 0 ? 0 : 18))
    for (let i = 0; i < lines.length; i += LINES) pages.push(lines.slice(i, i + LINES))
  })
  return pages
}

const blanks = (n: number): Line[] => Array.from({ length: n }, () => ({ kind: 'blank' }))

function breakLines(ctx: CanvasRenderingContext2D, text: string, indent: number): Line[] {
  const lines: Line[] = []
  let words: string[] = []
  let first = indent
  for (const word of text.split(' ')) {
    if (words.length && ctx.measureText([...words, word].join(' ')).width + first > TEXT_WIDTH * 0.985) {
      lines.push({ kind: 'text', words, indent: first, last: false })
      words = []
      first = 0
    }
    words.push(word)
  }
  lines.push({ kind: 'text', words, indent: first, last: true })
  return lines
}

function textPage(ctx: CanvasRenderingContext2D, lines: Line[], number: number) {
  ctx.fillStyle = INK
  ctx.textBaseline = 'alphabetic'
  lines.forEach((line, i) => {
    const y = MARGIN.top + (i + 1) * LEADING
    if (line.kind === 'chapter') chapterHead(ctx, line)
    if (line.kind === 'text') justified(ctx, line, y)
  })
  ctx.font = `11px ${SERIF}`
  ctx.textAlign = 'center'
  ctx.fillText(String(number), PAGE.width / 2, PAGE.height - 38)
  if (lines[0].kind !== 'chapter') {
    ctx.font = `italic 11px ${SERIF}`
    ctx.fillText(number % 2 ? 'Dom Casmurro' : 'Machado de Assis', PAGE.width / 2, 48)
  }
}

function chapterHead(ctx: CanvasRenderingContext2D, line: { number: number; text: string }) {
  ctx.textAlign = 'center'
  ctx.font = `13px ${SERIF}`
  ctx.fillText('I'.repeat(line.number), PAGE.width / 2, MARGIN.top + 34)
  ctx.font = `italic 24px ${SERIF}`
  ctx.fillText(line.text, PAGE.width / 2, MARGIN.top + 70)
  wave(ctx, PAGE.width / 2, MARGIN.top + 98, 46)
}

function justified(ctx: CanvasRenderingContext2D, line: { words: string[]; indent: number; last: boolean }, y: number) {
  ctx.font = `${BODY}px ${SERIF}`
  ctx.textAlign = 'left'
  let x = MARGIN.x + line.indent
  if (line.last) return ctx.fillText(line.words.join(' '), x, y)
  const widths = line.words.map((w) => ctx.measureText(w).width)
  const free = TEXT_WIDTH - line.indent - widths.reduce((a, b) => a + b, 0)
  const gap = free / Math.max(1, line.words.length - 1)
  line.words.forEach((word, i) => {
    ctx.fillText(word, x, y)
    x += widths[i] + gap
  })
}

function titlePage(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = INK
  ctx.textAlign = 'center'
  ctx.font = `15px ${SERIF}`
  ctx.fillText('Machado de Assis', PAGE.width / 2, 120)
  ctx.font = `500 50px ${SERIF}`
  ctx.fillText('Dom', PAGE.width / 2, 236)
  ctx.fillText('Casmurro', PAGE.width / 2, 290)
  wave(ctx, PAGE.width / 2, 336, 90)
  ctx.font = `italic 14px ${SERIF}`
  ctx.fillText('Primeiros capítulos', PAGE.width / 2, 382)
  ctx.font = `12px ${SERIF}`
  ctx.fillText('1899', PAGE.width / 2, PAGE.height - 70)
}

function colophon(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#5a5348'
  ctx.textAlign = 'left'
  ctx.font = `11.5px ${SERIF}`
  const lines = [
    'Livro de amostra. Obra em domínio público.',
    '',
    'Vire a página arrastando a borda, clicando nela',
    'ou com as setas do teclado.',
    '',
    'Para ler um PDF seu, solte o arquivo aqui.',
  ]
  lines.forEach((text, i) => ctx.fillText(text, MARGIN.x, PAGE.height - 190 + i * 19))
}

function wave(ctx: CanvasRenderingContext2D, x: number, y: number, width: number) {
  ctx.save()
  ctx.strokeStyle = '#2f6f66'
  ctx.lineWidth = 1.3
  ctx.beginPath()
  for (let i = 0; i <= 60; i++) ctx.lineTo(x - width / 2 + (width * i) / 60, y + Math.sin((i / 60) * Math.PI * 6) * 3)
  ctx.stroke()
  ctx.restore()
}
