import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, ShieldCheck, XCircle } from 'lucide-react';
import { UI } from '../lib/i18n';
import type { Lang, ValidationReport } from '../types/atlas';

interface ChapterQAProps {
  lang: Lang;
  report: ValidationReport;
}

export function ChapterQA({ lang, report }: ChapterQAProps) {
  const [showRaw, setShowRaw] = useState(false);

  return (
    <div className="space-y-3">
      <p className="text-[11.5px] leading-relaxed text-slate-400">{UI.qaIntro[lang]}</p>

      <div
        className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
          report.status === 'PASS'
            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
            : 'border-rose-500/40 bg-rose-500/10 text-rose-100'
        }`}
      >
        <div className="flex items-center gap-2.5">
          {report.status === 'PASS' ? (
            <ShieldCheck size={24} className="shrink-0 text-emerald-400" />
          ) : (
            <XCircle size={24} className="shrink-0 text-rose-400" />
          )}
          <div>
            <div className="text-xs font-bold">{UI.qaPassedLabel[lang]}</div>
            <div className="font-mono-data text-[10px] text-emerald-300/80">
              {report.crs} · {report.passed_checks}/{report.total_checks} · {report.routing_source}
            </div>
          </div>
        </div>
        <span className="rounded-full bg-emerald-400 px-2 py-0.5 font-mono-data text-[10px] font-bold text-[#020617]">
          {report.status}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        <div className="rounded-lg border border-slate-800 bg-slate-900/75 px-2 py-1.5 text-center">
          <div className="font-mono-data text-sm font-bold text-slate-100">{report.feature_counts.circuits}</div>
          <div className="text-[9px] uppercase text-slate-400">Circuits</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/75 px-2 py-1.5 text-center">
          <div className="font-mono-data text-sm font-bold text-slate-100">{report.feature_counts.pois}</div>
          <div className="text-[9px] uppercase text-slate-400">POI</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/75 px-2 py-1.5 text-center">
          <div className="font-mono-data text-sm font-bold text-slate-100">{report.feature_counts.routing_edges}</div>
          <div className="text-[9px] uppercase text-slate-400">{lang === 'fr' ? 'Seg.' : 'Edges'}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/75 px-2 py-1.5 text-center">
          <div className="font-mono-data text-sm font-bold text-cyan-300">{Math.round(report.total_network_km)}</div>
          <div className="text-[9px] uppercase text-slate-400">km</div>
        </div>
      </div>

      <ul className="space-y-1.5">
        {report.checks.map((check) => {
          const ok = check.status === 'PASS';
          return (
            <li
              key={check.id}
              className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  {ok ? (
                    <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle size={14} className="mt-0.5 shrink-0 text-rose-400" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-100">
                      {lang === 'fr' ? check.label_fr : check.label_en}
                    </div>
                    <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
                      {lang === 'fr' ? check.details_fr : check.details_en}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono-data text-[9px] font-bold ${
                    ok ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {check.status}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={() => setShowRaw((s) => !s)}
        className="inline-flex items-center gap-1 font-mono-data text-[10.5px] font-semibold text-cyan-300 hover:text-cyan-200"
      >
        {showRaw ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        {showRaw ? UI.qaHideRaw[lang] : UI.qaInspectRaw[lang]}
      </button>

      {showRaw && (
        <pre className="dark-scroll max-h-48 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-2.5 font-mono-data text-[9.5px] text-emerald-200">
          {JSON.stringify(report, null, 2)}
        </pre>
      )}
    </div>
  );
}
