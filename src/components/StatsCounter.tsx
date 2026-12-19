import React, { useEffect, useState } from 'react';
import { Users, FileCheck2 } from 'lucide-react';
import {
  SiteStats,
  getLocalStats,
  incrementVisitor,
  subscribeToStats,
} from '../services/counterService';

export const StatsCounter: React.FC = () => {
  const [stats, setStats] = useState<SiteStats>(() => getLocalStats());

  useEffect(() => {
    const unsubscribe = subscribeToStats(setStats);
    incrementVisitor().then(setStats);
    return unsubscribe;
  }, []);

  return (
    <div className="w-full max-w-3xl mx-auto mt-8 sm:mt-10">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        {/* Total Visitors */}
        <div className="flex items-center space-x-3.5 px-4 py-3.5 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl shadow-lg">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center flex-shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Total Visitors
            </div>
            <div className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums">
              {stats.visitors.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Total Documents Converted / Merged / Signed */}
        <div className="flex items-center space-x-3.5 px-4 py-3.5 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl shadow-lg">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center flex-shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 truncate">
              Documents Converted / Merged / Signed
            </div>
            <div className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums">
              {stats.documents.toLocaleString()}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
