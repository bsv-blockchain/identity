import { describe, expect, it } from 'vitest'
import { assertCscasForChain, loadCscas } from '../src/pa/chain'
import { makeSod } from './fixtures/makeSod'

const MRZ = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<' + 'L898902C36UTO7408122F3404159ZE184226B<<<<<10'

describe('assertCscasForChain', () => {
  it('refuses the synthetic Utopia (UT) test CSCA on main', async () => {
    const { cscaPem } = await makeSod({ mrz: MRZ })
    expect(() => assertCscasForChain('main', loadCscas([cscaPem]))).toThrow(/test CSCA/)
  })

  it('allows it on test', async () => {
    const { cscaPem } = await makeSod({ mrz: MRZ })
    expect(() => assertCscasForChain('test', loadCscas([cscaPem]))).not.toThrow()
  })
})
