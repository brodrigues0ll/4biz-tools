import { createClient, getTicketItemId, lookupDelegationUserId, delegateTicket } from "./4biz.js";

const REAL_URL = "/4biz/serviceRequestIncident/serviceRequestIncident.load";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const trunc = (s, n = 42) => { const t = String(s ?? ""); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

function buildTable(rows) {
  const cells = rows.map((r) => (r === null ? null : String(r ?? "")));
  const width  = Math.max(50, ...cells.filter(Boolean).map((r) => r.length + 4));
  const hr  = () => "├" + "─".repeat(width - 2) + "┤";
  const row = (text) => "│ " + text.padEnd(width - 4) + " │";
  const top = "┌" + "─".repeat(width - 2) + "┐";
  const bot = "└" + "─".repeat(width - 2) + "┘";
  const lines = [top];
  for (const c of cells) lines.push(c === null ? hr() : row(c));
  lines.push(bot);
  return "\n\n" + lines.join("\n") + "\n\n";
}

async function listTicketsInQueue(client, filaId) {
  const { data } = await client.post(
    "/rest/citajax/ticket/serviceRequestIncident/atualizarLista",
    {
      object: {
        paginaSelecionada: 1, palavraChave: "", idSolicitacao: null,
        idTipo: -1, idContrato: -1, idGrupoAtual: filaId, tarefaAtual: "Todos",
        exibicao: "", tipoVisualizacao: "", exibicaoSubSolicitacoes: "N",
        situacaoSla: "", ordenarPor: "NSolicitacao", allowCommentOnly: false,
        itensPorPagina: 100, idStatus: 1, idStatusFluxo: null,
        totalRequests: 0, totalize: false,
      },
      realUrl: REAL_URL,
    },
  );
  return data?.requests || [];
}

async function tryDelegate(client, ticketId, tecnico, groupId, groupNome) {
  if (!tecnico?.nome) return { success: false, error: "Técnico não definido" };

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      let itemId = null;
      for (let poll = 0; poll < 5; poll++) {
        itemId = await getTicketItemId(client, ticketId);
        if (itemId) break;
        if (poll < 4) await sleep(1000);
      }

      if (!itemId) {
        const msg = `idItemTrabalho não encontrado (#${ticketId})`;
        if (attempt < 3) { await sleep(2000 * attempt); continue; }
        return { success: false, error: msg };
      }

      const userId = tecnico.usarId && tecnico.id
        ? tecnico.id
        : await lookupDelegationUserId(client, ticketId, tecnico.nome);
      if (!userId) return { success: false, error: `Usuário "${tecnico.nome}" não encontrado` };

      await delegateTicket(client, { ticketId, itemId, userId, userName: tecnico.nome, groupId });
      return { success: true };
    } catch (err) {
      if (attempt < 3) {
        console.warn(`[botRunner] tentativa ${attempt}/3 falhou (#${ticketId}): ${err.message}`);
        await sleep(2000 * attempt);
      } else {
        return { success: false, error: err.message };
      }
    }
  }
  return { success: false, error: "Falhou após 3 tentativas" };
}

function ticketMatchesUnidade(ticket, unidade) {
  if (!unidade) return true;
  const candidates = [
    ticket.unidadeSolicitante,
    ticket.unidade,
    ticket.nomeUnidade,
    ticket["rlc_unidadesCadastradasNav.nome"],
    ticket.navAtendimentos?.["rlc_unidadesCadastradasNav.nome"],
  ].filter(Boolean);
  const target = unidade.nome?.toLowerCase() || "";
  return candidates.some((c) => c.toLowerCase().includes(target));
}

function ticketSemResponsavel(ticket) {
  return !ticket.responsavelAtual && !ticket.idResponsavel && !ticket.responsavel;
}

export async function runBot(bot, cfg) {
  const client = createClient(cfg.session, cfg.authToken);

  const tickets   = await listTicketsInQueue(client, bot.filaOrigemId ?? 2);
  const semResp   = tickets.filter(ticketSemResponsavel);
  const elegiveis = bot.unidade ? semResp.filter((t) => ticketMatchesUnidade(t, bot.unidade)) : semResp;

  if (semResp.length > 0 && elegiveis.length === 0) {
    console.log(`[botRunner] [DEBUG] campos do 1º chamado: ${JSON.stringify(semResp[0])}`);
  }

  // header
  const rows = [
    `Bot: ${bot.nome || "(sem nome)"}`,
    null,
    `Fila de origem   ${bot.filaOrigemId ?? 2}`,
    `Localidade       ${bot.unidade?.nome || "(todas)"}`,
    `Modo             ${bot.apenasMonitorar ? "Monitoramento" : "Delegação"}`,
  ];

  if (!bot.apenasMonitorar) {
    rows.push(`Técnico          ${trunc(bot.tecnico?.nome || "—", 38)}`);
    rows.push(`Fila de destino  ${trunc(bot.nomeFilaDestino || String(bot.filaDestinoId) || "—", 38)}`);
  }

  // summary
  rows.push(null);
  rows.push(`${tickets.length} na fila  ·  ${semResp.length} sem responsável  ·  ${elegiveis.length} elegível(is)`);

  if (!elegiveis.length) {
    rows.push(null);
    rows.push("Nenhum chamado elegível.");
    console.log(buildTable(rows));
    return [];
  }

  rows.push(null);

  if (bot.apenasMonitorar) {
    for (const t of elegiveis) {
      const id   = t.idSolicitacaoServico || t.id;
      const unid = trunc(t.unidadeSolicitante || t.unidade || t.nomeUnidade || "—", 30);
      const sol  = trunc(t.solicitante || t.nomeSolicitante || "—", 30);
      rows.push(`#${id}  ${sol}  ·  ${unid}`);
    }
    rows.push(null);
    rows.push(`${elegiveis.length} monitorado(s)`);
    console.log(buildTable(rows));
    return elegiveis.map((t) => ({ ticketId: t.idSolicitacaoServico || t.id, monitored: true, success: true }));
  }

  // delegation
  const results = [];
  for (const t of elegiveis) {
    const ticketId = t.idSolicitacaoServico || t.id;
    try {
      const res = await tryDelegate(client, ticketId, bot.tecnico, bot.filaDestinoId, bot.nomeFilaDestino);
      results.push({ ticketId, ...res });
      rows.push(res.success
        ? `#${ticketId}  ✓ delegado`
        : `#${ticketId}  ✗ ${trunc(res.error, 38)}`);
    } catch (err) {
      results.push({ ticketId, success: false, error: err.message });
      rows.push(`#${ticketId}  ✗ ${trunc(err.message, 38)}`);
    }
    await sleep(500);
  }

  const ok  = results.filter((r) => r.success).length;
  const err = results.filter((r) => !r.success).length;
  rows.push(null);
  rows.push(`${ok} delegado(s)  ·  ${err} falha(s)`);

  console.log(buildTable(rows));
  return results;
}

const CHECK_INTERVAL_MS = 5000;

export async function initBotRunner() {
  if (global._botRunnerStarted) return;
  global._botRunnerStarted = true;

  const { connectDB } = await import("./mongodb.js");
  const Bot             = (await import("./models/Bot.js")).default;
  const SchedulerConfig = (await import("./models/SchedulerConfig.js")).default;

  console.log(`[botRunner] Iniciado — verifica bots a cada ${CHECK_INTERVAL_MS / 1000}s.`);

  async function tick() {
    try {
      await connectDB();
      const now = new Date();

      const cfg = await SchedulerConfig.findById("global").lean();
      if (!cfg?.session || !cfg?.authToken) return;

      const due = await Bot.find({ ativo: true, proximaExecucao: { $lte: now } });
      if (!due.length) return;

      for (const bot of due) {
        const nextRun = new Date(now.getTime() + bot.intervaloMin * 60 * 1000);

        const claimed = await Bot.findOneAndUpdate(
          { _id: bot._id, proximaExecucao: bot.proximaExecucao },
          { $set: { proximaExecucao: nextRun, ultimaExecucao: now } },
        );
        if (!claimed) continue;

        try {
          await runBot(bot.toObject(), cfg);
        } catch (err) {
          console.error(`[botRunner] bot="${bot.nome}" ERRO: ${err.message}`);
        }
      }
    } catch (err) {
      console.error("[botRunner] Erro no tick:", err.message);
    }
  }

  setInterval(tick, CHECK_INTERVAL_MS);
}
