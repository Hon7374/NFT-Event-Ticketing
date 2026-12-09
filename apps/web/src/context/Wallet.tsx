import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { BrowserProvider, Contract, getAddress, keccak256, type Eip1193Provider, type JsonRpcSigner } from 'ethers';
import { contractAbi, isIsolatedRpcUrl, type AppConfig, type CheckinEventsPage, type WalletSession } from '@nfticket/shared';
import toast from 'react-hot-toast';
import { api, HttpError, post } from '../lib/api';
import { humanError } from '../lib/errors';
import { useRemote } from '../hooks/useRemote';

interface InjectedProvider extends Eip1193Provider { on?: (event: string, listener: (...args: unknown[]) => void) => void; removeListener?: (event: string, listener: (...args: unknown[]) => void) => void; }
declare global { interface Window { ethereum?: InjectedProvider; } }
interface WalletState {
  config: AppConfig | null; configError: string | null; address: string | null; chainId: number | null;
  session: WalletSession | null; busy: boolean; revision: number;
  checkinEvents: ReturnType<typeof useRemote<CheckinEventsPage>>; canManageEvents: boolean;
  connect: () => Promise<void>; disconnect: () => Promise<void>; switchNetwork: () => Promise<void>;
  ensureSession: () => Promise<WalletSession>; signer: () => Promise<JsonRpcSigner>; contract: () => Promise<Contract>;
  refresh: () => void; retryConfig: () => void;
}
const Context = createContext<WalletState | null>(null);
export function WalletProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null), [configError, setConfigError] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null), [chainId, setChainId] = useState<number | null>(null);
  const [authenticated, setSession] = useState<WalletSession | null>(null), [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0), [configRetry, setConfigRetry] = useState(0);
  const [permissionRevision, setPermissionRevision] = useState(0);
  const accountRef = useRef<string | null>(null), epoch = useRef(0);
  const sessionUpdates = useRef<Promise<unknown>>(Promise.resolve());
  const authAttempt = useRef<{ epoch: number; promise: Promise<WalletSession> } | null>(null);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  const session = chainId === config?.deployment.chainId && authenticated?.address.toLowerCase() === address?.toLowerCase() ? authenticated : null;
  const checkinEvents = useRemote<CheckinEventsPage>(session ? '/events?staff=true&limit=50' : null, `${session?.address}:${config?.deployment.address}`);
  const reloadCheckinEvents = checkinEvents.reload;
  const canManageEvents = Boolean(session?.organizer || (!checkinEvents.error && checkinEvents.data?.managesEvents));
  useEffect(reloadCheckinEvents, [revision, permissionRevision, reloadCheckinEvents]);
  useEffect(() => {
    if (!address || chainId !== config?.deployment.chainId) return;
    const refreshPermissions = () => setPermissionRevision(n => n + 1);
    window.addEventListener('focus', refreshPermissions);
    return () => window.removeEventListener('focus', refreshPermissions);
  }, [address, chainId, config?.deployment.chainId]);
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
      epoch.current++; accountRef.current = null; setSession(null); setAddress(null); setChainId(null); refresh();
      sessionUpdates.current = sessionUpdates.current.then(() => post('/auth/logout')).catch(() => undefined);
      void updateWallet().catch(err => toast.error(humanError(err)));
    };
    injected.on?.('accountsChanged', change); injected.on?.('chainChanged', change);
    return () => { injected.removeListener?.('accountsChanged', change); injected.removeListener?.('chainChanged', change); };
  }, [refresh, updateWallet]);
  const signer = useCallback(async () => {
    if (!window.ethereum) throw new Error('Chưa cài MetaMask. Cài tiện ích tại metamask.io rồi tải lại trang.');
    if (!config) throw new Error('Chưa tải được cấu hình Blockchain từ API.');
    if (config.deployment.chainId !== 31337 || !config.deployment.rpcUrl || !isIsolatedRpcUrl(config.deployment.rpcUrl)) {
      throw new Error('Chỉ hỗ trợ cấu hình NFTicket trên Hardhat Local.');
    }
    const provider = new BrowserProvider(window.ethereum);
    if (Number((await provider.getNetwork()).chainId) !== config.deployment.chainId) throw new Error(`Hãy chuyển ví sang ${config.deployment.name}.`);
    const deployment = config.deployment;
    {
      const [genesis, receipt, code] = await Promise.all([
        provider.getBlock(0), provider.getTransactionReceipt(deployment.transactionHash), provider.getCode(deployment.address),
      ]);
      if (deployment.chainId !== 31337 || !genesis?.hash || genesis.hash !== deployment.genesisHash ||
          receipt?.status !== 1 || receipt.blockHash !== deployment.blockHash ||
          receipt.contractAddress?.toLowerCase() !== deployment.address.toLowerCase() ||
          code === '0x' || (deployment.version === 4 && keccak256(code) !== deployment.runtimeCodeHash)) {
        throw new Error('Ví chưa kết nối đúng deployment NFTicket trên Hardhat Local.');
      }
    }
    const current = await provider.getSigner();
    if (Number(await provider.send('eth_chainId', [])) !== 31337) throw new Error('Ví vừa đổi mạng. Hãy chuyển về Hardhat Local.');
    if (!accountRef.current || (await current.getAddress()).toLowerCase() !== accountRef.current.toLowerCase()) throw new Error('Tài khoản ví đã thay đổi. Hãy kết nối lại.');
    return current;
  }, [config]);
  const ensureSession = useCallback(() => {
    const startEpoch = epoch.current;
    if (authAttempt.current?.epoch === startEpoch) return authAttempt.current.promise;
    const promise = (async () => {
      const s = await signer();
      const current = (await s.getAddress()).toLowerCase();
      await sessionUpdates.current;
      if (startEpoch !== epoch.current) throw new Error('Ví đã thay đổi. Vui lòng xác thực lại.');
      try {
        const existing = await api<WalletSession>('/auth/me');
        if (existing.address === current && startEpoch === epoch.current) { setSession(existing); return existing; }
      } catch { /* wallet needs a new one-time challenge */ }
      if (startEpoch !== epoch.current) throw new Error('Ví đã thay đổi. Vui lòng xác thực lại.');
      const challenge = await post<{ nonce: string; message: string }>('/auth/nonce', { address: current });
      const signature = await s.signMessage(challenge.message);
      if (startEpoch !== epoch.current) throw new Error('Ví đã thay đổi trong lúc ký. Hãy thử lại.');
      const verification = post<WalletSession>('/auth/verify', { address: current, nonce: challenge.nonce, signature });
      // An account change queues its logout after the in-flight cookie update.
      sessionUpdates.current = verification.catch(() => undefined);
      const verified = await verification;
      if (startEpoch !== epoch.current) throw new Error('Ví đã thay đổi. Vui lòng xác thực lại.');
      setSession(verified); refresh(); return verified;
    })();
    authAttempt.current = { epoch: startEpoch, promise };
    const clear = () => { if (authAttempt.current?.promise === promise) authAttempt.current = null; };
    void promise.then(clear, clear);
    return promise;
  }, [signer, refresh]);
  useEffect(() => {
    if (!address || !config || chainId !== config.deployment.chainId) return;
    let active = true;
    const started = epoch.current;
    void sessionUpdates.current.then(() => active ? api<WalletSession>('/auth/me') : null).then(s => {
      if (active && started === epoch.current) setSession(s?.address === address.toLowerCase() ? s : null);
    }).catch(err => {
      if (active && started === epoch.current && err instanceof HttpError && err.status === 401) setSession(null);
    });
    return () => { active = false; };
  }, [address, chainId, config, revision, permissionRevision]);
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
  async function disconnect() {
    epoch.current++; sessionStorage.setItem('nfticket-disconnected', '1'); accountRef.current = null; setAddress(null); setSession(null); refresh();
    sessionUpdates.current = sessionUpdates.current.then(() => post('/auth/logout')).catch(() => undefined);
    await sessionUpdates.current;
  }
  async function switchNetwork() {
    if (!window.ethereum || !config) return;
    try {
      if (config.deployment.chainId !== 31337 || !config.deployment.rpcUrl || !isIsolatedRpcUrl(config.deployment.rpcUrl)) {
        throw new Error('Chỉ hỗ trợ chuyển sang Hardhat Local.');
      }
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
  return <Context.Provider value={{ config, configError, address, chainId, session, busy, revision, checkinEvents, canManageEvents, connect, disconnect, switchNetwork, ensureSession, signer, contract, refresh, retryConfig: () => setConfigRetry(n => n + 1) }}>{children}</Context.Provider>;
}
export function useWallet() { const value = useContext(Context); if (!value) throw new Error('WalletProvider missing'); return value; }
