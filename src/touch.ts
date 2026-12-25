/** Tela de toque, sem mouse para passar por cima das coisas. */
export const isTouch = (): boolean => matchMedia('(hover: none)').matches
