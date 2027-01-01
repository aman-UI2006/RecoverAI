import React, { useEffect, useState } from 'react';
import {
  Settings,
  Server,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Key,
  Building2,
  Activity,
} from 'lucide-react';
import { api, checkBackendHealth, currentApiState } from '../services/api';

interface IdentityInfo {
  user_id: string;
  merchant_id?: string | null;
  role: string;
  auth_type: string;
}

export const SettingsPage: React.FC = () => {
  const [healthStatus, setHealthStatus] = useState<'online' | 'offline' | 'checking'>('checking');
  const [dbConnected, setDbConnected] = useState<boolean | null>(null);
  const [environment, setEnvironment] = useState<string>('unknown');
  const [identity, setIdentity] = useState<IdentityInfo | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [mode, setMode] = useState<'SIMULATION' | 'REAL_TEST'>(currentApiState.mode);
  const [merchantId, setMerchantId] = useState<string>(currentApiState.merchantId);

  const loadDiagnostics = async () => {
    setHealthStatus('checking');
    setIdentityError(null);
    const health: any = await checkBackendHealth();
    if (health?.status === 'ok') {
      setHealthStatus('online');
      setDbConnected(Boolean(health.database_connected));
      setEnvironment(health.environment || 'development');
    } else {
      setHealthStatus('offline');
      setDbConnected(false);
    }

    try {
      const meRes = await api.get<IdentityInfo>('/api/v1/auth/me');
      setIdentity(meRes.data);
    } catch (err: any) {
      setIdentity(null);
      setIdentityError(err?.response?.data?.detail || err?.message || 'Unable to verify session identity');
    }
  };

  useEffect(() => {
    loadDiagnostics();
    const handleStateChange = () => {
      setMode(currentApiState.mode);
      setMerchantId(currentApiState.merchantId);
    };
    window.addEventListener('apiStateChanged', handleStateChange);
    return () => window.removeEventListener('apiStateChanged', handleStateChange);
  }, []);

  const handleModeToggle = () => {
    const nextMode = mode === 'SIMULATION' ? 'REAL_TEST' : 'SIMULATION';
    currentApiState.mode = nextMode;
    setMode(nextMode);
    if (nextMode === 'REAL_TEST' && currentApiState.merchantId !== 'm_real_2f9b3a') {
      currentApiState.merchantId = 'm_real_2f9b3a';
      setMerchantId('m_real_2f9b3a');
    } else if (nextMode === 'SIMULATION' && currentApiState.merchantId === 'm_real_2f9b3a') {
      currentApiState.merchantId = '';
      setMerchantId('');
    }
    window.dispatchEvent(new CustomEvent('apiStateChanged'));
  };

  const handleMerchantChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value;
    currentApiState.merchantId = next;
    setMerchantId(next);
    window.dispatchEvent(new CustomEvent('apiStateChanged'));
  };

  return (
    <div className="space-y-6 font-sans" data-testid="settings-page">
      {/* Header */}
      <div className="bg-white border border-[#E5EAF1] rounded-xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-[#EEF4FF] border border-[#2F5BFF]/20 rounded-lg text-[#2F5BFF]">
            <Settings className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F3A] tracking-tight">Workspace Settings &amp; Session</h1>
            <p className="text-xs text-[#53627A] mt-0.5">
              Execution boundary controls (`REAL_TEST` vs. `SIMULATION`), active merchant scope, and live API diagnostics
            </p>
          </div>
        </div>

        <button
          onClick={loadDiagnostics}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white hover:bg-[#F8FAFD] text-[#0B1F3A] text-xs font-bold border border-[#E5EAF1] shadow-sm cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${healthStatus === 'checking' ? 'animate-spin' : ''}`} />
          <span>Test Backend Connection</span>
        </button>
      </div>

      {/* Mode & Tenant Control */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E5EAF1] rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-[#E5EAF1] pb-3">
            <Activity className="w-4 h-4 text-[#2F5BFF]" />
            <h2 className="text-sm font-bold text-[#0B1F3A]">Execution Mode Boundary</h2>
          </div>

          <div className="flex items-center justify-between p-4 rounded-lg bg-[#F8FAFD] border border-[#E5EAF1]">
            <div>
              <div className="text-xs font-bold text-[#0B1F3A]">Active Mode</div>
              <div className="text-[11px] text-[#53627A] mt-0.5">
                {mode === 'REAL_TEST'
                  ? 'Razorpay Test Mode Payment Links only (no real-money movement)'
                  : 'Synthetic evaluation engine & simulation action catalog'}
              </div>
            </div>
            <button
              onClick={handleModeToggle}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                mode === 'REAL_TEST'
                  ? 'bg-[#E6F4ED] text-[#16A36A] border-[#16A36A]/30'
                  : 'bg-[#EEF4FF] text-[#2454D6] border-[#2F5BFF]/30'
              }`}
            >
              {mode}
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#7A8799]" />
              <span>Active Merchant Context (`X-Merchant-ID`)</span>
            </label>
            <select
              value={merchantId}
              onChange={handleMerchantChange}
              className="w-full px-3 py-2 rounded-lg bg-white border border-[#E5EAF1] text-xs font-bold text-[#0B1F3A]"
            >
              <option value="">All Simulation Merchants (Global Dataset)</option>
              <option value="m54_simulation_3d0201">Merchant Simulation (m54_simulation_3d0201)</option>
              <option value="m_alpha_123">Merchant Alpha (m_alpha_123)</option>
              <option value="m_real_2f9b3a">Merchant REAL_TEST (m_real_2f9b3a)</option>
              <option value="m_beta_456">Merchant Beta (m_beta_456)</option>
              <option value="m_gamma_789">Merchant Gamma (m_gamma_789)</option>
            </select>
          </div>
        </div>

        {/* Backend Health & Session Identity */}
        <div className="bg-white border border-[#E5EAF1] rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-[#E5EAF1] pb-3">
            <Server className="w-4 h-4 text-[#16A36A]" />
            <h2 className="text-sm font-bold text-[#0B1F3A]">Backend Health &amp; Authenticated Session</h2>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#F8FAFD] border border-[#E5EAF1]">
              <span className="text-[10px] font-bold text-[#7A8799] uppercase block">API Status</span>
              <span className={`font-bold flex items-center gap-1.5 mt-1 ${healthStatus === 'online' ? 'text-[#16A36A]' : 'text-[#D6455D]'}`}>
                {healthStatus === 'online' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                {healthStatus.toUpperCase()}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-[#F8FAFD] border border-[#E5EAF1]">
              <span className="text-[10px] font-bold text-[#7A8799] uppercase block">Database</span>
              <span className="font-mono font-bold text-[#0B1F3A] mt-1 block">
                {dbConnected === null ? 'CHECKING' : dbConnected ? `CONNECTED (${environment})` : 'DISCONNECTED'}
              </span>
            </div>
          </div>

          {identity ? (
            <div className="p-3.5 rounded-lg bg-[#E6F4ED] border border-[#16A36A]/20 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-[#0D633F]">
                <ShieldCheck className="w-4 h-4" />
                <span>Authenticated via {identity.auth_type.toUpperCase()}</span>
              </div>
              <div className="font-mono text-[11px] text-[#0B1F3A]">
                User: <strong>{identity.user_id}</strong> • Role: <strong>{identity.role}</strong> • Scope: <strong>{identity.merchant_id || 'GLOBAL'}</strong>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-lg bg-[#FDF8EC] border border-[#D99A00]/20 text-xs text-[#926100] flex items-center gap-2">
              <Key className="w-4 h-4 shrink-0" />
              <span>{identityError || 'Session identity unavailable while backend is offline.'}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SettingsPage;
