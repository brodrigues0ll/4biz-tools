"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import PageHeaderBreadcrumb from "../components/PageHeaderBreadcrumb";

function fmtDate(d) {
  if (!d) return null;
  return new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function kindOf(nome = "") {
  if (/delega/i.test(nome)) return { label: "Delegação", cls: "text-violet-300 bg-violet-400/10 border-violet-400/30" };
  if (/suspens|sla/i.test(nome)) return { label: "Suspensão SLA", cls: "text-amber-300 bg-amber-400/10 border-amber-400/30" };
  if (/monitor/i.test(nome)) return { label: "Monitoramento", cls: "text-sky-300 bg-sky-400/10 border-sky-400/30" };
  return { label: "Bot", cls: "text-gray-300 bg-gray-400/10 border-gray-400/30" };
}

function KpiCard({ label, value, cls = "text-white" }) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-3">
      <div className={`text-2xl font-bold ${cls}`}>{value}</div>
      <div className="text-xs text-gray-400 mt-0.5">{label}</div>
    </div>
  );
}

export default function BotsPage() {
  const { data: session } = useSession();
  const canEdit = session?.isAdmin || session?.permissions?.agendamentos?.editar;

  const [bots, setBots]       = useState([]);
  const [loading, setLoading] = useState(true);

  const [showConfig, setShowConfig]       = useState(false);
  const [cfgSession, setCfgSession]       = useState("");
  const [cfgToken, setCfgToken]           = useState("");
  const [cfgConfigured, setCfgConfigured] = useState(false);
  const [cfgSaving, setCfgSaving]         = useState(false);
  const [cfgShowSess, setCfgShowSess]     = useState(false);
  const [cfgShowTok, setCfgShowTok]       = useState(false);

  // leitura global
  const [leituraValor, setLeituraValor]     = useState(60);
  const [leituraUnidade, setLeituraUnidade] = useState("segundos");
  const [snapshotValor, setSnapshotValor]   = useState(5);
  const [snapshotUnidade, setSnapshotUnidade] = useState("minutos");

  function msToValorUnidade(ms, preferMinutes = false) {
    const sec = ms / 1000;
    if (preferMinutes || sec >= 60) return { valor: Math.round(sec / 60), unidade: "minutos" };
    return { valor: Math.round(sec), unidade: "segundos" };
  }

  function valorUnidadeToMs(valor, unidade) {
    return unidade === "minutos" ? valor * 60 * 1000 : valor * 1000;
  }

  function openConfig() {
    fetch("/api/scheduler-config")
      .then((r) => r.json())
      .then((d) => {
        setCfgConfigured(d.configured ?? false);
        const l = msToValorUnidade(d.intervaloLeituraMs ?? 60000);
        setLeituraValor(l.valor);
        setLeituraUnidade(l.unidade);
        const s = msToValorUnidade(d.maxSnapshotAgeMs ?? 300000, true);
        setSnapshotValor(s.valor);
        setSnapshotUnidade(s.unidade);
      })
      .catch(() => {});
    setShowConfig(true);
  }

  useEffect(() => {
    fetchBots();
    fetch("/api/scheduler-config")
      .then((r) => r.json())
      .then((d) => setCfgConfigured(d.configured ?? false))
      .catch(() => {});
  }, []);

  async function fetchBots() {
    setLoading(true);
    try {
      const res  = await fetch("/api/bots");
      const data = await res.json();
      setBots(Array.isArray(data) ? data : []);
    } catch { /* silencia */ }
    finally { setLoading(false); }
  }

  async function saveConfig(e) {
    e.preventDefault();
    setCfgSaving(true);
    try {
      const body = {
        intervaloLeituraMs: valorUnidadeToMs(leituraValor, leituraUnidade),
        maxSnapshotAgeMs:   valorUnidadeToMs(snapshotValor, snapshotUnidade),
      };
      if (cfgSession)   body.session   = cfgSession;
      if (cfgToken)     body.authToken = cfgToken;

      const res = await fetch("/api/scheduler-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        if (cfgSession && cfgToken) setCfgConfigured(true);
        setCfgSession("");
        setCfgToken("");
        setShowConfig(false);
      }
    } finally {
      setCfgSaving(false);
    }
  }

  async function toggleAtivo(id, current) {
    const res = await fetch(`/api/bots/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ativo: !current }),
    });
    if (res.ok) setBots((p) => p.map((b) => b._id === id ? { ...b, ativo: !current } : b));
  }

  async function handleDelete(id) {
    if (!confirm("Excluir este bot?")) return;
    const res = await fetch(`/api/bots/${id}`, { method: "DELETE" });
    if (res.ok) setBots((p) => p.filter((b) => b._id !== id));
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">

      {/* Modal de configuração */}
      {showConfig && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowConfig(false)} />
          <div className="relative bg-gray-900 border border-gray-700 rounded-xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-sm font-semibold text-white mb-1">Configuração do Agendador / Bots</h2>
            <p className="text-xs text-gray-500 mb-5">
              Credenciais usadas pelo cron para executar os bots. Obtidas em <span className="font-mono text-gray-400">Application → Cookies</span> no DevTools.
            </p>
            <form onSubmit={saveConfig} className="space-y-4">
              <div>
                <label className="text-xs text-gray-400 mb-1 block">SESSION</label>
                <div className="relative">
                  <input
                    type={cfgShowSess ? "text" : "password"}
                    value={cfgSession}
                    onChange={(e) => setCfgSession(e.target.value)}
                    placeholder="Cole o valor do cookie SESSION"
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 pr-10 text-xs text-gray-100 font-mono focus:outline-none focus:border-blue-500"
                  />
                  <button type="button" onClick={() => setCfgShowSess((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300 text-xs">
                    {cfgShowSess ? "ocultar" : "ver"}
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">HYPER-AUTH-TOKEN</label>
                <div className="relative">
                  <input
                    type={cfgShowTok ? "text" : "password"}
                    value={cfgToken}
                    onChange={(e) => setCfgToken(e.target.value)}
                    placeholder="Cole o valor do HYPER-AUTH-TOKEN"
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 pr-10 text-xs text-gray-100 font-mono focus:outline-none focus:border-blue-500"
                  />
                  <button type="button" onClick={() => setCfgShowTok((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300 text-xs">
                    {cfgShowTok ? "ocultar" : "ver"}
                  </button>
                </div>
              </div>
              {/* Leitura global */}
              <div className="border-t border-gray-800 pt-4 mt-1">
                <p className="text-xs font-semibold text-gray-300 mb-3">Leitura Global de Chamados</p>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Intervalo de leitura da API</label>
                    <div className="flex gap-2">
                      <input type="number" min={1} value={leituraValor}
                        onChange={(e) => setLeituraValor(Number(e.target.value))}
                        className="flex-1 min-w-0 bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500"
                      />
                      <select value={leituraUnidade} onChange={(e) => setLeituraUnidade(e.target.value)}
                        className="w-28 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500">
                        <option value="segundos">segundos</option>
                        <option value="minutos">minutos</option>
                      </select>
                    </div>
                    <p className="text-xs text-gray-600 mt-1">Com que frequência buscar chamados no 4Biz.</p>
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Validade máxima do snapshot</label>
                    <div className="flex gap-2">
                      <input type="number" min={1} value={snapshotValor}
                        onChange={(e) => setSnapshotValor(Number(e.target.value))}
                        className="flex-1 min-w-0 bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500"
                      />
                      <select value={snapshotUnidade} onChange={(e) => setSnapshotUnidade(e.target.value)}
                        className="w-28 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500">
                        <option value="segundos">segundos</option>
                        <option value="minutos">minutos</option>
                      </select>
                    </div>
                    <p className="text-xs text-gray-600 mt-1">Bots não executam se o snapshot for mais antigo que isso.</p>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-1">
                <button type="submit" disabled={cfgSaving}
                  className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:text-gray-500 text-white text-xs font-semibold rounded-lg transition-colors">
                  {cfgSaving ? "Salvando…" : "Salvar"}
                </button>
                <button type="button" onClick={() => setShowConfig(false)}
                  className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-semibold rounded-lg border border-gray-700">
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cabeçalho */}
      <div className="page-bar border-b border-gray-800 px-4 sm:px-6 py-3 flex items-center gap-2">
        <div className="min-w-0">
          <PageHeaderBreadcrumb categoria="Automação" titulo="Bots" />
          <h1 className="page-title font-semibold text-white text-sm sm:text-base">Bots</h1>
        </div>

        <button
          onClick={openConfig}
          title="Configurar credenciais do cron"
          className={`p-1.5 rounded-lg border transition-colors ${
            cfgConfigured
              ? "border-green-800/50 text-green-500 hover:bg-green-900/20"
              : "border-yellow-800/50 text-yellow-500 hover:bg-yellow-900/20"
          }`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </button>

        {canEdit && (
          <Link
            href="/bots/new"
            className="ml-auto px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Novo Bot
          </Link>
        )}
      </div>

      <div className="flex-1 p-4 sm:p-6 w-full">
        {loading && (
          <div className="text-center py-16 text-gray-600 text-sm">Carregando…</div>
        )}

        {!loading && bots.length === 0 && (
          <div className="bg-gray-900 rounded-xl border border-gray-800 p-12 text-center max-w-md mx-auto">
            <div className="text-gray-500 text-sm mb-4">Nenhum bot criado ainda.</div>
            {canEdit && (
              <Link
                href="/bots/new"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                Criar primeiro bot
              </Link>
            )}
          </div>
        )}

        {!loading && bots.length > 0 && (
          <>
            <div className="grid grid-cols-3 gap-3 mb-5">
              <KpiCard label="Total" value={bots.length} />
              <KpiCard label="Rodando" value={bots.filter((b) => b.ativo).length} cls="text-green-400" />
              <KpiCard label="Parados" value={bots.filter((b) => !b.ativo).length} cls="text-gray-400" />
            </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {bots.map((b) => {
              const kind = kindOf(b.nome || "");
              return (
              <div
                key={b._id}
                className={`sch-card bg-gray-900 rounded-xl border flex flex-col transition-opacity ${b.ativo ? "border-gray-800" : "border-gray-800/50 opacity-55"}`}
              >
                <div className={`h-1 rounded-t-xl ${b.ativo ? "bg-gradient-to-r from-violet-500 via-fuchsia-500 to-amber-400" : "bg-gray-700"}`} />

                <div className="p-3 flex-1 flex flex-col gap-2">
                  <span className={`self-start inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${kind.cls}`}>
                    {kind.label}
                  </span>

                  <p className="text-[15px] font-semibold text-white leading-snug line-clamp-2 min-h-10">
                    {b.nome || <span className="text-gray-500 font-normal italic">Sem nome</span>}
                  </p>

                  {b.unidade?.nome && (
                    <p className="text-xs text-gray-400 truncate">{b.unidade.nome}</p>
                  )}

                  <p className="text-xs text-gray-500">
                    A cada {b.intervaloMin < 1 ? `${Math.round(b.intervaloMin * 60)}s` : `${b.intervaloMin}min`}
                  </p>

                  <p className="text-xs text-gray-600 mt-auto">
                    {b.ultimaExecucao ? (
                      <>Última: <span className="text-gray-500">{fmtDate(b.ultimaExecucao)}</span></>
                    ) : (
                      <>Próxima: <span className="text-gray-500">{fmtDate(b.proximaExecucao) || "—"}</span></>
                    )}
                  </p>
                </div>

                <div className="border-t border-gray-800 px-3 py-2 flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    {canEdit && (
                      <Link
                        href={`/bots/${b._id}/edit`}
                        title="Editar"
                        className="p-1 text-gray-600 hover:text-blue-400 rounded hover:bg-blue-900/20 transition-colors"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536M9 13l6.586-6.586a2 2 0 012.828 0l.172.172a2 2 0 010 2.828L12 16H9v-3z" />
                        </svg>
                      </Link>
                    )}
                    {canEdit && (
                      <button
                        onClick={() => handleDelete(b._id)}
                        title="Excluir"
                        className="p-1 text-gray-600 hover:text-red-400 rounded hover:bg-red-900/20 transition-colors"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleAtivo(b._id, b.ativo)}
                    title={b.ativo ? "Pausar" : "Ativar"}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full border-2 transition-colors focus:outline-none ${
                      b.ativo ? "bg-blue-600 border-blue-600" : "bg-gray-700 border-gray-600"
                    }`}
                  >
                    <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${b.ativo ? "translate-x-4" : "translate-x-0.5"}`} />
                  </button>
                </div>
              </div>
              );
            })}
          </div>
          </>
        )}
      </div>
    </div>
  );
}
