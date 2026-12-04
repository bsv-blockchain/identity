import { Linking } from 'react-native';
import { chain } from '@/config';
import { txUrl } from '@/flow/explorer';
import { Link } from './ui';

/** A transaction, shortened, linking to the block explorer for this build's chain. */
export function TxLink({ label, txid }: { label: string; txid: string }) {
  return (
    <Link onPress={() => void Linking.openURL(txUrl(chain(), txid))}>
      {label}: {txid.slice(0, 10)}…{txid.slice(-6)}
    </Link>
  );
}
