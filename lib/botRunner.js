import {
  createClient,
  getTicketItemId,
  getTicketLocalidade,
  getUltimaReativacao,
  captureTicket,
  lookupDelegationUserId,
  delegateTicket,
  suspendTicket,
} from "./4biz.js";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

const REAL_URL = "/4biz/serviceRequestIncident/serviceRequestIncident.load";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const trunc = (s, n = 42) => {
  const t = String(s ?? "");
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

const TABLE_MAX_WIDTH = 80; // largura máxima da tabela em colunas

function buildTable(rows) {
  const cells = rows.map((r) => {
    if (r === null) return null;
    const s = String(r ?? "");
    return s.length > TABLE_MAX_WIDTH - 4
      ? s.slice(0, TABLE_MAX_WIDTH - 5) + "…"
      : s;
  });
  const width = Math.max(50, ...cells.filter(Boolean).map((r) => r.length + 4));
  const hr = () => "├" + "─".repeat(width - 2) + "┤";
  const row = (text) => "│ " + text.padEnd(width - 4) + " │";
  const top = "┌" + "─".repeat(width - 2) + "┐";
  const bot = "└" + "─".repeat(width - 2) + "┘";
  const lines = [top];
  for (const c of cells) lines.push(c === null ? hr() : row(c));
  lines.push(bot);
  return "\n\n" + lines.join("\n\n") + "\n\n";
}

// ─────────────────────────────────────────────────────────────────────────────
// Ticket filters
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Verifica se o ticket pertence à unidade do bot.
 * Quando `localidadeReal` é informada (vinda de getTicketLocalidade/navAtendimentos — a
 * localidade de fato vinculada ao equipamento/atendimento), ela é a fonte AUTORITATIVA e
 * substitui totalmente os outros candidatos: `unidadeSolicitante` é a unidade de quem abriu
 * o chamado, não necessariamente para onde ele deve ser roteado (podem ser unidades diferentes).
 * Sem `localidadeReal` (ticket não tem navAtendimentos, ou chamada falhou), cai no fallback
 * antigo baseado nos campos já disponíveis no snapshot.
 * @param {object} ticket
 * @param {{nome?: string}} unidade
 * @param {string|null} [localidadeReal]
 * @returns {boolean}
 */
export function ticketMatchesUnidade(ticket, unidade, localidadeReal) {
  if (!unidade) return true;
  const target = unidade.nome?.toLowerCase() || "";

  if (localidadeReal) return localidadeReal.toLowerCase().includes(target);

  const candidates = [
    ticket.unidadeSolicitante,
    ticket.unidade,
    ticket.nomeUnidade,
    ticket["rlc_unidadesCadastradasNav.nome"],
    ticket.navAtendimentos?.["rlc_unidadesCadastradasNav.nome"],
    ticket.navAtendimentos?.rlc_unidadesCadastradasNav?.nome,
  ].filter(Boolean);
  return candidates.some((c) => c.toLowerCase().includes(target));
}

export function ticketSemResponsavel(ticket) {
  return (
    !ticket.responsavelAtual && !ticket.idResponsavel && !ticket.responsavel
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Snapshot global — coleta tickets uma vez para todos os bots
// snapshot fica em memória; não é persistido no MongoDB
// ─────────────────────────────────────────────────────────────────────────────

let currentSnapshot = null;
let proximaLeituraGlobal = 0; // timestamp em ms; 0 = lê imediatamente na primeira vez

/**
 * Busca uma página de tickets da API com suporte a paginação.
 * @param {import('axios').AxiosInstance} client
 * @param {number} filaId  - idGrupoAtual (-1 = todos)
 * @param {number} idStatus - 1 = abertos
 * @returns {Promise<Array>}
 */
async function fetchPaginatedTickets(client, filaId, idStatus) {
  const baseObject = {
    palavraChave: "",
    idSolicitacao: null,
    idTipo: -1,
    idContrato: -1,
    idGrupoAtual: filaId,
    tarefaAtual: "Todos",
    exibicao: "",
    tipoVisualizacao: "",
    exibicaoSubSolicitacoes: "N",
    situacaoSla: "",
    ordenarPor: "NSolicitacao",
    allowCommentOnly: false,
    itensPorPagina: 100,
    idStatus,
    idStatusFluxo: null,
    totalRequests: 0,
    totalize: false,
  };

  const { data: first } = await client.post(
    "/rest/citajax/ticket/serviceRequestIncident/atualizarLista",
    {
      object: { ...baseObject, paginaSelecionada: 1, totalRequests: 0 },
      realUrl: REAL_URL,
    },
  );

  const tickets = [...(first?.requests || [])];
  const total = first?.totalRequests ?? 0;

  if (typeof total !== "number") {
    console.warn(
      "[SNAPSHOT] API não retornou totalRequests — usando apenas primeiros 100 tickets.",
    );
    return tickets;
  }

  const pages = Math.ceil(total / 100);
  for (let p = 2; p <= pages; p++) {
    const { data: page } = await client.post(
      "/rest/citajax/ticket/serviceRequestIncident/atualizarLista",
      {
        object: { ...baseObject, paginaSelecionada: p, totalRequests: total },
        realUrl: REAL_URL,
      },
    );
    tickets.push(...(page?.requests || []));
  }

  return tickets;
}

/**
 * Coleta snapshot global de tickets.
 * Faz duas listagens:
 *   - ticketsHelpdesk: fila helpdesk (filaId), sem responsável, para delegação
 *   - ticketsTodos: todas as filas (idGrupoAtual=-1), abertos, para suspensão
 *
 * NÃO inclui session/authToken no objeto retornado.
 *
 * @param {import('axios').AxiosInstance} client
 * @param {number} helpdeskFilaId
 * @returns {Promise<object>} snapshot
 */
export async function fetchTicketsSnapshot(client, helpdeskFilaId) {
  const startMs = Date.now();
  console.log(
    `[SNAPSHOT] Iniciando leitura global — helpdesk fila=${helpdeskFilaId}, todos os tickets...`,
  );

  try {
    const [ticketsHelpdesk, ticketsTodos] = await Promise.all([
      fetchPaginatedTickets(client, helpdeskFilaId, 1),
      fetchPaginatedTickets(client, -1, 1),
    ]);

    const durationMs = Date.now() - startMs;
    console.log(
      `[SNAPSHOT] Concluído em ${durationMs}ms | helpdesk: ${ticketsHelpdesk.length} tickets | todos: ${ticketsTodos.length} tickets`,
    );

    const semResp = ticketsHelpdesk.filter(ticketSemResponsavel);
    if (semResp.length) {
      const snapshotRows = [
        `Snapshot — ${semResp.length} sem responsável (helpdesk)`,
        null,
        ...semResp.map((t) => {
          const id = t.idSolicitacaoServico || t.id;
          const loc = trunc(
            t.unidadeSolicitante || t.unidade || t.nomeUnidade ||
            t["rlc_unidadesCadastradasNav.nome"] ||
            t.navAtendimentos?.["rlc_unidadesCadastradasNav.nome"] || "—",
            40,
          );
          return `#${id}  ${loc}`;
        }),
      ];
      console.log(buildTable(snapshotRows));
    }

    return {
      valid: true,
      collectedAt: new Date(),
      durationMs,
      ticketsHelpdesk,
      ticketsTodos,
      totalHelpdesk: ticketsHelpdesk.length,
      totalTodos: ticketsTodos.length,
      filaHelpdeskId: helpdeskFilaId,
    };
  } catch (err) {
    console.error(`[SNAPSHOT] ERRO na leitura global: ${err.message}`);
    return { valid: false, error: err.message, collectedAt: new Date() };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Delegação
// ─────────────────────────────────────────────────────────────────────────────

async function tryDelegate(client, ticketId, tecnico, groupId) {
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
        if (attempt < 3) {
          await sleep(2000 * attempt);
          continue;
        }
        return { success: false, error: msg };
      }

      const userId =
        tecnico.usarId && tecnico.id
          ? tecnico.id
          : await lookupDelegationUserId(client, ticketId, tecnico.nome);
      if (!userId)
        return {
          success: false,
          error: `Usuário "${tecnico.nome}" não encontrado`,
        };

      await delegateTicket(client, {
        ticketId,
        itemId,
        userId,
        userName: tecnico.nome,
        groupId,
      });
      return { success: true };
    } catch (err) {
      if (attempt < 3) {
        console.warn(
          `[botRunner] tentativa ${attempt}/3 falhou (#${ticketId}): ${err.message}`,
        );
        await sleep(2000 * attempt);
      } else {
        return { success: false, error: err.message };
      }
    }
  }
  return { success: false, error: "Falhou após 3 tentativas" };
}

/**
 * Resolve a localidade real (navAtendimentos) de um ticket, com cache por snapshot:
 * vários bots processam o mesmo snapshot.ticketsHelpdesk no mesmo ciclo, então sem cache
 * cada bot chamaria restoreTask de novo para o mesmo chamado. O cache vive no próprio
 * objeto snapshot — é descartado automaticamente quando o snapshot é renovado.
 * @param {import('axios').AxiosInstance} client
 * @param {object} snapshot
 * @param {object} ticket
 * @returns {Promise<string|null>}
 */
async function resolveLocalidadeReal(client, snapshot, ticket) {
  if (!snapshot._localidadeCache) snapshot._localidadeCache = new Map();
  const itemId = ticket.idItemTrabalho;
  if (!itemId) return null;
  if (snapshot._localidadeCache.has(itemId)) return snapshot._localidadeCache.get(itemId);

  const loc = await getTicketLocalidade(client, itemId);
  const nome = loc?.nome ?? null;
  snapshot._localidadeCache.set(itemId, nome);
  await sleep(200); // evita rajada de chamadas ao 4Biz
  return nome;
}

// ─────────────────────────────────────────────────────────────────────────────
// runBotDelegacao
// ─────────────────────────────────────────────────────────────────────────────

export async function runBotDelegacao(bot, snapshot, client, modo, startMs) {
  // Usa ticketsHelpdesk do snapshot — sem chamadas HTTP extras
  const tickets = snapshot.ticketsHelpdesk || [];
  const semResp = tickets.filter(ticketSemResponsavel);

  let elegiveis = semResp;
  if (bot.unidade) {
    elegiveis = [];
    for (const t of semResp) {
      const localidadeReal = await resolveLocalidadeReal(client, snapshot, t);
      if (ticketMatchesUnidade(t, bot.unidade, localidadeReal)) elegiveis.push(t);
    }
  }

  const modoLabel = modo === "monitoramento" ? "Monitoramento" : "Delegação";

  const rows = [
    `Bot: ${bot.nome || "(sem nome)"}`,
    null,
    `Fila de origem   ${bot.filaOrigemId ?? 2}`,
    `Localidade       ${bot.unidade?.nome || "(todas)"}`,
    `Modo             ${modoLabel}`,
  ];

  if (modo === "delegacao") {
    rows.push(`Técnico          ${trunc(bot.tecnico?.nome || "—", 38)}`);
    rows.push(
      `Fila de destino  ${trunc(bot.nomeFilaDestino || String(bot.filaDestinoId) || "—", 38)}`,
    );
  }

  rows.push(null);
  rows.push(
    `${tickets.length} na fila  ·  ${semResp.length} sem responsável  ·  ${elegiveis.length} elegível(is)`,
  );

  if (!elegiveis.length) {
    rows.push(null);
    rows.push("Nenhum chamado elegível.");
    console.log(buildTable(rows));
    return [];
  }

  rows.push(null);

  if (modo === "monitoramento") {
    for (const t of elegiveis) {
      const id = t.idSolicitacaoServico || t.id;
      const unid = trunc(
        t.unidadeSolicitante || t.unidade || t.nomeUnidade || "—",
        30,
      );
      const sol = trunc(t.solicitante || t.nomeSolicitante || "—", 30);
      rows.push(`#${id}  ${sol}  ·  ${unid}`);
    }
    rows.push(null);
    rows.push(`${elegiveis.length} monitorado(s)`);
    console.log(buildTable(rows));
    return elegiveis.map((t) => ({
      ticketId: t.idSolicitacaoServico || t.id,
      monitored: true,
      success: true,
    }));
  }

  // delegacao
  const results = [];
  for (const t of elegiveis) {
    const ticketId = t.idSolicitacaoServico || t.id;
    try {
      const res = await tryDelegate(
        client,
        ticketId,
        bot.tecnico,
        bot.filaDestinoId,
      );
      results.push({ ticketId, ...res });
      rows.push(
        res.success
          ? `#${ticketId}  [+] delegado`
          : `#${ticketId}  [x] ${trunc(res.error, 36)}`,
      );
    } catch (err) {
      results.push({ ticketId, success: false, error: err.message });
      rows.push(`#${ticketId}  [x] ${trunc(err.message, 36)}`);
    }
    await sleep(500);
  }

  const ok = results.filter((r) => r.success).length;
  const err = results.filter((r) => !r.success).length;
  rows.push(null);
  rows.push(`${ok} delegado(s)  ·  ${err} falha(s)`);

  console.log(buildTable(rows));
  return results;
}

// ─────────────────────────────────────────────────────────────────────────────
// runBotSuspensao
// ─────────────────────────────────────────────────────────────────────────────

// Set em memória para idempotência dentro do processo (não é fonte de verdade)
const suspensosNesteCiclo = new Set();

const LIMITE_SUSPENSAO_MS = 90 * 60 * 1000; // 1h30

// O 4Biz retorna datas no formato "YYYY-MM-DD HH:MM:SS AM/PM BRT" (ex: "2026-12-15 14:57:00 PM BRT"),
// que o `new Date()` nativo do Node NÃO consegue parsear (retorna Invalid Date). Além disso o sufixo
// AM/PM é só decorativo: a hora já vem em formato 24h (ex: "23:38:39 PM" = 23h, não 11h+12).
// Confirmado comparando vários chamados reais — NUNCA aplicar a conversão de 12h. BRT é fixo em
// UTC-3 (sem horário de verão desde 2019), então convertemos manualmente para ISO com offset.
const DATA_4BIZ_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2}) (AM|PM) BRT$/;

export function parseData4biz(raw) {
  if (typeof raw !== "string") return null;
  const m = raw.trim().match(DATA_4BIZ_RE);
  if (!m) return null;
  const [, Y, Mo, D, H, Mi, S] = m;
  const d = new Date(`${Y}-${Mo}-${D}T${H}:${Mi}:${S}-03:00`);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Tenta extrair a data de vencimento de um ticket.
 * O 4Biz pode retornar o prazo em diferentes campos.
 * @param {object} ticket
 * @returns {Date|null}
 */
export function parseVencimento(ticket) {
  const raw =
    ticket.dataLimite ||
    ticket.prazoSolicitacao ||
    ticket.tempoLimiteAtendimento ||
    null;

  if (!raw) return null;

  // Se for string no formato "HH:MM" restante (ex: "01:45"), não é uma data absoluta
  // — ignoramos pois não podemos calcular a data de vencimento sem a data base
  if (typeof raw === "string" && /^\d{1,2}:\d{2}$/.test(raw.trim()))
    return null;

  const parsed4biz = parseData4biz(raw);
  if (parsed4biz) return parsed4biz;

  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Verifica se o ticket está suspenso.
 * Confirmado via comparação de chamados reais (abertos: idStatus 1; suspensos: idStatus 2).
 * @param {object} ticket
 * @returns {boolean}
 */
export function ticketEstaSuspenso(ticket) {
  return ticket.idStatus === 2;
}

export async function runBotSuspensao(bot, snapshot, client, startMs) {
  // Usa ticketsTodos do snapshot — todos os tickets abertos de todas as filas
  const todos = snapshot.ticketsTodos || [];

  const rows = [
    `Bot: ${bot.nome || "(sem nome)"}`,
    null,
    `Modo             Suspensão`,
    `Localidade       ${bot.unidade?.nome || "(todas)"}`,
  ];

  const agora = new Date();

  let analisados = 0;
  let proxVencimento = 0;
  let suspensos = 0;
  let ignorados = 0;
  let erros = 0;

  const detalhe = [];

  for (const t of todos) {
    const ticketId = t.idSolicitacaoServico || t.id;

    // Filtro: apenas tickets que correspondem à unidade do bot
    if (!ticketMatchesUnidade(t, bot.unidade)) continue;

    // Filtro: apenas abertos (idStatus === 1)
    if (t.idStatus !== 1) {
      ignorados++;
      detalhe.push(
        `#${ticketId}  — ignorado: não está aberto (idStatus=${t.idStatus})`,
      );
      continue;
    }

    // Filtro: não suspender se já está suspenso
    if (ticketEstaSuspenso(t) || suspensosNesteCiclo.has(ticketId)) {
      ignorados++;
      detalhe.push(`#${ticketId}  — ignorado: já suspenso`);
      continue;
    }

    analisados++;

    const vencimento = parseVencimento(t);
    if (!vencimento) {
      ignorados++;
      detalhe.push(`#${ticketId}  — ignorado: VENCIMENTO_NAO_ENCONTRADO`);
      continue;
    }

    const restanteMs = vencimento - agora;

    if (restanteMs <= 0) {
      ignorados++;
      detalhe.push(`#${ticketId}  — ignorado: já vencido`);
      continue;
    }

    if (restanteMs > LIMITE_SUSPENSAO_MS) {
      proxVencimento++;
      continue; // ainda não é hora — sem log individual para não poluir
    }

    // Carência pós-reativação: evita suspender de novo um chamado que acabou de ser
    // reativado (por qualquer técnico, a qualquer momento) para ser finalizado —
    // consulta o histórico real de ocorrências do 4Biz, não um estado nosso.
    const carenciaMin = bot.carenciaReativacaoMin ?? 0;
    if (carenciaMin > 0) {
      const ultimaReativacao = await getUltimaReativacao(client, {
        ticketId,
        itemId: t.idItemTrabalho,
      });
      if (ultimaReativacao) {
        const minsDesdeReativacao = (agora - ultimaReativacao) / 60000;
        if (minsDesdeReativacao < carenciaMin) {
          ignorados++;
          detalhe.push(
            `#${ticketId}  — ignorado: em carência pós-reativação (${Math.round(minsDesdeReativacao)}min)`,
          );
          continue;
        }
      }
    }

    // Suspende
    try {
      // Captura a tarefa na sessão do bot antes de suspender — se ela estiver capturada
      // por outro usuário (ex: já foi delegada para um técnico), a suspensão é aceita (200)
      // mas não persiste no 4Biz sem esse passo.
      await captureTicket(client, t);

      const complemento = (bot.justificativa?.complemento || "Suspensão automática — SLA próximo do vencimento.")
        .replace(/\{\{ticketId\}\}/g, ticketId);
      await suspendTicket(client, {
        ticketId,
        itemId: t.idItemTrabalho,
        idJustificativa: bot.justificativa?.idJustificativa,
        complementoJustificativa: complemento,
      });
      suspensosNesteCiclo.add(ticketId);
      suspensos++;
      const min = Math.round(restanteMs / 60000);
      detalhe.push(`#${ticketId}  [+] suspenso  (restante: ${min}min)`);
    } catch (err) {
      erros++;
      detalhe.push(`#${ticketId}  [x] erro: ${trunc(err.message, 33)}`);
    }

    await sleep(500);
  }

  rows.push(null);
  rows.push(`Analisados:        ${analisados}`);
  rows.push(`Próx. vencimento:  ${proxVencimento}`);
  rows.push(`Suspensos:         ${suspensos}`);
  rows.push(`Ignorados:         ${ignorados}`);
  rows.push(`Erros:             ${erros}`);

  if (detalhe.length) {
    rows.push(null);
    for (const d of detalhe) rows.push(d);
  }

  console.log(buildTable(rows));

  return { suspensos, ignorados, erros, proxVencimento };
}

// ─────────────────────────────────────────────────────────────────────────────
// runBot — dispatcher
// ─────────────────────────────────────────────────────────────────────────────

export async function runBot(bot, snapshot, cfg) {
  const startMs = Date.now();
  const client = createClient(cfg.session, cfg.authToken);
  const modo =
    bot.modo || (bot.apenasMonitorar ? "monitoramento" : "delegacao");

  if (modo === "delegacao" || modo === "monitoramento") {
    return runBotDelegacao(bot, snapshot, client, modo, startMs);
  }
  if (modo === "suspensao") {
    return runBotSuspensao(bot, snapshot, client, startMs);
  }

  console.warn(
    `[botRunner] bot="${bot.nome}" modo desconhecido: "${modo}" — ignorando`,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// initBotRunner — entrypoint do processo cron
// ─────────────────────────────────────────────────────────────────────────────

const CHECK_INTERVAL_MS = 5000;

export async function initBotRunner() {
  if (global._botRunnerStarted) return;
  global._botRunnerStarted = true;

  const { connectDB } = await import("./mongodb.js");
  const BotModel = (await import("./models/Bot.js")).default;
  const SchedulerConfig = (await import("./models/SchedulerConfig.js")).default;

  console.log(
    `[botRunner] Iniciado — verifica bots a cada ${CHECK_INTERVAL_MS / 1000}s.`,
  );

  async function tick() {
    try {
      await connectDB();
      const now = new Date();
      const nowMs = now.getTime();

      const cfg = await SchedulerConfig.findById("global").lean();
      if (!cfg?.session || !cfg?.authToken) return;

      const intervaloLeituraMs = cfg.intervaloLeituraMs ?? 60000;
      const maxSnapshotAgeMs = cfg.maxSnapshotAgeMs ?? 300000;

      // ── Atualizar snapshot se necessário ──
      if (nowMs >= proximaLeituraGlobal) {
        const client = createClient(cfg.session, cfg.authToken);

        // Determina a fila helpdesk: usa a fila padrão 2 (bots de delegação podem ter filas diferentes,
        // mas o snapshot usa uma fila única compartilhada; bots com filaOrigemId diferente podem filtrar depois)
        const helpdeskFilaId = 2;
        currentSnapshot = await fetchTicketsSnapshot(client, helpdeskFilaId);
        proximaLeituraGlobal = nowMs + intervaloLeituraMs;
      }

      // ── Validar snapshot ──
      if (!currentSnapshot || !currentSnapshot.valid) {
        // já logado em fetchTicketsSnapshot
        return;
      }

      const snapshotAgeMs =
        nowMs - new Date(currentSnapshot.collectedAt).getTime();
      if (snapshotAgeMs > maxSnapshotAgeMs) {
        const min = Math.round(snapshotAgeMs / 60000);
        console.warn(
          `[SNAPSHOT] Snapshot desatualizado (${min}min) — bots aguardando próxima leitura`,
        );
        return;
      }

      // ── Executar bots elegíveis ──
      const due = await BotModel.find({
        ativo: true,
        proximaExecucao: { $lte: now },
      });
      if (!due.length) return;

      for (const bot of due) {
        const nextRun = new Date(nowMs + bot.intervaloMin * 60 * 1000);

        // Lock atômico — evita dupla execução em ambientes com múltiplas instâncias
        const claimed = await BotModel.findOneAndUpdate(
          { _id: bot._id, proximaExecucao: bot.proximaExecucao },
          { $set: { proximaExecucao: nextRun, ultimaExecucao: now } },
        );
        if (!claimed) continue;

        try {
          await runBot(bot.toObject(), currentSnapshot, cfg);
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
