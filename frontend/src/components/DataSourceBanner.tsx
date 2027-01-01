import React from 'react';
import { AlertTriangle, Radio } from 'lucide-react';

interface DataSourceBannerProps {
  isFallback: boolean;
  mode: 'SIMULATION' | 'REAL_TEST' | string;
  loading?: boolean;
}

/**
 * Surfaces whether the active view is backed by live FastAPI responses or
 * offline synthetic fallback data, while keeping REAL_TEST vs SIMULATION explicit.
 */
export const DataSourceBanner: React.FC<DataSourceBannerProps> = ({
  isFallback,
  mode,
  loading = false,
}) => {
  if (loading) return null;

  if (isFallback) {
    return (
      <div
        data-testid="demo-fallback-banner"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#FDF8EC] border border-[#D99A00]/30 text-[#926100] text-xs font-semibold shadow-2xs"
      >
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#D99A00] shrink-0" />
          <span>
            <strong>DEMO / FALLBACK DATA:</strong> Backend API unreachable or returned empty fallback. Showing synthetic demo data, not live PostgreSQL records.
          </span>
        </div>
        <span className="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-white/80 border border-[#D99A00]/30 text-[#926100] self-start sm:self-auto">
          MODE: {mode}
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="live-api-badge"
      className="flex items-center justify-between gap-2 px-4 py-2 rounded-xl bg-white border border-[#E5EAF1] text-xs text-[#53627A] shadow-2xs"
    >
      <div className="flex items-center gap-2">
        <Radio className="w-3.5 h-3.5 text-[#16A36A] shrink-0" />
        <span>
          <strong className="text-[#0B1F3A]">LIVE API CONNECTED:</strong> Telemetry sourced from FastAPI <code className="font-mono text-[11px]">/api/v1</code>
        </span>
      </div>
      <span
        className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border ${
          mode === 'REAL_TEST'
            ? 'bg-[#E6F4ED] text-[#16A36A] border-[#16A36A]/30'
            : 'bg-[#EEF4FF] text-[#2454D6] border-[#2F5BFF]/20'
        }`}
      >
        {mode === 'REAL_TEST' ? 'REAL_TEST (Sandbox)' : 'SIMULATION'}
      </span>
    </div>
  );
};

export default DataSourceBanner;
