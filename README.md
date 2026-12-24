# Livro na janela

Leitor de PDF que vira um livro 3D: as folhas curvam e fazem sombra, o livro fica em um
suporte de mesa diante de uma janela com vista para o mar, e o tempo lá fora acompanha os
sons que você liga.

## Usar

Abra `dist/index.html` com dois cliques. É um arquivo só, sem servidor e sem internet. O PDF
é lido no próprio navegador e não sai do computador.

| Para | Mouse e toque | Teclado |
| --- | --- | --- |
| Virar a página | Clique na folha ou puxe a borda | Setas, espaço, Page Up/Down |
| Aproximar | Roda do mouse ou pinça; arraste para mover | `+`, `-`, `0` volta ao normal |
| Ir para uma página | Barra ou número da página | `Home`, `End` |
| Painéis | Botões Sons e Ambiente | `S`, `A`, `Esc` fecha |
| Silenciar tudo | Botão no painel de sons | `M` |
| Tela cheia, abrir PDF | Botões no topo | `F`, `O` |

**Formatos.** PDFs em pé e quadrados abrem com a lombada na lateral. PDFs na horizontal abrem
com a lombada no topo e viram para cima, como um calendário. Documentos com tamanhos
misturados seguem o formato mais comum, e as demais páginas entram inteiras, sem corte. No
painel Ambiente dá para trocar a encadernação, girar as páginas em 90° e ver uma ou duas por vez.

**Sons.** Cada fonte tem liga/desliga, volume e ajuste próprios (garoa a temporal, mar calmo a
ressaca): chuva, trovoada, ondas, pássaros, vento, lareira, grilos, duas faixas lo-fi, piano e
violão de bossa. Dá para somar seus próprios arquivos de áudio, cada um com o seu volume. Todos
os sons são sintetizados na hora, então nada se repete em ciclo curto e não há arquivos com
direitos autorais.

O navegador guarda, só nele, a última página de cada documento, o mixer e as preferências.

## Desenvolver

```sh
npm install
npm run dev        # servidor local
npm test           # testes
npm run typecheck
npm run build      # gera dist/index.html
```

`python scripts/make_samples.py` recria os PDFs de teste em `tests/pdfs` (precisa de
`reportlab` e `pymupdf`).

| Pasta | O que tem |
| --- | --- |
| `src/document` | Formato e paginação do livro, leitura do PDF, exemplos |
| `src/book` | Folha, curva, capa, miolo e o movimento das páginas |
| `src/scene` | Câmera, luz, quarto, vista da janela e clima |
| `src/audio` | Mixer, motor de áudio, sons e músicas |
| `src/ui` | Painéis, gestos e ícones |

Usa [three.js](https://threejs.org) (MIT), [pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0)
e as fontes Literata e Atkinson Hyperlegible Next (OFL).
