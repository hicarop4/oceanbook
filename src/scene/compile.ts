import type * as THREE from 'three'

/**
 * Espera a placa de vídeo terminar de compilar o que já foi pedido, sem travar a página.
 * `onStep` recebe a fração pronta, 0..1.
 */
export async function compiled(renderer: THREE.WebGLRenderer, onStep: (fraction: number) => void): Promise<void> {
  const programs = renderer.info.programs as unknown as { isReady(): boolean }[]
  for (;;) {
    const ready = programs.filter((program) => program.isReady()).length
    onStep(programs.length ? ready / programs.length : 1)
    if (ready >= programs.length) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}
