import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recall, remember } from '../src/settings'
import { save } from '../src/storage'

describe('onde o leitor parou', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) })
  })

  it('começa um documento novo pela primeira página, sem giro', () => {
    expect(recall('novo')).toEqual({ page: 1, rotation: 0 })
  })

  it('volta à página e ao giro em que o documento ficou', () => {
    remember('digitalizado', { page: 12, rotation: 1 })
    expect(recall('digitalizado')).toEqual({ page: 12, rotation: 1 })
  })

  it('entende as marcas antigas, que só tinham a página', () => {
    save('paginas', { antigo: 7 })
    expect(recall('antigo')).toEqual({ page: 7, rotation: 0 })
  })

  it('ignora marcas estragadas', () => {
    save('paginas', { ruim: ['x', 9] })
    expect(recall('ruim')).toEqual({ page: 1, rotation: 0 })
  })

  it('esquece os documentos mais antigos, e não os recentes', () => {
    for (let i = 1; i <= 60; i++) remember(`doc-${i}`, { page: 5, rotation: 0 })
    expect(recall('doc-1').page).toBe(1)
    expect(recall('doc-60').page).toBe(5)
  })
})
