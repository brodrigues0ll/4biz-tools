"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import { idbLoad } from "@/lib/idb";
import PageHeaderBreadcrumb from "../../../components/PageHeaderBreadcrumb";

// Opções do dropdown "Justificativa" do modal de suspensão do 4Biz
const JUSTIFICATIVA_OPTIONS = [
  { value: "1",  label: "Default" },
  { value: "4",  label: "Aguardando Expediente Local" },
  { value: "5",  label: "Aguardando Fornecedor/Terceiro" },
  { value: "6",  label: "Aguardando informação do Solicitante" },
  { value: "7",  label: "Aguardando Interno (Central de Serviços)" },
  { value: "8",  label: "Aguardando Interno (NAV BRASIL)" },
  { value: "10", label: "Aguardando Validação" },
  { value: "11", label: "Atividade Agendada" },
  { value: "13", label: "Outros | Não Categorizado" },
  { value: "12", label: "Usuário Indisponível | Não Localizado" },
];

function useGroupSearch(session, authToken) {
  const [allGroups, setAllGroups] = useState([]);
  const [loading, setLoading]     = useState(false);
  const [open, setOpen]           = useState(false);
  const [query, setQuery]         = useState("");

  useEffect(() => {
    if (!authToken) return;
    setLoading(true);
    fetch("/api/portfolio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session, authToken, action: "search-group" }),
    })
      .then((r) => r.json())
      .then((json) => setAllGroups(json.items || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [session, authToken]);

  const items = query.trim()
    ? allGroups.filter((g) => g.nome.toLowerCase().includes(query.toLowerCase()))
    : allGroups;

  const search = useCallback((q) => { setQuery(q); setOpen(true); }, []);

  return { items, loading, open, setOpen, query, setQuery, search };
}

function useUnidadeSearch(session, authToken) {
  const [items, setItems]     = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen]       = useState(false);
  const [query, setQuery]     = useState("");
  const timer = useState(null);

  const search = useCallback((q) => {
    setQuery(q);
    clearTimeout(timer[0]);
    if (!q || q.length < 2) { setItems([]); setOpen(false); return; }
    timer[0] = setTimeout(async () => {
      if (!authToken) return;
      setLoading(true);
      try {
        const res  = await fetch("/api/portfolio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session, authToken, action: "search-unidade", query: q }),
        });
        const json = await res.json();
        setItems(json.items || json.data || []);
        setOpen(true);
      } catch { /* silencia */ }
      finally { setLoading(false); }
    }, 300);
  }, [session, authToken]);

  return { items, loading, open, setOpen, query, setQuery, search };
}

function useTecnicoSearch(session, authToken) {
  const [items, setItems]     = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen]       = useState(false);
  const [query, setQuery]     = useState("");
  const timer = useState(null);

  const search = useCallback((q) => {
    setQuery(q);
    clearTimeout(timer[0]);
    if (!q || q.length < 2) { setItems([]); setOpen(false); return; }
    timer[0] = setTimeout(async () => {
      if (!authToken) return;
      setLoading(true);
      try {
        const res  = await fetch("/api/portfolio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session, authToken, action: "search-technician", query: q }),
        });
        const json = await res.json();
        setItems(json.items || []);
        setOpen(true);
      } catch { /* silencia */ }
      finally { setLoading(false); }
    }, 300);
  }, [session, authToken]);

  return { items, loading, open, setOpen, query, setQuery, search };
}

export default function EditBotPage() {
  const router = useRouter();
  const { id } = useParams();

  const [session, setSession]     = useState("");
  const [authToken, setAuthToken] = useState("");
  const [loaded, setLoaded]       = useState(false);

  const [nome, setNome]                       = useState("");
  const [intervaloValor, setIntervaloValor]     = useState(5);
  const [intervaloUnidade, setIntervaloUnidade] = useState("minutos");
  const [filaOrigemId, setFilaOrigemId]         = useState(2);
  const [botUnidade, setBotUnidade]     = useState(null);
  const [modo, setModo]                 = useState("delegacao");
  const [apenasMonitorar, setApenasMonitorar] = useState(false);
  const [selectedGroup, setSelectedGroup]     = useState(null);
  const [selectedTecnico, setSelectedTecnico] = useState(null);
  const [tecnicoUsarId, setTecnicoUsarId]     = useState(false);
  const [idJustificativa, setIdJustificativa] = useState("");
  const [complementoJustificativa, setComplementoJustificativa] = useState(
    "Suspensão automática — SLA próximo do vencimento. Chamado #{{ticketId}}.",
  );
  const [carenciaReativacaoMin, setCarenciaReativacaoMin] = useState(30);
  const [ativo, setAtivo]               = useState(true);

  const [saving, setSaving]       = useState(false);
  const [formError, setFormError] = useState("");

  const grp     = useGroupSearch(session, authToken);
  const botUnid = useUnidadeSearch(session, authToken);
  const tec     = useTecnicoSearch(session, authToken);

  useEffect(() => {
    Promise.all([idbLoad("auth"), fetch(`/api/bots/${id}`).then((r) => r.json())])
      .then(([auth, bot]) => {
        if (auth?.session)   setSession(auth.session);
        if (auth?.authToken) setAuthToken(auth.authToken);

        setNome(bot.nome || "");
        const min = bot.intervaloMin ?? 5;
        if (min < 1) { setIntervaloValor(Math.round(min * 60)); setIntervaloUnidade("segundos"); }
        else { setIntervaloValor(min); setIntervaloUnidade("minutos"); }
        setFilaOrigemId(bot.filaOrigemId ?? 2);
        setAtivo(bot.ativo ?? true);
        setModo(bot.modo || (bot.apenasMonitorar ? "monitoramento" : "delegacao"));
        setApenasMonitorar(bot.apenasMonitorar ?? false);

        if (bot.unidade) {
          setBotUnidade(bot.unidade);
          botUnid.setQuery(bot.unidade.nome);
        }

        if (bot.nomeFilaDestino) {
          setSelectedGroup({ id: bot.filaDestinoId, nome: bot.nomeFilaDestino });
          grp.setQuery(bot.nomeFilaDestino);
        }

        if (bot.tecnico) {
          setSelectedTecnico({ idEmpregado: bot.tecnico.id, nome: bot.tecnico.nome, email: bot.tecnico.email || "" });
          setTecnicoUsarId(bot.tecnico.usarId || false);
          tec.setQuery(bot.tecnico.nome);
        }

        if (bot.justificativa) {
          if (bot.justificativa.idJustificativa != null) setIdJustificativa(String(bot.justificativa.idJustificativa));
          if (bot.justificativa.complemento) setComplementoJustificativa(bot.justificativa.complemento);
        }
        if (bot.carenciaReativacaoMin != null) setCarenciaReativacaoMin(bot.carenciaReativacaoMin);

        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, [id]);

  function selectGroup(g) {
    setSelectedGroup(g);
    grp.setQuery(g.nome);
    grp.setOpen(false);
  }

  function selectBotUnidade(unit) {
    setBotUnidade(unit);
    botUnid.setQuery(unit.nome);
    botUnid.setOpen(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError("");
    const intervaloMin = intervaloUnidade === "minutos" ? intervaloValor : intervaloValor / 60;
    if (intervaloMin <= 0) return setFormError("Intervalo deve ser maior que zero.");
    if (modo === "suspensao" && !idJustificativa) return setFormError("Informe o ID da justificativa de suspensão.");

    setSaving(true);
    try {
      const res = await fetch(`/api/bots/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome, intervaloMin, filaOrigemId, ativo, modo, apenasMonitorar: modo === "monitoramento",
          unidade: botUnidade ? { id: botUnidade.id, nome: botUnidade.nome, sigla: botUnidade.sigla || "" } : null,
          filaDestinoId:   selectedGroup ? Number(selectedGroup.id) : null,
          nomeFilaDestino: selectedGroup?.nome || "",
          tecnico: selectedTecnico
            ? { id: selectedTecnico.idEmpregado, nome: selectedTecnico.nome, email: selectedTecnico.email || "", usarId: tecnicoUsarId }
            : null,
          justificativa: modo === "suspensao"
            ? { idJustificativa: Number(idJustificativa), complemento: complementoJustificativa }
            : null,
          carenciaReativacaoMin: modo === "suspensao" ? Number(carenciaReativacaoMin) || 0 : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      router.push("/bots");
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) {
    return <div className="flex-1 flex items-center justify-center text-gray-600 text-sm">Carregando…</div>;
  }

  const noAuth = loaded && !session && !authToken;

  return (
    <div className="flex-1 flex flex-col min-h-0">

      <div className="page-bar border-b border-gray-800 px-4 sm:px-6 py-3 flex items-center gap-3">
        <button onClick={() => router.back()} className="text-gray-500 hover:text-gray-300 transition-colors">
          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div className="min-w-0">
          <PageHeaderBreadcrumb categoria="Automação" titulo="Bots" />
          <h1 className="page-title font-semibold text-white text-sm sm:text-base">Editar Bot</h1>
        </div>
        {noAuth && (
          <a href="/settings" className="ml-auto text-xs text-yellow-500 hover:text-yellow-400">
            ⚠ Autenticação não configurada
          </a>
        )}
      </div>

      <form onSubmit={handleSubmit} className="form-2col flex-1 p-4 sm:p-6 max-w-6xl mx-auto w-full">

        {/* Identificação */}
        <section className="bg-gray-900 rounded-xl p-4 border border-gray-800">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-white text-sm">Identificação</h2>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <span className="text-xs text-gray-400">{ativo ? "Ativo" : "Inativo"}</span>
              <button type="button" onClick={() => setAtivo((v) => !v)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full border-2 transition-colors focus:outline-none ${ativo ? "bg-blue-600 border-blue-600" : "bg-gray-700 border-gray-600"}`}>
                <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${ativo ? "translate-x-4" : "translate-x-0.5"}`} />
              </button>
            </label>
          </div>
          <input
            type="text" value={nome} onChange={(e) => setNome(e.target.value)}
            placeholder="Nome do bot (opcional)"
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500"
          />
        </section>

        {/* Monitoramento */}
        <section className="bg-gray-900 rounded-xl p-4 border border-gray-800">
          <h2 className="font-semibold text-white mb-4 text-sm">Monitoramento</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <span className="text-xs text-gray-400 mb-1 block">Intervalo</span>
              <div className="flex gap-2">
                <input
                  type="number" min={1} value={intervaloValor}
                  onChange={(e) => setIntervaloValor(Number(e.target.value))}
                  className="flex-1 min-w-0 bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500"
                />
                <select value={intervaloUnidade} onChange={(e) => setIntervaloUnidade(e.target.value)}
                  className="w-28 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500">
                  <option value="segundos">segundos</option>
                  <option value="minutos">minutos</option>
                </select>
              </div>
            </div>
            <div>
              <span className="text-xs text-gray-400 mb-1 block">ID da Fila de Origem</span>
              <input
                type="number" min={1} value={filaOrigemId}
                onChange={(e) => setFilaOrigemId(Number(e.target.value))}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500"
              />
              <p className="text-xs text-gray-600 mt-1">2 = HELPDESK (padrão)</p>
            </div>
          </div>
        </section>

        {/* Localidade monitorada */}
        <section className="bg-gray-900 rounded-xl p-4 border border-gray-800">
          <h2 className="font-semibold text-white mb-1 text-sm">Localidade Monitorada</h2>
          <p className="text-xs text-gray-500 mb-3">O bot interceptará chamados abertos para esta localidade.</p>

          <div className="relative">
            <input
              type="text" value={botUnid.query}
              onChange={(e) => botUnid.search(e.target.value)}
              onFocus={() => botUnid.items.length > 0 && botUnid.setOpen(true)}
              placeholder={noAuth ? "Configure a autenticação primeiro" : "Buscar localidade…"}
              disabled={noAuth}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500 disabled:opacity-40"
            />
            {botUnid.loading && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-500">…</span>}
            {botUnid.open && botUnid.items.length > 0 && (
              <ul className="absolute z-50 w-full mt-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl max-h-48 overflow-y-auto">
                {botUnid.items.map((u) => (
                  <li key={u.id}
                    onMouseDown={(e) => { e.preventDefault(); selectBotUnidade(u); }}
                    className="px-3 py-2 text-xs hover:bg-gray-700 cursor-pointer">
                    <span className="text-white">{u.nome}</span>
                    {u.sigla && <span className="text-gray-500 ml-1">· {u.sigla}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {botUnidade ? (
            <div className="mt-2 flex items-center justify-between bg-gray-800 rounded-lg px-3 py-1.5">
              <span className="text-xs text-gray-200">
                {botUnidade.nome}
                {botUnidade.sigla && <span className="text-gray-500 ml-1.5">· {botUnidade.sigla}</span>}
              </span>
              <button type="button" onClick={() => { setBotUnidade(null); botUnid.setQuery(""); }}
                className="text-gray-600 hover:text-red-400 text-xs ml-2">✕</button>
            </div>
          ) : (
            <p className="mt-2 text-xs text-gray-600">Sem localidade = intercepta todos os chamados sem responsável na fila.</p>
          )}
        </section>

        {/* Delegação */}
        <section className="bg-gray-900 rounded-xl p-4 border border-gray-800">
          <h2 className="font-semibold text-white mb-4 text-sm">Delegação</h2>

          <div className="space-y-4">

            {/* Modo */}
            <div>
              <span className="text-xs text-gray-400 mb-1 block">Modo de operação</span>
              <select value={modo} onChange={(e) => setModo(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500">
                <option value="delegacao">Delegação — delega chamados sem responsável ao técnico configurado</option>
                <option value="suspensao">Suspensão — suspende chamados próximos do vencimento</option>
                <option value="monitoramento">Monitoramento — apenas registra no log, sem ação</option>
              </select>
            </div>

            {/* Justificativa de suspensão — visível apenas no modo suspensão */}
            {modo === "suspensao" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="block">
                  <span className="text-xs text-gray-400 mb-1 block">Justificativa <span className="text-red-500">*</span></span>
                  <select value={idJustificativa}
                    onChange={(e) => setIdJustificativa(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500">
                    <option value="">--- Selecione ---</option>
                    {JUSTIFICATIVA_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs text-gray-400 mb-1 block">Complemento da Justificativa</span>
                  <textarea value={complementoJustificativa}
                    onChange={(e) => setComplementoJustificativa(e.target.value)}
                    rows={2}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500 resize-y" />
                  <p className="text-xs text-gray-600 mt-1">Use <code>{"{{ticketId}}"}</code> para inserir o número do chamado.</p>
                </label>
                <label className="block">
                  <span className="text-xs text-gray-400 mb-1 block">Carência pós-reativação (min)</span>
                  <input type="number" min={0} value={carenciaReativacaoMin}
                    onChange={(e) => setCarenciaReativacaoMin(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500" />
                  <p className="text-xs text-gray-600 mt-1">Se o chamado foi reativado há menos tempo que isso, o bot não suspende de novo (0 desativa a carência).</p>
                </label>
              </div>
            )}

            {/* Fila de destino — oculta no modo suspensão */}
            <div className={modo === "suspensao" ? "hidden" : ""}>
              <span className="text-xs text-gray-400 mb-1 block">Fila de Destino</span>
              <div className="relative">
                <input type="text" value={grp.query}
                  onChange={(e) => grp.search(e.target.value)}
                  onFocus={() => grp.setOpen(true)}
                  placeholder={noAuth ? "Configure a autenticação" : grp.loading ? "Carregando filas…" : "Buscar fila…"}
                  disabled={noAuth}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500 disabled:opacity-40"
                />
                {grp.loading && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-500">…</span>}
                {grp.open && grp.items.length > 0 && (
                  <div className="absolute z-50 w-full mt-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl max-h-48 overflow-y-auto">
                    {grp.items.map((g) => (
                      <button key={g.id} type="button"
                        onMouseDown={() => selectGroup(g)}
                        className="w-full text-left px-3 py-2 hover:bg-gray-700 border-b border-gray-700/50 last:border-0 text-xs text-gray-200">
                        {g.nome}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {selectedGroup ? (
                <div className="mt-1.5 flex items-center gap-2 bg-blue-950/50 border border-blue-800/50 rounded-lg px-3 py-1.5">
                  <div className="flex-1 min-w-0 text-xs text-blue-200 truncate">{selectedGroup.nome}</div>
                  <button type="button" onClick={() => { setSelectedGroup(null); grp.setQuery(""); }}
                    className="text-blue-500 hover:text-blue-300 text-xs shrink-0">limpar</button>
                </div>
              ) : (
                <p className="text-xs text-gray-600 mt-1">Fila para onde o chamado será movido.</p>
              )}
            </div>

            {/* Técnico — oculto no modo suspensão */}
            <div className={modo === "suspensao" ? "hidden" : ""}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-gray-400">Técnico Responsável</span>
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input type="checkbox" checked={tecnicoUsarId} onChange={(e) => setTecnicoUsarId(e.target.checked)}
                    className="w-3.5 h-3.5 accent-blue-500 cursor-pointer" />
                  <span className="text-xs text-gray-500">Usar ID</span>
                </label>
              </div>
              <div className="relative">
                <input type="text" value={tec.query}
                  onChange={(e) => tec.search(e.target.value)}
                  onFocus={() => tec.items.length > 0 && tec.setOpen(true)}
                  placeholder={noAuth ? "Configure a autenticação" : "Buscar técnico…"}
                  disabled={noAuth}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-blue-500 disabled:opacity-40"
                />
                {tec.loading && <span className="absolute right-3 top-1.5 text-gray-500 text-xs">…</span>}
                {tec.open && tec.items.length > 0 && (
                  <div className="absolute z-50 w-full mt-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl max-h-48 overflow-y-auto">
                    {tec.items.map((p) => (
                      <button key={p.idEmpregado} type="button"
                        onMouseDown={() => { setSelectedTecnico(p); tec.setQuery(p.nome); tec.setOpen(false); }}
                        className="w-full text-left px-3 py-2 hover:bg-gray-700 border-b border-gray-700/50 last:border-0">
                        <div className="text-xs text-white">{p.nome}</div>
                        <div className="text-xs text-gray-400">{p.email}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {selectedTecnico && (
                <div className="mt-1.5 flex items-center gap-2 bg-blue-950/50 border border-blue-800/50 rounded-lg px-3 py-1.5">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-blue-200 truncate">{selectedTecnico.nome}</div>
                    {tecnicoUsarId
                      ? <div className="text-xs text-blue-400">ID: {selectedTecnico.idEmpregado}</div>
                      : <div className="text-xs text-blue-400 truncate">{selectedTecnico.email}</div>
                    }
                  </div>
                  <button type="button" onClick={() => { setSelectedTecnico(null); tec.setQuery(""); }}
                    className="text-blue-500 hover:text-blue-300 text-xs shrink-0">limpar</button>
                </div>
              )}
            </div>

          </div>
        </section>

        {formError && (
          <p className="lg:[grid-column:1] text-xs text-red-400 bg-red-900/20 border border-red-800/50 rounded-lg px-3 py-2 mb-4">{formError}</p>
        )}

        <div className="form-actions flex gap-3">
          <button type="submit" disabled={saving}
            className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:text-gray-500 text-white font-semibold rounded-lg transition-colors text-sm">
            {saving ? "Salvando…" : "Salvar Alterações"}
          </button>
          <button type="button" onClick={() => router.back()}
            className="px-5 py-2.5 bg-gray-800 hover:bg-gray-700 text-gray-300 font-semibold rounded-lg text-sm border border-gray-700">
            Cancelar
          </button>
        </div>

      </form>
    </div>
  );
}
