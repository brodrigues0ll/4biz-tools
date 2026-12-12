"use client";

import { useState, useRef, useEffect } from "react";
import { idbLoad, idbSave } from "@/lib/idb";
import PageHeaderBreadcrumb from "../components/PageHeaderBreadcrumb";

export default function ReactivatePage() {
  const [session, setSession] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [ticketIdsText, setTicketIdsText] = useState("");

  const [results, setResults] = useState([]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [idbReady, setIdbReady] = useState(false);

  const abortRef = useRef(null);
  const saveTimerRef = useRef(null);

  useEffect(() => {
    Promise.all([idbLoad("auth"), idbLoad("reactivate-state")]).then(([auth, reactivate]) => {
      if (auth?.session) setSession(auth.session);
      if (auth?.authToken) setAuthToken(auth.authToken);
      if (reactivate?.ticketIdsText) setTicketIdsText(reactivate.ticketIdsText);
      setIdbReady(true);
    });
  }, []);

  useEffect(() => {
    if (!idbReady) return;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      idbSave({ ticketIdsText }, "reactivate-state");
    }, 800);
  }, [ticketIdsText, idbReady]);

  const ticketIds = ticketIdsText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^\d+$/.test(l))
    .map(Number);

  async function handleReactivate() {
    if (!authToken) return alert("Preencha os dados de autenticação.");
    if (ticketIds.length === 0) return alert("Adicione ao menos um número de chamado.");

    setResults([]);
    setDone(false);
    setRunning(true);
    setResults(ticketIds.map((id) => ({ ticketId: id, status: "pending" })));

    try {
      const controller = new AbortController();
      abortRef.current = controller;

      const resp = await fetch("/api/reactivate-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session, authToken, ticketIds }),
        signal: controller.signal,
      });

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done: sd } = await reader.read();
        if (sd) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const evt = JSON.parse(line.slice(6));
          if (evt.done) { setDone(true); break; }
          setResults((prev) => {
            const next = [...prev];
            next[evt.index] = {
              ticketId: evt.ticketId,
              status: evt.success ? "success" : "error",
              error: evt.error,
            };
            return next;
          });
        }
      }
    } catch (err) {
      if (err.name !== "AbortError") alert("Erro de conexão: " + err.message);
    } finally {
      setRunning(false);
    }
  }

  function handleAbort() { abortRef.current?.abort(); setRunning(false); }

  const successCount = results.filter((r) => r.status === "success").length;
  const errorCount   = results.filter((r) => r.status === "error").length;
  const pendingCount = results.filter((r) => r.status === "pending").length;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Cabeçalho */}
      <div className="page-bar border-b border-gray-800 px-4 sm:px-6 py-3 flex items-center gap-3">
        <div className="min-w-0">
          <PageHeaderBreadcrumb categoria="Automação" titulo="Reativar Chamados" />
          <h1 className="page-title font-semibold text-white text-sm sm:text-base">Reativar Chamados</h1>
        </div>
        <div className="ml-auto flex items-center gap-3">
          {idbReady && !session && !authToken && (
            <a href="/settings" className="text-xs text-yellow-500 hover:text-yellow-400">⚠ Autenticação não configurada</a>
          )}
          {idbReady && <span className="text-xs text-gray-600">● salvo automaticamente</span>}
        </div>
      </div>

      <div className="flex-1 p-4 sm:p-6 max-w-5xl mx-auto w-full space-y-4 sm:space-y-5">

        {/* Chamados + resultados */}
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5 items-start">
          <section className="op-side bg-gray-900 rounded-xl p-4 border border-gray-800">
            <h2 className="font-semibold text-white mb-1 text-sm">Números dos Chamados</h2>
            <p className="text-xs text-gray-500 mb-3">Um por linha.</p>
            <textarea value={ticketIdsText} onChange={(e) => setTicketIdsText(e.target.value)}
              placeholder={"35222\n35223\n35224"} rows={10}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm font-mono text-gray-100 focus:outline-none focus:border-blue-500 resize-y" />
            {ticketIds.length > 0 && (
              <p className="text-xs text-gray-500 mt-1">{ticketIds.length} chamado{ticketIds.length !== 1 ? "s" : ""}</p>
            )}
          </section>

          <section className="min-w-0 flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={handleReactivate} disabled={running}
                className="px-6 py-2.5 bg-green-700 hover:bg-green-600 disabled:bg-gray-700 disabled:text-gray-500 text-white font-semibold rounded-lg transition-colors text-sm">
                {running ? "Reativando chamados…" : `Reativar ${ticketIds.length || ""} chamado${ticketIds.length !== 1 ? "s" : ""}`}
              </button>
              {running && (
                <button onClick={handleAbort}
                  className="px-4 py-2.5 bg-gray-800 hover:bg-gray-700 text-gray-300 font-semibold rounded-lg text-sm">
                  Cancelar
                </button>
              )}
            </div>

            {results.length > 0 && (
              <div className="flex gap-3 flex-wrap">
                {[
                  { label: "Total",      val: results.length, color: "white" },
                  { label: "Reativados", val: successCount,   color: "green-400" },
                  { label: "Erros",      val: errorCount,     color: "red-400" },
                  ...(pendingCount > 0 ? [{ label: "Aguardando", val: pendingCount, color: "yellow-400" }] : []),
                ].map(({ label, val, color }) => (
                  <div key={label} className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-center min-w-20">
                    <div className={`text-2xl font-bold text-${color}`}>{val}</div>
                    <div className="text-xs text-gray-400">{label}</div>
                  </div>
                ))}
                {done && <div className="flex items-center px-3 text-green-400 text-sm font-medium">✓ Concluído</div>}
              </div>
            )}

            {results.length > 0 && (
              <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-x-auto">
                <table className="w-full text-sm min-w-120">
                  <thead>
                    <tr className="border-b border-gray-800 text-left">
                      <th className="px-4 py-3 text-gray-400 font-medium w-8">#</th>
                      <th className="px-4 py-3 text-gray-400 font-medium">Chamado</th>
                      <th className="px-4 py-3 text-gray-400 font-medium">Status</th>
                      <th className="px-4 py-3 text-gray-400 font-medium">Detalhe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((r, i) => (
                      <tr key={i} className="border-b border-gray-800/50 last:border-0">
                        <td className="px-4 py-3 text-gray-500">{i + 1}</td>
                        <td className="px-4 py-3 font-mono text-gray-200">#{r.ticketId}</td>
                        <td className="px-4 py-3">
                          {r.status === "pending" && <span className="text-yellow-400 text-xs">⏳ aguardando</span>}
                          {r.status === "success" && <span className="text-green-400 text-xs">✓ reativado</span>}
                          {r.status === "error"   && <span className="text-red-400 text-xs">✗ erro</span>}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500 max-w-xs truncate">{r.error || ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {results.length === 0 && !running && (
              <div className="bg-gray-900 rounded-xl p-10 border border-gray-800 text-center text-gray-600 text-sm">
                Nenhum chamado reativado ainda.
              </div>
            )}
          </section>
        </div>

      </div>
    </div>
  );
}
