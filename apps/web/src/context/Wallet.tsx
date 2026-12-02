import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { BrowserProvider, Contract, getAddress, type Eip1193Provider, type JsonRpcSigner } from 'ethers';
import { contractAbi, type AppConfig, type WalletSession } from '@nfticket/shared';
import toast from 'react-hot-toast';
import { api, post } from '../lib/api';
import { humanError } from '../lib/errors';

interface InjectedProvider extends Eip1193Provider { on?: (event: string, listener: (...args: unknown[]) => void) => void; removeListener?: (event: string, listener: (...args: unknown[]) => void) => void; }
declare global { interface Window { ethereum?: InjectedProvider; } }
interface WalletState {
  config: AppConfig | null; configError: string | null; address: string | null; chainId: number | null;
  session: WalletSession | null; busy: boolean; revision: number;
  connect: () => Promise<void>; disconnect: () => Promise<void>; switchNetwork: () => Promise<void>;
  ensureSession: () => Promise<WalletSession>; signer: () => Promise<JsonRpcSigner>; contract: () => Promise<Contract>;
  refresh: () => void; retryConfig: () => void;
}
const Context = createContext<WalletState | null>(null);
export function WalletProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null), [configError, setConfigError] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null), [chainId, setChainId] = useState<number | null>(null);
  const [session, setSession] = useState<WalletSession | null>(null), [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0), [configRetry, setConfigRetry] = useState(0);
  const accountRef = useRef<string | null>(null), epoch = useRef(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    const abort = new AbortController();
    void api<AppConfig>('/config', { signal: abort.signal }).then(c => { setConfig(c); setConfigError(null); }).catch(err => { if (!abort.signal.aborted) setConfigError(humanError(err)); });
    return () => abort.abort();
  }, [configRetry]);
  const updateWallet = useCallback(async () => {
    const started = epoch.current;
    const injected = window.ethereum;
    if (!injected) return;
    const [accounts, chain] = await Promise.all([injected.request({ method: 'eth_accounts' }) as Promise<string[]>, injected.request({ method: 'eth_chainId' }) as Promise<string>]);
    if (started !== epoch.current) return;
    const next = sessionStorage.getItem('nfticket-disconnected') ? null : accounts[0] ? getAddress(accounts[0]) : null;
    accountRef.current = next; setAddress(next); setChainId(Number(chain));
  }, []);
  useEffect(() => {
    const injected = window.ethereum;
    if (!injected) return;
    void updateWallet().catch(err => toast.error(humanError(err)));
    const change = () => {
      epoch.current++; setSession(null); refresh();
      void post('/auth/logout').catch(() => undefined);
      void updateWallet().catch(err => toast.error(humanError(err)));
    };
    injected.on?.('accountsChanged', change); injected.on?.('chainChanged', change);
    return () => { injected.removeListener?.('accountsChanged', change); injected.removeListener?.('chainChanged', change); };
  }, [refresh, updateWallet]);
  const signer = useCallback(async () => {
    if (!window.ethereum) throw new Error('Chưa cài MetaMask. Cài tiện ích tại metamask.io rồi tải lại trang.');
    if (!config) throw new Error('Chưa tải được cấu hình Blockchain từ API.');
    const provider = new BrowserProvider(window.ethereum);
    if (Number((await provider.getNetwork()).chainId) !== config.deployment.chainId) throw new Error(`Hãy chuyển ví sang ${config.deployment.name}.`);
    const current = await provider.getSigner();
    if (!accountRef.current || (await current.getAddress()).toLowerCase() !== accountRef.current.toLowerCase()) throw new Error('Tài khoản ví đã thay đổi. Hãy kết nối lại.');
    return current;
  }, [config]);
  const ensureSession = useCallback(async () => {
    const s = await signer();
    const current = (await s.getAddress()).toLowerCase(), startEpoch = epoch.current;
    try {
      const existing = await api<WalletSession>('/auth/me');
      if (existing.address === current && startEpoch === epoch.current) { setSession(existing); return existing; }
    } catch { /* wallet needs a new one-time challenge */ }
    if (startEpoch !== epoch.current) throw new Error('Ví đã thay đổi. Vui lòng xác thực lại.');
    const challenge = await post<{ nonce: string; message: string }>('/auth/nonce', { address: current });
    const signature = await s.signMessage(challenge.message);
    if (startEpoch !== epoch.current) throw new Error('Ví đã thay đổi trong lúc ký. Hãy thử lại.');
    const verified = await post<WalletSession>('/auth/verify', { address: current, nonce: challenge.nonce, signature });
    if (startEpoch !== epoch.current) { await post('/auth/logout'); throw new Error('Ví đã thay đổi. Vui lòng xác thực lại.'); }
    setSession(verified); refresh(); return verified;
  }, [signer, refresh]);
  useEffect(() => {
    if (!address || !config || chainId !== config.deployment.chainId) return;
    let active = true;
    void api<WalletSession>('/auth/me').then(s => { if (active && s.address === address.toLowerCase()) setSession(s); }).catch(() => undefined);
    return () => { active = false; };
  }, [address, chainId, config]);
  async function connect() {
    setBusy(true);
    try {
      if (!window.ethereum) throw new Error('Chưa cài MetaMask. Truy cập metamask.io để cài ví.');
      epoch.current++;
      sessionStorage.removeItem('nfticket-disconnected');
      await window.ethereum.request({ method: 'eth_requestAccounts' });
      await updateWallet();
      toast.success('Đã kết nối ví.');
    } catch (err) { toast.error(humanError(err)); } finally { setBusy(false); }
  }
  async function disconnect() { epoch.current++; sessionStorage.setItem('nfticket-disconnected', '1'); accountRef.current = null; setAddress(null); setSession(null); refresh(); await post('/auth/logout').catch(() => undefined); }
  async function switchNetwork() {
    if (!window.ethereum || !config) return;
    try {
      try { await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: `0x${config.deployment.chainId.toString(16)}` }] }); }
      catch (err) {
        if ((err as { code?: number }).code === 4902 && config.deployment.rpcUrl) {
          await window.ethereum.request({ method: 'wallet_addEthereumChain', params: [{ chainId: `0x${config.deployment.chainId.toString(16)}`, chainName: config.deployment.name, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: [config.deployment.rpcUrl] }] });
        } else throw err;
      }
      await updateWallet();
    } catch (err) { toast.error(humanError(err)); }
  }
  const contract = useCallback(async () => new Contract(config!.deployment.address, contractAbi(config!.deployment.version), await signer()), [config, signer]);
  return <Context.Provider value={{ config, configError, address, chainId, session, busy, revision, connect, disconnect, switchNetwork, ensureSession, signer, contract, refresh, retryConfig: () => setConfigRetry(n => n + 1) }}>{children}</Context.Provider>;
}
export function useWallet() { const value = useContext(Context); if (!value) throw new Error('WalletProvider missing'); return value; }
