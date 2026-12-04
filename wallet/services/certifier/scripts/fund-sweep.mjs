// Take what was sent to a funding address (from fund-address.mjs) into the certifier wallet.
//
//   pnpm --filter certifier fund:sweep <address>
//
// Safe to re-run: outputs already taken in are skipped. Reads the same env as fund-address.mjs.
import { STORE_PATH, envConfig, fetchBeef, listUnspent, serverWallet, sweepAddress } from './funding.mjs'

const address = process.argv[2]
if (!address) {
  console.error('Usage: pnpm --filter certifier fund:sweep <address>')
  process.exit(1)
}
let wallet
try {
  const config = envConfig()
  wallet = await serverWallet(config)
  const { txids, sats } = await sweepAddress(wallet, config.chain, STORE_PATH, address, {
    listUnspent: (a) => listUnspent(a, config.chain),
    getBeef: (txid) => fetchBeef(txid, config.chain)
  })
  console.log(
    txids.length ? `Took in ${sats} sats from ${txids.length} transaction(s): ${txids.join(', ')}` : 'Nothing new at that address.'
  )
  console.log(`Wallet balance: ${await wallet.balance()} sats`)
} catch (e) {
  console.error(`fund:sweep failed: ${e instanceof Error ? e.message : String(e)}`)
  process.exitCode = 1
} finally {
  await wallet?.destroy()
}
