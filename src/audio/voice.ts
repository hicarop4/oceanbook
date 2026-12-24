/** Contrato de uma fonte sonora sintetizada. */
export interface Voice {
  /** Programa tudo o que deve soar até `until`, em segundos do contexto. */
  schedule?(until: number): void
  /** Ajuste próprio do som, 0..1. */
  tune?(character: number): void
  /** Encerra as fontes contínuas. */
  stop(): void
}

export interface VoiceCues {
  /** Um relâmpago deve aparecer agora; o trovão vem depois. */
  onStrike(power: number, inSeconds: number): void
}

export type VoiceMaker = (ctx: BaseAudioContext, out: AudioNode, character: number, cues: VoiceCues) => Voice
