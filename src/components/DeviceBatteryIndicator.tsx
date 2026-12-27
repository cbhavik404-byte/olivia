import React, { useEffect, useState } from "react";
import { Battery, BatteryCharging } from "lucide-react";
import { batteryService, BatteryStatus } from "../services/batteryService";

interface DeviceBatteryIndicatorProps {
  onAskComment?: (comment: string) => void;
}

export const DeviceBatteryIndicator: React.FC<DeviceBatteryIndicatorProps> = ({ onAskComment }) => {
  const [status, setStatus] = useState<BatteryStatus>(() => batteryService.getStatus());

  useEffect(() => {
    batteryService.init().catch(() => {});
    const unsub = batteryService.subscribe((next) => setStatus(next));
    return () => unsub();
  }, []);

  const isLow = status.level <= 20 && !status.charging;
  const colorClass = status.charging
    ? "text-emerald-300 border-emerald-500/40 bg-emerald-500/10"
    : isLow
    ? "text-rose-300 border-rose-500/40 bg-rose-500/10"
    : "text-amber-300 border-amber-500/30 bg-white/5";

  return (
    <button
      onClick={() => onAskComment?.(batteryService.getComment())}
      className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-mono font-bold transition-all hover:scale-105 cursor-pointer ${colorClass}`}
      title="Check device battery status"
    >
      {status.charging ? <BatteryCharging size={14} /> : <Battery size={14} />}
      <span>{Math.round(status.level)}%</span>
    </button>
  );
};
