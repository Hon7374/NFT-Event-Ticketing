import { useEffect, useRef, useState } from 'react';
import type { ContractTransactionResponse, TransactionReceipt } from 'ethers';
import toast from 'react-hot-toast';
import { useWallet } from '../context/Wallet';
import { post } from '../lib/api';
import { humanError } from '../lib/errors';
export type TxState = { phase: 'wallet' | 'pending' | 'success' | 'error'; hash?: string; message: string } | null;
export function useTransaction() {
  const wallet = useWallet();
  const [state, setState] = useState<TxState>(null);
  const generation = useRef(0);
  const inFlight = useRef(false);
  useEffect(() => { generation.current++; setState(null); }, [wallet.address, wallet.chainId]);
  useEffect(() => () => { generation.current++; }, []);
  const busy = state?.phase === 'wallet' || state?.phase === 'pending';
  async function run(send: () => Promise<ContractTransactionResponse>): Promise<TransactionReceipt | null> {
    if (inFlight.current) return null;
    inFlight.current = true;
    const current = generation.current;
    setState({ phase: 'wallet', message: 'Chờ bạn xác nhận trong MetaMask…' });
    try {
      // A ContractTransactionResponse does not retain the signer's start block.
      // Capture it before submission so a mined replacement can be found.
      const startBlock = await (await wallet.signer()).provider.getBlockNumber();
      if (current !== generation.current) return null;
      const tx = await send();
      if (current !== generation.current) return null;
      setState({ phase: 'pending', hash: tx.hash, message: 'Giao dịch đã gửi, đang chờ Blockchain xác nhận…' });
      let receipt: TransactionReceipt | null;
      try { receipt = await tx.replaceableTransaction(startBlock).wait(wallet.config?.confirmations ?? 1); }
      catch (err) {
        const replacement = err as { code?: string; cancelled?: boolean; receipt?: TransactionReceipt };
        if (replacement.code === 'TRANSACTION_REPLACED' && !replacement.cancelled && replacement.receipt) receipt = replacement.receipt;
        else throw err;
      }
      if (!receipt || receipt.status !== 1) throw new Error('Giao dịch chưa được xác nhận thành công.');
      if (current !== generation.current) { wallet.refresh(); return null; }
      setState({ phase: 'success', hash: receipt.hash, message: 'Blockchain đã xác nhận giao dịch thành công.' });
      wallet.refresh();
      await post('/sync').catch(() => { toast('Giao dịch đã xác nhận; lịch sử đang chờ đồng bộ.'); });
      return receipt;
    } catch (err) { if (current === generation.current) { const message = humanError(err); setState({ phase: 'error', message }); toast.error(message); } return null; }
    finally { inFlight.current = false; }
  }
  return { state, busy, run, reset: () => { if (!inFlight.current) setState(null); } };
}
