import type { Request, Response } from 'express'
import type { WalletInterface } from '@bsv/sdk'
import { certificateStatus, verifierStatus } from '../lifecycle'

export function certificateStatusRoute(deps: { wallet: WalletInterface; issuedPath: string; chain?: 'test' | 'main' }) {
  return async (req: Request & { auth?: { identityKey: string } }, res: Response) => {
    res.setHeader('Cache-Control', 'no-store')
    const subject = req.auth?.identityKey
    if (!subject || !/^0[23][a-f0-9]{64}$/.test(subject)) return res.sendStatus(401)
    const { action, serial, network } = req.body ?? {}
    if (network !== deps.chain || !network || typeof serial !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(serial) ||
        !['check', 'verify', 'pause', 'replace'].includes(action)) return res.sendStatus(400)
    const { publicKey: issuer } = await deps.wallet.getPublicKey({ identityKey: true })
    const registry = { ...deps, issuer }
    const state = action === 'verify' ? verifierStatus(registry, serial) : certificateStatus(registry, serial, subject, action)
    return res.json({ issuer, serial, network, state })
  }
}
