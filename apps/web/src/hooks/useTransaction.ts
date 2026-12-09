import { useEffect, useRef, useState } from 'react';
import type { ContractTransactionResponse, TransactionReceipt, TransactionResponse } from 'ethers';
import toast from 'react-hot-toast';
import { useWallet } from '../context/Wallet';
import { post } from '../lib/api';
import { humanError } from '../lib/errors';
export type TxState = { phase: 'wallet' | 'pending' | 'success' | 'error'; hash?: string; message: string; outcome?: 'rejected' | 'replaced' | 'failed' } | null;
class ReplacedTransactionError extends Error {}
async function waitForReceipt(tx: ContractTransactionResponse, startBlock: number, confirmations: number, current: () => boolean) {
  const provider = tx.provider;
  let scanFrom = startBlock;
  let checkpoint: { number: number; hash: string } | undefined;
  let replacement: TransactionResponse | undefined;
  // Keep RPC failures in this awaited loop. Wallet switches may reject requests
  // while Ethers' background transaction subscriber is still polling.
  while (current()) {
    const latest = await provider.getBlockNumber();
    const original = await provider.getTransactionReceipt(tx.hash);
    if (original && latest - original.blockNumber + 1 >= confirmations &&
        (await provider.getBlock(original.blockNumber))?.hash === original.blockHash) return original;
    if (!original && await provider.getTransactionCount(tx.from, 'latest') > tx.nonce && current()) {
      if (checkpoint && (await provider.getBlock(checkpoint.number))?.hash !== checkpoint.hash) {
        scanFrom = startBlock;
        replacement = undefined;
        checkpoint = undefined;
      }
      for (let number = scanFrom; !replacement && current() && number <= Math.min(latest, scanFrom + 15); number++) {
        const block = await provider.getBlock(number, true);
        if (!block?.hash) break;
        checkpoint = { number, hash: block.hash };
        replacement = block.prefetchedTransactions.find(candidate =>
          candidate.hash !== tx.hash && candidate.from.toLowerCase() === tx.from.toLowerCase() && candidate.nonce === tx.nonce);
      }
      if (checkpoint) scanFrom = checkpoint.number + 1;
      if (replacement) {
        const receipt = await provider.getTransactionReceipt(replacement.hash);
        if (receipt && latest - receipt.blockNumber + 1 >= confirmations &&
            (await provider.getBlock(receipt.blockNumber))?.hash === receipt.blockHash) {
          if (replacement.to?.toLowerCase() !== tx.to?.toLowerCase() || replacement.data !== tx.data || replacement.value !== tx.value) {
            throw new ReplacedTransactionError('Giao dịch đã được hủy hoặc thay bằng một giao dịch khác trong ví.');
          }
          return receipt;
        }
      }
    }
    if (current()) await new Promise<void>(resolve => setTimeout(resolve, 750));
  }
  return null;
}
export function useTransaction() {
  const wallet = useWallet();
  const [state, setState] = useState<TxState>(null);
  const generation = useRef(0);
  const inFlight = useRef(false);
  useEffect(() => { generation.current++; setState(null); }, [wallet.address, wallet.chainId]);
  useEffect(() => () => { generation.current++; }, []);
  const busy = state?.phase === 'wallet' || state?.phase === 'pending';
  async function run(send: () => Promise<ContractTransactionResponse>, verifyReceipt?: (receipt: TransactionReceipt) => void): Promise<TransactionReceipt | null> {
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
      const receipt = await waitForReceipt(tx, startBlock, wallet.config?.confirmations ?? 1, () => current === generation.current);
      if (!receipt || receipt.status !== 1) throw new Error('Giao dịch chưa được xác nhận thành công.');
      verifyReceipt?.(receipt);
      if (current !== generation.current) { wallet.refresh(); return null; }
      setState({ phase: 'success', hash: receipt.hash, message: 'Blockchain đã xác nhận giao dịch thành công.',
        ...(receipt.hash !== tx.hash ? { outcome: 'replaced' } : {}) });
      wallet.refresh();
      void post('/sync').catch(() => { toast('Giao dịch đã xác nhận; lịch sử đang chờ đồng bộ.'); });
      return receipt;
    } catch (err) {
      if (current === generation.current) {
        const message = humanError(err);
        const code = (err as { code?: unknown } | null)?.code;
        const outcome = err instanceof ReplacedTransactionError ? 'replaced'
          : code === 4001 || code === 'ACTION_REJECTED' ? 'rejected' : 'failed';
        setState({ phase: 'error', message, outcome });
        toast.error(message);
      }
      return null;
    }
    finally { inFlight.current = false; }
  }
  return { state, busy, run, reset: () => { if (!inFlight.current) setState(null); } };
}
