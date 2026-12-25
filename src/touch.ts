/** Tela de toque, sem mouse para passar por cima das coisas. O estilo faz a mesma pergunta em `@media (hover: …)`. */
export const isTouch = (): boolean => matchMedia('(hover: none)').matches
