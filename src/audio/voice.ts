/** Contrato de uma fonte sonora: gravação, música gerada ou arquivo do leitor. */
export interface Voice {
  /** Programa tudo o que deve soar até `until`, em segundos do contexto. */
  schedule?(until: number): void
  /** Ajuste próprio do som, 0..1. */
  tune?(character: number): void
  /** Tenta de novo o que o navegador barrou antes do primeiro gesto. */
  wake?(): void
  /** Cumpre-se quando o que já foi pedido terminou de baixar, ou falhou. */
  settled(): Promise<unknown>
  /** Encerra as fontes contínuas. */
  stop(): void
}

export interface VoiceCues {
  /** Um relâmpago deve aparecer agora; o trovão vem depois. */
  onStrike(power: number, inSeconds: number): void
  /** Uma gravação não chegou, e o som ficou mudo ou incompleto. */
  onMissing(): void
}

export type VoiceMaker = (ctx: BaseAudioContext, out: AudioNode, character: number, cues: VoiceCues) => Voice
