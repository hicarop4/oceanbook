import { describe, expect, it, vi } from 'vitest'
import { Mixer, type ChannelDef } from '../src/audio/mixer'

const CHANNELS: ChannelDef[] = [
  { id: 'chuva', kind: 'ambience', volume: 0.6 },
  { id: 'ondas', kind: 'ambience', volume: 0.5 },
  { id: 'lofi', kind: 'music', volume: 0.7 },
]

describe('Mixer', () => {
  it('começa em silêncio, com volumes prontos para uso', () => {
    const mixer = new Mixer(CHANNELS)
    expect(CHANNELS.map((c) => mixer.gain(c.id))).toEqual([0, 0, 0])
    expect(mixer.channel('chuva').volume).toBe(0.6)
  })

  it('muda o volume de uma fonte sem tocar nas outras', () => {
    const mixer = new Mixer(CHANNELS)
    for (const { id } of CHANNELS) mixer.toggle(id, true)
    const before = { ondas: mixer.gain('ondas'), lofi: mixer.gain('lofi') }
    mixer.setVolume('chuva', 0.1)
    expect(mixer.gain('chuva')).toBeGreaterThan(0)
    expect({ ondas: mixer.gain('ondas'), lofi: mixer.gain('lofi') }).toEqual(before)
  })

  it('silencia uma fonte enquanto as outras seguem tocando, e devolve o mesmo volume', () => {
    const mixer = new Mixer(CHANNELS)
    for (const { id } of CHANNELS) mixer.toggle(id, true)
    const rain = mixer.gain('chuva')
    mixer.toggle('chuva')
    expect(mixer.gain('chuva')).toBe(0)
    expect(mixer.gain('lofi')).toBeGreaterThan(0)
    mixer.toggle('chuva')
    expect(mixer.gain('chuva')).toBe(rain)
  })

  it('liga a fonte quando o volume sobe e desliga quando chega a zero', () => {
    const mixer = new Mixer(CHANNELS)
    mixer.setVolume('ondas', 0.4)
    expect(mixer.channel('ondas').on).toBe(true)
    mixer.setVolume('ondas', 0)
    expect(mixer.channel('ondas').on).toBe(false)
  })

  it('ao religar uma fonte zerada, volta a um volume audível', () => {
    const mixer = new Mixer(CHANNELS)
    mixer.setVolume('ondas', 0.4)
    mixer.setVolume('ondas', 0)
    mixer.toggle('ondas', true)
    expect(mixer.channel('ondas').volume).toBe(0.4)
  })

  it('silencia tudo sem perder o que estava tocando', () => {
    const mixer = new Mixer(CHANNELS)
    mixer.toggle('lofi', true)
    const music = mixer.gain('lofi')
    mixer.setSilenced(true)
    expect(mixer.masterGain()).toBe(0)
    mixer.setSilenced(false)
    expect(mixer.masterGain()).toBeGreaterThan(0)
    expect(mixer.gain('lofi')).toBe(music)
  })

  it('aplica um clima: liga o que ele pede e desliga o resto', () => {
    const mixer = new Mixer(CHANNELS)
    mixer.toggle('ondas', true)
    mixer.apply({ chuva: 0.8, lofi: 0.3 })
    expect(CHANNELS.map(({ id }) => mixer.channel(id).on)).toEqual([true, false, true])
    expect(mixer.channel('lofi').volume).toBe(0.3)
  })

  it('um clima não mexe nos efeitos do livro', () => {
    const mixer = new Mixer([...CHANNELS, { id: 'folha', kind: 'effect', volume: 0.5, on: true }])
    mixer.apply({ chuva: 1 })
    expect(mixer.channel('folha').on).toBe(true)
  })

  it('um clima sem música deixa tocando o arquivo do leitor; um com música o substitui', () => {
    const mixer = new Mixer(CHANNELS)
    mixer.add({ id: 'minha', kind: 'music', volume: 0.5, own: true })
    mixer.toggle('minha', true)
    mixer.apply({ chuva: 0.8 })
    expect(mixer.channel('minha').on).toBe(true)
    mixer.apply({ chuva: 0.8, lofi: 0.5 })
    expect(mixer.channel('minha').on).toBe(false)
  })

  it('não guarda os arquivos do leitor para a próxima visita', () => {
    const mixer = new Mixer(CHANNELS)
    mixer.add({ id: 'minha', kind: 'music', volume: 0.5, own: true })
    expect(Object.keys(mixer.snapshot().channels)).toEqual(['chuva', 'ondas', 'lofi'])
  })

  it('aceita e remove músicas do leitor', () => {
    const mixer = new Mixer(CHANNELS)
    mixer.add({ id: 'minha', kind: 'music', volume: 0.5 })
    mixer.toggle('minha', true)
    expect(mixer.gain('minha')).toBeGreaterThan(0)
    mixer.remove('minha')
    expect(mixer.ids('music')).toEqual(['lofi'])
  })

  it('restaura o que foi salvo', () => {
    const first = new Mixer(CHANNELS)
    first.setVolume('chuva', 0.25)
    first.setCharacter('chuva', 0.9)
    const second = new Mixer(CHANNELS, JSON.parse(JSON.stringify(first.snapshot())))
    expect(second.channel('chuva')).toEqual(first.channel('chuva'))
  })

  it('ignora dados salvos inválidos', () => {
    for (const saved of [null, 'x', { channels: { chuva: { volume: 'alto', on: 3 } } }, { channels: 7, master: NaN }]) {
      const mixer = new Mixer(CHANNELS, saved)
      expect(mixer.channel('chuva')).toEqual(new Mixer(CHANNELS).channel('chuva'))
      expect(mixer.masterGain()).toBeGreaterThan(0)
    }
  })

  it('avisa qual fonte mudou', () => {
    const mixer = new Mixer(CHANNELS)
    const heard = vi.fn()
    mixer.subscribe(heard)
    mixer.setVolume('chuva', 0.3)
    expect(heard).toHaveBeenCalledExactlyOnceWith('chuva')
  })
})
