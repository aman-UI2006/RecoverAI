import React, { useState } from 'react';
import {
  AlertCircle,
  Stethoscope,
  Brain,
  Shield,
  ShieldCheck,
  PlayCircle,
  CheckCircle2,
  XCircle,
  UserCheck,
  Award,
  BarChart,
  Lock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface LifecycleStepperProps {
  currentStatus: string;
}

interface StepDefinition {
  key: string;
  label: string;
  description: string;
  icon: React.ElementType;
}

interface BeatDefinition {
  key: string;
  label: string;
  subtitle: string;
}

const FOUR_BEATS: BeatDefinition[] = [
  { key: 'CAUGHT', label: 'Caught', subtitle: 'Failure detected & root cause diagnosed' },
  { key: 'PLANNED', label: 'Planned', subtitle: 'ENRV ranked, capability & policy checked' },
  { key: 'IN_MOTION', label: 'In Motion', subtitle: 'Recovery intervention dispatched & awaiting settlement' },
  { key: 'SETTLED', label: 'Settled', subtitle: 'Verified outcome, attributed & audit-chained' },
];

const LIFECYCLE_STEPS: StepDefinition[] = [
  { key: 'DETECT', label: '1. Detect', description: 'Failure Ingested', icon: AlertCircle },
  { key: 'DIAGNOSE', label: '2. Diagnose', description: 'Root Cause Classified', icon: Stethoscope },
  { key: 'DECIDE', label: '3. Decide', description: 'AI Strategy & ENRV', icon: Brain },
  { key: 'CAPABILITY', label: '4. Capability', description: 'Mode Boundary Check', icon: Shield },
  { key: 'POLICY', label: '5. Policy', description: 'Guardrails & Caps', icon: ShieldCheck },
  { key: 'EXECUTE', label: '6. Execute', description: 'Action Dispatched', icon: PlayCircle },
  { key: 'VERIFY', label: '7. Verify', description: 'Webhook Verification', icon: CheckCircle2 },
  { key: 'ATTRIBUTE', label: '8. Attribute', description: 'Direct Reference Match', icon: Award },
  { key: 'MEASURE', label: '9. Measure', description: 'Incremental Value', icon: BarChart },
  { key: 'AUDIT', label: '10. Audit', description: 'SHA-256 Hash Chain', icon: Lock },
];

const STATUS_ORDER: Record<string, number> = {
  AT_RISK: 1,
  DETECTED: 1,
  DIAGNOSED: 2,
  INTERVENTION_SELECTED: 3,
  POLICY_CHECK: 5,
  APPROVED: 5,
  ESCALATED: 5,
  MANUAL_REVIEW: 5,
  EXECUTING: 6,
  UNKNOWN: 7,
  RECONCILIATION_REQUIRED: 7,
  RECOVERED: 10,
  FAILED: 10,
  STOPPED: 10,
  EXPIRED: 10,
};

const BEAT_ORDER: Record<string, number> = {
  AT_RISK: 1,
  DETECTED: 1,
  DIAGNOSED: 1,
  INTERVENTION_SELECTED: 2,
  POLICY_CHECK: 2,
  APPROVED: 2,
  ESCALATED: 2,
  MANUAL_REVIEW: 2,
  EXECUTING: 3,
  UNKNOWN: 3,
  RECONCILIATION_REQUIRED: 3,
  RECOVERED: 4,
  FAILED: 4,
  STOPPED: 4,
  EXPIRED: 4,
};

export const LifecycleStepper: React.FC<LifecycleStepperProps> = ({ currentStatus }) => {
  const [showDetailedTimeline, setShowDetailedTimeline] = useState(false);

  const normalizedStatus = currentStatus?.toUpperCase() || 'AT_RISK';
  const currentBeatNum = BEAT_ORDER[normalizedStatus] || 1;
  const currentStepNum = STATUS_ORDER[normalizedStatus] || 1;
  const isFailedTerminal = ['FAILED', 'STOPPED', 'EXPIRED'].includes(normalizedStatus);
  const isEscalated = ['ESCALATED', 'MANUAL_REVIEW'].includes(normalizedStatus);

  return (
    <div className="w-full space-y-4 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#5E6B7E]">
        <span className="uppercase tracking-wider font-bold text-[11px] text-[#0B1F44]">
          End-to-End Recovery Flow
        </span>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-[#5E6B7E] font-bold">
            Current Status: {currentStatus}
          </span>
          <button
            type="button"
            onClick={() => setShowDetailedTimeline((v) => !v)}
            data-testid="toggle-10-stage-timeline"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F8FAFD] hover:bg-[#EEF4FF] text-[#2454D6] border border-[#E5EAF1] text-[11px] font-bold cursor-pointer transition-colors"
          >
            <span>{showDetailedTimeline ? 'Hide 10-Stage Timeline' : 'Show 10-Stage Timeline'}</span>
            {showDetailedTimeline ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Default Plain-Language 4-Beat Flow: Caught -> Planned -> In Motion -> Settled */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" data-testid="four-beat-flow">
        {FOUR_BEATS.map((beat, idx) => {
          const beatNum = idx + 1;
          const isCompleted =
            currentBeatNum > beatNum || (currentBeatNum === 4 && beatNum === 4 && normalizedStatus === 'RECOVERED');
          const isCurrent = currentBeatNum === beatNum && !(beatNum === 4 && isCompleted);

          let cardClass = 'bg-white text-[#5E6B7E] border-[#D9E1EC]';
          let titleClass = 'text-[#0B1F3A]';
          if (isCompleted) {
            cardClass = 'bg-[#E6F4ED] text-[#16A36A] border-[#16A36A]/30';
            titleClass = 'text-[#0D633F]';
          } else if (isCurrent) {
            if (isFailedTerminal) {
              cardClass = 'bg-[#FDF2F4] text-[#D6455D] border-[#D6455D]/40 shadow-xs';
              titleClass = 'text-[#D6455D]';
            } else if (isEscalated) {
              cardClass = 'bg-[#FDF8EC] text-[#D99A00] border-[#D99A00]/40 shadow-xs';
              titleClass = 'text-[#926100]';
            } else {
              cardClass = 'bg-[#EEF6FF] text-[#2F66F5] border-[#2F66F5]/40 shadow-xs';
              titleClass = 'text-[#1D4ED8]';
            }
          }

          return (
            <div key={beat.key} className={`p-3.5 rounded-xl border transition-all ${cardClass}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wide">{beatNum}. {beat.label}</span>
                {isCompleted ? (
                  <CheckCircle2 className="w-4 h-4 text-[#16A36A]" />
                ) : isCurrent ? (
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-white/80">ACTIVE</span>
                ) : null}
              </div>
              <p className={`text-[11px] mt-1 font-medium ${titleClass}`}>{beat.subtitle}</p>
            </div>
          );
        })}
      </div>

      {/* Expandable 10-Stage Technical Timeline */}
      {showDetailedTimeline && (
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 pt-2 border-t border-[#E5EAF1]" data-testid="ten-stage-timeline">
          {LIFECYCLE_STEPS.map((step, idx) => {
            const stepNum = idx + 1;
            const isCompleted =
              currentStepNum > stepNum || (currentStepNum === 10 && stepNum === 10 && normalizedStatus === 'RECOVERED');
            const isCurrent = currentStepNum === stepNum && !(stepNum === 10 && isCompleted);

            let IconComponent = step.icon;
            let badgeColor = 'bg-white text-[#5E6B7E] border-[#D9E1EC]';
            let textColor = 'text-[#5E6B7E]';
            let iconColor = 'text-[#5E6B7E]';
            let iconBg = 'bg-[#F8FAFD] border-[#D9E1EC]';

            if (isCompleted) {
              badgeColor = 'bg-[#E6F4ED] text-[#16A36A] border-[#16A36A]/30';
              textColor = 'text-[#16A36A]';
              iconColor = 'text-[#16A36A]';
              iconBg = 'bg-white border-[#16A36A]/20';
            } else if (isCurrent) {
              if (isFailedTerminal) {
                badgeColor = 'bg-[#FDF2F4] text-[#D6455D] border-[#111827] shadow-sm pulse-node';
                textColor = 'text-[#D6455D]';
                iconColor = 'text-[#D6455D]';
                iconBg = 'bg-white border-[#D6455D]/20';
                IconComponent = XCircle;
              } else if (isEscalated) {
                badgeColor = 'bg-[#FDF8EC] text-[#D99A00] border-[#111827] shadow-sm pulse-node';
                textColor = 'text-[#D99A00]';
                iconColor = 'text-[#D99A00]';
                iconBg = 'bg-white border-[#D99A00]/20';
                IconComponent = UserCheck;
              } else {
                badgeColor = 'bg-[#EEF6FF] text-[#2F66F5] border-[#111827] shadow-md pulse-node';
                textColor = 'text-[#2F66F5]';
                iconColor = 'text-[#2F66F5]';
                iconBg = 'bg-white border-[#2F66F5]/30';
              }
            }

            return (
              <div
                key={step.key}
                className={`flex flex-col items-center text-center p-2.5 rounded-xl border transition-all duration-200 ${badgeColor}`}
              >
                <div className={`p-1.5 rounded-lg mb-1.5 border ${iconBg}`}>
                  <IconComponent className={`w-3.5 h-3.5 ${iconColor} ${isCurrent ? 'animate-pulse' : ''}`} />
                </div>
                <div className={`text-[10px] font-bold ${textColor}`}>{step.label}</div>
                <div className="text-[9px] font-semibold text-[#5E6B7E] mt-0.5 leading-tight">{step.description}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
