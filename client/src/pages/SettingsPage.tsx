import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Settings2, Save, Clock3, Timer, Scissors, CalendarDays, Receipt, Building2, History,
  RotateCcw, Info, Plus, Trash2, Lock,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { AppSettings, SettingHistoryItem, SettingMeta } from '../lib/types';
import { formatDateTime, formatRupiah } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, Skeleton, Textarea } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { PTKP_LIST } from '../lib/ptkp';

const GROUPS: { key: SettingMeta['group']; title: string; desc: string; icon: typeof Clock3; tone: string }[] = [
  { key: 'absensi', title: 'Jam Kerja & Absensi', desc: 'Menentukan perhitungan keterlambatan dan acuan lembur', icon: Clock3, tone: 'text-sky-600 bg-sky-50' },
  { key: 'lembur', title: 'Perhitungan Lembur', desc: 'Rumus upah lembur per jam dari gaji pokok', icon: Timer, tone: 'text-violet-600 bg-violet-50' },
  { key: 'potongan', title: 'Potongan Keterlambatan & Alpha', desc: 'Denda keterlambatan dan potongan ketidakhadiran', icon: Scissors, tone: 'text-red-600 bg-red-50' },
  { key: 'cuti', title: 'Kuota Cuti', desc: 'Kebijakan cuti tahunan karyawan', icon: CalendarDays, tone: 'text-amber-600 bg-amber-50' },
  { key: 'pph21', title: 'Perhitungan PPh 21', desc: 'Biaya jabatan dan tarif pajak progresif (UU HPP)', icon: Receipt, tone: 'text-brand-700 bg-brand-50' },
  { key: 'perusahaan', title: 'Data Perusahaan & Penandatangan', desc: 'Tampil pada header slip gaji, laporan, dan PDF', icon: Building2, tone: 'text-ink-600 bg-ink-100' },
];

export default function SettingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [meta, setMeta] = useState<SettingMeta[]>([]);
  const [history, setHistory] = useState<SettingHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeGroup, setActiveGroup] = useState<SettingMeta['group']>('absensi');
  const [draft, setDraft] = useState<Record<string, string | number | number[]>>({});
  const [brackets, setBrackets] = useState<{ limit: string; rate: string }[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, h] = await Promise.all([
        api<{ settings: AppSettings; meta: SettingMeta[] }>('/settings'),
        api<{ items: SettingHistoryItem[] }>('/settings/history'),
      ]);
      setSettings(s.settings);
      setMeta(s.meta);
      setHistory(h.items);
      const d: Record<string, string | number | number[]> = {};
      for (const m of s.meta) d[m.key] = s.settings[m.key] as string | number | number[];
      setDraft(d);
      const b = s.settings.pphTariffBrackets.map((limit, i) => ({ limit: String(limit), rate: String((s.settings.pphRates[i] ?? 0) * 100) }));
      setBrackets(b);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const dirty = useMemo(() => {
    if (!settings) return false;
    const keys = Object.keys(draft) as (keyof AppSettings)[];
    for (const k of keys) {
      const m = meta.find((x) => x.key === k);
      if (m?.unit === 'json') continue;
      if (String(draft[k]) !== String(settings[k])) return true;
    }
    // cek brackets
    if (brackets.length) {
      const limits = brackets.map((b) => Number(b.limit));
      const rates = brackets.map((b) => Number(b.rate) / 100);
      if (JSON.stringify(limits) !== JSON.stringify(settings.pphTariffBrackets)) return true;
      if (JSON.stringify(rates) !== JSON.stringify(settings.pphRates)) return true;
    }
    return false;
  }, [draft, settings, meta, brackets]);

  function setValue(key: string, value: string | number) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {};
      for (const m of meta) {
        const val = draft[m.key];
        if (m.unit === 'json') continue;
        if (m.unit === 'number' || m.unit === 'money' || m.unit === 'percent') {
          payload[m.key] = Number(val);
        } else {
          payload[m.key] = String(val ?? '');
        }
      }
      payload.pphTariffBrackets = brackets.map((b) => Number(b.limit));
      payload.pphRates = brackets.map((b) => Number(b.rate) / 100);
      const res = await api<{ settings: AppSettings }>('/settings', { method: 'PUT', body: payload });
      setSettings(res.settings);
      const h = await api<{ items: SettingHistoryItem[] }>('/settings/history');
      setHistory(h.items);
      toast.success('Pengaturan berhasil disimpan');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function resetDraft() {
    if (!settings) return;
    const d: Record<string, string | number | number[]> = {};
    for (const m of meta) d[m.key] = settings[m.key] as string | number | number[];
    setDraft(d);
    setBrackets(settings.pphTariffBrackets.map((limit, i) => ({ limit: String(limit), rate: String((settings.pphRates[i] ?? 0) * 100) })));
    toast.info('Perubahan dibatalkan');
  }

  if (loading || !settings) return <Skeleton className="h-96" />;

  const groupMeta = meta.filter((m) => m.group === activeGroup);
  const active = GROUPS.find((g) => g.key === activeGroup)!;

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Pengaturan Sistem"
        description="Atur aturan perhitungan penggajian, pajak, dan data perusahaan. Perubahan pada aturan hanya berlaku untuk perhitungan atau draft penggajian berikutnya."
        icon={<Settings2 size={20} />}
        actions={
          <>
            {!isAdmin && (
              <Badge tone="warning" className="h-9 px-3 text-xs">
                <Lock size={13} /> Hanya admin yang dapat mengubah pengaturan
              </Badge>
            )}
            {isAdmin && (
              <>
                <Button variant="outline" icon={<RotateCcw size={15} />} onClick={resetDraft} disabled={!dirty || saving}>Batalkan Perubahan</Button>
                <Button icon={<Save size={16} />} loading={saving} disabled={!dirty} onClick={() => void save()}>Simpan Pengaturan</Button>
              </>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        {/* Menu grup */}
        <div className="space-y-1.5">
          {GROUPS.map((g) => (
            <button
              key={g.key}
              onClick={() => setActiveGroup(g.key)}
              className={`flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition ${activeGroup === g.key ? 'bg-white shadow-card ring-1 ring-brand-200' : 'hover:bg-white/70'}`}
            >
              <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${g.tone}`}><g.icon size={16} /></div>
              <div>
                <div className={`text-[13px] font-bold ${activeGroup === g.key ? 'text-brand-700' : 'text-ink-700'}`}>{g.title}</div>
                <div className="text-[11px] leading-snug text-ink-400">{g.desc}</div>
              </div>
            </button>
          ))}
        </div>

        {/* Form */}
        <div className="space-y-4">
          <Card>
            <div className="mb-4 flex items-center gap-3">
              <div className={`grid h-10 w-10 place-items-center rounded-xl ${active.tone}`}><active.icon size={19} /></div>
              <div>
                <h3 className="text-sm font-bold text-ink-900">{active.title}</h3>
                <p className="text-xs text-ink-500">{active.desc}</p>
              </div>
            </div>

            {activeGroup !== 'pph21' && (
              <div className="grid gap-4 sm:grid-cols-2">
                {groupMeta.map((m) => {
                  const value = draft[m.key];
                  return (
                    <Field key={m.key} label={m.label} hint={m.hint} className={m.unit === 'text' && m.key === 'companyAddress' ? 'sm:col-span-2' : undefined}>
                      {m.unit === 'time' ? (
                        <Input type="time" value={String(value ?? '')} onChange={(e) => setValue(m.key, e.target.value)} disabled={!isAdmin} />
                      ) : m.unit === 'money' ? (
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">Rp</span>
                          <Input type="number" min={0} step={1} value={String(value ?? '')} onChange={(e) => setValue(m.key, e.target.value)} className="pl-10" disabled={!isAdmin} />
                          {isAdmin && <div className="mt-1 text-[11px] font-semibold text-brand-700">{formatRupiah(Number(value ?? 0))}</div>}
                        </div>
                      ) : m.unit === 'percent' ? (
                        <div className="relative">
                          <Input type="number" min={0} max={100} step={0.1} value={String(value ?? '')} onChange={(e) => setValue(m.key, e.target.value)} className="pr-8" disabled={!isAdmin} />
                          <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">%</span>
                        </div>
                      ) : m.unit === 'number' ? (
                        <Input type="number" step="any" value={String(value ?? '')} onChange={(e) => setValue(m.key, e.target.value)} disabled={!isAdmin} />
                      ) : m.key === 'companyAddress' ? (
                        <Textarea value={String(value ?? '')} onChange={(e) => setValue(m.key, e.target.value)} disabled={!isAdmin} />
                      ) : (
                        <Input value={String(value ?? '')} onChange={(e) => setValue(m.key, e.target.value)} disabled={!isAdmin} />
                      )}
                    </Field>
                  );
                })}
              </div>
            )}

            {activeGroup === 'pph21' && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  {groupMeta.filter((m) => m.unit !== 'json').map((m) => {
                    const value = draft[m.key];
                    return (
                      <Field key={m.key} label={m.label} hint={m.hint}>
                        {m.unit === 'money' ? (
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">Rp</span>
                            <Input type="number" min={0} step={1} value={String(value ?? '')} onChange={(e) => setValue(m.key, e.target.value)} className="pl-10" disabled={!isAdmin} />
                          </div>
                        ) : m.unit === 'percent' ? (
                          <div className="relative">
                            <Input type="number" min={0} max={100} step={0.1} value={String(value ?? '')} onChange={(e) => setValue(m.key, e.target.value)} className="pr-8" disabled={!isAdmin} />
                            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">%</span>
                          </div>
                        ) : (
                          <Input type="number" step="any" value={String(value ?? '')} onChange={(e) => setValue(m.key, e.target.value)} disabled={!isAdmin} />
                        )}
                      </Field>
                    );
                  })}
                </div>

                <div>
                  <div className="mb-1 text-xs font-semibold text-ink-700">Lapisan Tarif PPh 21 Tahunan</div>
                  <p className="mb-3 text-[11px] text-ink-400">Batas atas PKP tahunan tiap lapisan (Rupiah). Isi 0 pada lapisan terakhir untuk “tak terhingga”. Tarif dalam persen.</p>
                  <div className="space-y-2">
                    {brackets.map((b, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="w-16 shrink-0 text-xs font-bold text-ink-400">Pita {i + 1}</span>
                        <div className="relative flex-1">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-400">Rp</span>
                          <Input
                            type="number"
                            min={0}
                            step={1000000}
                            value={b.limit}
                            disabled={!isAdmin}
                            onChange={(e) => setBrackets((arr) => arr.map((x, j) => (j === i ? { ...x, limit: e.target.value } : x)))}
                            className="pl-8"
                            placeholder="Batas atas"
                          />
                        </div>
                        <div className="relative w-28 shrink-0">
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step={1}
                            value={b.rate}
                            disabled={!isAdmin}
                            onChange={(e) => setBrackets((arr) => arr.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)))}
                            className="pr-7"
                            placeholder="Tarif"
                          />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-400">%</span>
                        </div>
                        <button
                          type="button"
                          disabled={!isAdmin || brackets.length <= 1}
                          onClick={() => setBrackets((arr) => arr.filter((_, j) => j !== i))}
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                          title="Hapus pita"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                  {isAdmin && (
                    <Button type="button" variant="outline" size="sm" className="mt-2" icon={<Plus size={14} />} onClick={() => setBrackets((arr) => [...arr, { limit: '0', rate: '35' }])}>
                      Tambah Lapisan
                    </Button>
                  )}
                </div>

                <div className="rounded-xl bg-ink-50 p-4 text-xs leading-relaxed text-ink-500">
                  <b className="text-ink-700">Cara hitung:</b> (1) Bruto disetahunkan = bruto bulanan × 12. (2) Biaya jabatan = min(bruto × {draft.pphBiayaJabatanPercent}%, {formatRupiah(Number(draft.pphBiayaJabatanMaxAnnual ?? 0))}). (3) Kurangi iuran karyawan (potongan tetap) × 12. (4) PKP = neto setahun − PTKP (dibulatkan ke bawah ribuan). (5) Pajak setahun mengikuti lapisan tarif di atas; PPh 21 bulanan = pajak setahun − 12.
                </div>
                <div className="rounded-xl border border-ink-200 p-4">
                  <div className="mb-2 text-xs font-bold text-ink-700">Tabel PTKP (standar UU HPP, tetap)</div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {PTKP_LIST.map((p) => (
                      <div key={p.code} className="flex items-center justify-between rounded-lg bg-ink-50 px-3 py-1.5 text-xs">
                        <span className="font-bold text-ink-900">{p.code}</span>
                        <span className="text-ink-500">{p.label}</span>
                        <span className="num font-semibold text-ink-700">{formatRupiah(p.annual, { compact: true })}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {dirty && isAdmin && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
                <Info size={15} /> Ada perubahan yang belum disimpan. Tekan “Simpan Pengaturan” untuk menerapkan.
              </div>
            )}
          </Card>

          {/* Riwayat */}
          <Card padding="p-0">
            <div className="p-5 pb-0">
              <CardHeader title="Riwayat Perubahan Pengaturan" subtitle={`${history.length} perubahan terakhir — siapa mengubah apa, kapan`} icon={<History size={17} />} />
            </div>
            {history.length === 0 ? (
              <EmptyState icon={<History size={22} />} title="Belum ada riwayat perubahan" description="Perubahan pengaturan akan tercatat di sini." />
            ) : (
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-ink-50/90 text-[10px] font-bold uppercase tracking-wider text-ink-400 backdrop-blur">
                    <tr>
                      <th className="px-4 py-2.5">Waktu</th>
                      <th className="px-4 py-2.5">Pengaturan</th>
                      <th className="px-4 py-2.5">Nilai Lama</th>
                      <th className="px-4 py-2.5">Nilai Baru</th>
                      <th className="px-4 py-2.5">Diubah Oleh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="whitespace-nowrap px-4 py-2.5 text-ink-500">{formatDateTime(h.changedAt)}</td>
                        <td className="px-4 py-2.5 font-semibold text-ink-900">{h.label}</td>
                        <td className="px-4 py-2.5 text-ink-400 line-through decoration-ink-300">{h.oldDisplay}</td>
                        <td className="px-4 py-2.5 font-semibold text-brand-700">{h.newDisplay}</td>
                        <td className="px-4 py-2.5 text-ink-500">{h.changedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
