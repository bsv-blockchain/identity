// Make a fresh funding address of the certifier wallet. Send BSV to it, then run fund-sweep.mjs.
//
//   pnpm --filter certifier fund:address
//
// Reads SERVER_PRIVATE_KEY, CHAIN and WALLET_STORAGE_URL from services/certifier/.env. The address's
// derivation goes to data/funding.json; keep that file until the address is swept.
import { STORE_PATH, envConfig, newFundingAddress, serverWallet } from './funding.mjs'

let wallet
try {
  const config = envConfig()
  wallet = await serverWallet(config)
  const address = await newFundingAddress(wallet, config.chain, STORE_PATH)
  console.log(`Send ${config.chain === 'test' ? 'testnet ' : ''}BSV to ${address}`)
  console.log(`Then run: pnpm --filter certifier fund:sweep ${address}`)
} catch (e) {
  console.error(`fund:address failed: ${e instanceof Error ? e.message : String(e)}`)
  process.exitCode = 1
} finally {
  await wallet?.destroy()
}
