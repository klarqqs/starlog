'use client';
import { useState } from 'react';
import { useApi } from '@/components/hooks';
import { signWallet, type WalletId } from '@/components/wallet-client';

const WALLET_APPS = 'stellog.wallet-apps';

export function WalletsPage() {
  const { get, post, useQuery } = useApi();
  const [note, setNote] = useState('');
  const query = useQuery({
    queryKey: ['wallets'],
    queryFn: () => get('/me/wallets') as Promise<{ wallets: Array<{ publicKey: string }> }>,
  });
  const wallets = query.data?.wallets || [];
  const apps = readApps();

  const link = async (walletId: WalletId) => {
    setNote('');
    try {
      const { signedTxXdr } = await signWallet(walletId);
      const linked = (await post('/me/wallets/link', { transaction: signedTxXdr })) as { linked?: string };
      if (linked?.linked) rememberApp(linked.linked, walletId);
      setNote('Wallet linked.');
      query.refetch();
    } catch (reason) {
      setNote(reason instanceof Error ? reason.message : 'Could not link that wallet.');
    }
  };

  const unlink = async (address: string) => {
    setNote('');
    try {
      await post('/me/wallets/unlink', { address });
      query.refetch();
    } catch (reason) {
      setNote(reason instanceof Error ? reason.message : 'Could not remove that wallet.');
    }
  };

  return (
    <div className="stellog-settings">
      <header className="stellog-settings-head">
        <h1>Wallets</h1>
        <p>Stellar wallets connected to this account.</p>
      </header>
      <section className="stellog-card stellog-settings-card">
        <div className="stellog-settings-row">
          <div>
            <h3>Connect</h3>
            <p>Link a wallet you already use.</p>
          </div>
          <div className="stellog-settings-actions">
            <button type="button" className="stellog-pill" onClick={() => link('freighter')}>
              Freighter
            </button>
            <button type="button" className="stellog-pill" onClick={() => link('xbull')}>
              xBull
            </button>
          </div>
        </div>
        {wallets.length === 0 ? (
          <div className="stellog-settings-row">
            <div>
              <h3>No wallets yet</h3>
              <p>Freighter and xBull show up here after you connect them.</p>
            </div>
          </div>
        ) : (
          wallets.map(wallet => {
            const kind = apps[wallet.publicKey] === 'xbull' ? 'xBull' : apps[wallet.publicKey] === 'freighter' ? 'Freighter' : 'Wallet';
            return (
              <div key={wallet.publicKey} className="stellog-settings-row">
                <div className="stellog-wallet-row">
                  <span className="stellog-wallet-mark" aria-hidden="true">
                    {kind === 'xBull' ? 'xB' : kind === 'Freighter' ? 'Fr' : 'W'}
                  </span>
                  <span>
                    <strong>{kind}</strong>
                    <em title={wallet.publicKey}>{shortKey(wallet.publicKey)}</em>
                  </span>
                </div>
                <button type="button" className="stellog-pill" onClick={() => unlink(wallet.publicKey)}>
                  Disconnect
                </button>
              </div>
            );
          })
        )}
      </section>
      {note ? <p className="stellog-settings-error">{note}</p> : null}
    </div>
  );
}

function shortKey(value: string) {
  if (value.length <= 12) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function readApps(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(WALLET_APPS) || '{}');
  } catch {
    return {};
  }
}

function rememberApp(address: string, kind: WalletId) {
  const apps = readApps();
  apps[address] = kind;
  localStorage.setItem(WALLET_APPS, JSON.stringify(apps));
}
