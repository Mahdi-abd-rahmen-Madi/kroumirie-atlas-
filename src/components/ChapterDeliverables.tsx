import { useState } from 'react';
import { Download, FileCode2, FileJson2, Terminal } from 'lucide-react';
import { downloadJsonFile } from '../lib/geo';
import { UI } from '../lib/i18n';
import type { AtlasData, Lang } from '../types/atlas';

interface ChapterDeliverablesProps {
  lang: Lang;
  data: AtlasData;
}

export function ChapterDeliverables({ lang, data }: ChapterDeliverablesProps) {
  const [schemaTab, setSchemaTab] = useState<'circuits' | 'pois'>('circuits');

  const downloads = [
    { name: 'circuits.geojson', payload: data.circuits, badge: 'GeoJSON' },
    { name: 'pois.geojson', payload: data.pois, badge: 'GeoJSON' },
    { name: 'routing_network.geojson', payload: data.network, badge: 'GeoJSON' },
    { name: 'metadata.json', payload: data.metadata, badge: 'ISO 19115' },
    { name: 'validation_report.json', payload: data.validation, badge: 'QA JSON' },
  ];

  const attrs = data.metadata.attribute_dictionary[schemaTab] ?? [];

  return (
    <div className="space-y-3">
      <p className="text-[11.5px] leading-relaxed text-slate-400">{UI.deliverablesIntro[lang]}</p>

      <div className="space-y-1.5">
        {downloads.map((item) => (
          <div
            key={item.name}
            className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/75 px-2.5 py-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <FileJson2 size={14} className="shrink-0 text-cyan-400" />
              <span className="truncate font-mono-data text-[11px] font-semibold text-slate-100">
                {item.name}
              </span>
              <span className="hidden shrink-0 whitespace-nowrap rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono-data text-[8.5px] text-slate-400 sm:inline">
                {item.badge}
              </span>
            </div>
            <button
              type="button"
              onClick={() => downloadJsonFile(item.name, item.payload)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-1 text-[10px] font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              <Download size={11} />
              {UI.downloadBtn[lang]}
            </button>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950/75">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-2.5 py-2">
          <span className="flex items-center gap-1.5 font-mono-data text-[10px] font-bold text-slate-200">
            <FileCode2 size={12} className="text-emerald-400" />
            {UI.schemaTitle[lang]}
          </span>
          <div className="flex rounded bg-slate-950 p-0.5">
            {(['circuits', 'pois'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setSchemaTab(tab)}
                className={`rounded px-2 py-0.5 font-mono-data text-[9.5px] font-semibold transition ${
                  schemaTab === tab ? 'bg-slate-800 text-cyan-300' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[10px]">
            <tbody className="divide-y divide-slate-800/80">
              {attrs.map((a) => (
                <tr key={a.field}>
                  <td className="px-2.5 py-1.5 align-top font-mono-data font-semibold text-slate-100">
                    {a.field}
                  </td>
                  <td className="px-1.5 py-1.5 align-top font-mono-data text-amber-300">
                    {a.type}
                  </td>
                  <td className="px-2.5 py-1.5 align-top text-slate-400">
                    {lang === 'fr' ? a.description_fr : a.description_en}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-2.5">
        <div className="flex items-center gap-1.5 font-mono-data text-[10px] font-bold text-amber-300">
          <Terminal size={12} />
          {UI.rScriptTitle[lang]}
        </div>
        <p className="mt-1 text-[10.5px] leading-snug text-slate-400">{UI.rScriptDesc[lang]}</p>
        <div className="mt-2 rounded bg-black/50 px-2.5 py-1.5 font-mono-data text-[10px] text-emerald-300">
          Rscript scripts/kroumirie_routing_osrm.R
        </div>
      </div>
    </div>
  );
}
