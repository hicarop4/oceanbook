# OceanBook

Leitor de PDF que vira um livro 3D: as folhas curvam e fazem sombra, o livro fica em um
suporte de mesa diante de uma janela com vista para o mar, e o tempo lá fora acompanha os
sons que você liga.

## Usar

Abra <https://hicarop4.github.io/oceanbook/>. O PDF é lido no próprio navegador e não sai
do computador.

Para usar sem internet, rode `npm run build:arquivo` e abra `dist-arquivo/index.html` com dois
cliques: é um arquivo só, sem servidor.

| Para | Mouse e toque | Teclado |
| --- | --- | --- |
| Virar a página | Clique na folha ou puxe a borda | Setas, espaço, Page Up/Down |
| Aproximar | Roda do mouse ou pinça; arraste para mover | `+`, `-`, `0` volta ao normal |
| Ir para uma página | Barra ou número da página | `Home`, `End` |
| Painéis | Botões Sons e Ambiente, no topo | `S`, `A`, `Esc` fecha |
| Só os sons, para dormir | Na tela inicial, ou botão Dormir, no topo | `D`; lá dentro, espaço pausa e `Esc` volta |
| Silenciar tudo | Botão no painel de sons | `M` |
| Tela cheia | Botão no topo | `F` |
| Abrir PDF | Botão no topo, ou solte o arquivo na janela | `O` |

Com o mouse parado por 3 segundos, a interface some, e volta inteira quando ele se mexe. Em telas
de toque, volta com um toque.

**Começo.** A tela inicial pergunta se a pessoa quer o livro com sons ou só os sons, que começam a tocar
sozinhos: os da última visita ou, na primeira, um clima pronto. A cena 3D só é baixada e montada para
quem escolhe o livro, então o modo só de sons é leve no celular.

**Formatos.** PDFs em pé e quadrados abrem com a lombada na lateral. PDFs na horizontal abrem
com a lombada no topo e viram para cima, como um calendário. Documentos com tamanhos
misturados seguem o formato mais comum, e as demais páginas entram inteiras, sem corte. No
painel Ambiente dá para trocar a encadernação, girar as páginas em 90° e ver uma ou duas por vez.

**Sons.** Cada fonte tem liga/desliga e volume próprios: chuva, trovoada, ondas, pássaros, vento,
lareira, grilos, duas faixas lo-fi, piano e violão de bossa. Os sons de ambiente são gravações
reais e têm ainda um ajuste só deles (garoa a temporal, mar calmo a ressaca). As músicas foram
compostas por código em `scripts/musicas` e gravadas por `scripts/make_music.py`, porque tocar as
notas na hora fazia o som falhar no celular. Dá para somar seus arquivos de áudio, cada um com o seu
volume.

**Dormir.** Uma tela escura com relógio, o mixer e um prazo para os sons pararem: 15 ou 30 minutos,
1 ou 2 horas, ou nunca. Nos últimos três minutos o volume baixa aos poucos. Sem ninguém mexendo, a
tela fica toda preta. A cena 3D não é desenhada enquanto isso.

**Tela bloqueada.** Navegadores de celular calam o som calculado na hora quando o aparelho bloqueia.
Por isso, segundos depois da última mudança no mixer, os sons ligados são misturados em uma faixa só
(`src/audio/bed.ts`), que toca como uma música comum e quase não usa o processador. Ela dura 30
minutos: um trecho de uns 3 minutos repetido sem emenda, que não baixa nada a mais da internet. Até
ela ficar pronta, a tela de dormir mantém o celular aceso. Com um arquivo da pessoa ligado, o som
continua ao vivo e para no bloqueio.

**Imagem.** Começa em uma qualidade leve, com as bordas suavizadas. Se o aparelho não mantiver o
movimento fluido, o leitor reduz sombras, reflexos e resolução aos poucos, e tenta subir de novo
quando sobra folga. Desenha no ritmo de 60 quadros por segundo enquanto algo se move e de 30 quando a
cena só respira. No painel Ambiente dá para fixar em Máxima ou Leve.

O navegador guarda, só nele, a última página de cada documento, o mixer e as preferências.

## Desenvolver

```sh
npm install
npm run dev        # servidor local
npm test           # testes
npm run typecheck
npm run build      # gera o site em dist/; sons e leitor de PDF são baixados só quando usados
npm run build:arquivo  # gera dist-arquivo/index.html, tudo em um arquivo
```

`python scripts/make_samples.py` recria os PDFs de teste em `tests/pdfs` (precisa de
`reportlab` e `pymupdf`). `python scripts/make_recordings.py <pasta>` baixa e prepara de novo as
gravações (precisa de `ffmpeg`, `numpy` e `scipy`).

| Pasta | O que tem |
| --- | --- |
| `public` | Imagem de prévia do link, ícones, manifesto e mapa do site |
| `src/main.ts` | Tela inicial e modo só de sons; não pode importar a cena |
| `src/reading.ts` | O livro no quarto 3D, baixado só para quem vai ler |
| `src/document` | Formato e paginação do livro, leitura do PDF, exemplos |
| `src/book` | Folha, curva, capa, miolo e o movimento das páginas |
| `src/scene` | Câmera, luz, materiais, quarto, vista da janela, clima e níveis de qualidade |
| `src/audio` | Mixer, motor de áudio, sons, músicas e temporizador |
| `src/ui` | Painéis, telas de carregamento e de dormir, título da aba, gestos e ícones |

## Créditos

| Gravação | Autor e origem | Licença |
| --- | --- | --- |
| Chuva, mar, vento, pássaros, fogo, grilos, folhas, capa e um trovão distante | Joseph Sardin, [BigSoundBank](https://bigsoundbank.com) | CC0 |
| Trovão próximo ("Nosferatu thunderclap") | Richard Humphries, [Freesound 2525](https://freesound.org/people/RHumphries/sounds/2525/), via Wikimedia Commons | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Demais trovões ("rbh thunder storm") | Richard Humphries, [Freesound 2523](https://freesound.org/people/RHumphries/sounds/2523/), via Wikimedia Commons | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |

As gravações foram cortadas, limpas e niveladas. O número de cada original está em
`scripts/make_recordings.py`. O texto de exemplo é *Dom Casmurro*, de Machado de Assis, em domínio
público.

Usa [three.js](https://threejs.org) (MIT), [pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0)
e as fontes Bricolage Grotesque, Figtree e Literata (OFL).
