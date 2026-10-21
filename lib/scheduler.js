import { createClient, createTicket, getTicketItemId, lookupDelegationUserId, delegateTicket } from "./4biz";
import { applyTemplate } from "./template";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const trunc = (s, n = 42) => { const t = String(s ?? ""); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function frequenciaLabel(schedule) {
  switch (schedule.frequencia) {
    case "diaria":  return "Diária";
    case "semanal": return `Semanal (${(schedule.diasSemana || []).map((d) => DIAS[d]).join(", ") || "—"})`;
    case "mensal":  return `Mensal (dia ${schedule.diaMes || 1})`;
    case "anual":   return `Anual (${String(schedule.diaMes || 1).padStart(2, "0")}/${String(schedule.mes || 1).padStart(2, "0")})`;
    default:        return schedule.frequencia || "—";
  }
}

const TABLE_MAX_WIDTH = 80;

function buildTable(rows) {
  const cells = rows.map((r) => {
    if (r === null) return null;
    const s = String(r ?? "");
    return s.length > TABLE_MAX_WIDTH - 4 ? s.slice(0, TABLE_MAX_WIDTH - 5) + "…" : s;
  });
  const width  = Math.max(50, ...cells.filter(Boolean).map((r) => r.length + 4));
  const hr  = () => "├" + "─".repeat(width - 2) + "┤";
  const row = (text) => "│ " + text.padEnd(width - 4) + " │";
  const top = "┌" + "─".repeat(width - 2) + "┐";
  const bot = "└" + "─".repeat(width - 2) + "┘";
  const lines = [top];
  for (const c of cells) lines.push(c === null ? hr() : row(c));
  lines.push(bot);
  return "\n\n" + lines.join("\n\n") + "\n\n";
}

// ── Calcula a próxima execução ────────────────────────────────────────────────

export function calcNextRun(schedule, from = new Date()) {
  const at = (d) => { d.setHours(schedule.hora, schedule.minuto, 0, 0); return d; };

  switch (schedule.frequencia) {
    case "diaria": {
      const c = at(new Date(from));
      if (c > from) return c;
      const next = new Date(from);
      next.setDate(next.getDate() + 1);
      return at(next);
    }
    case "semanal": {
      const dias = [...(schedule.diasSemana || [])].sort();
      if (!dias.length) break;
      for (let i = 0; i <= 7; i++) {
        const c = new Date(from);
        c.setDate(c.getDate() + i);
        at(c);
        if (dias.includes(c.getDay()) && c > from) return c;
      }
      break;
    }
    case "mensal": {
      const day = schedule.diaMes || 1;
      let c = new Date(from.getFullYear(), from.getMonth(), day);
      at(c);
      if (c > from) return c;
      c = new Date(from.getFullYear(), from.getMonth() + 1, day);
      return at(c);
    }
    case "anual": {
      const month = (schedule.mes || 1) - 1;
      const day   = schedule.diaMes || 1;
      let c = new Date(from.getFullYear(), month, day);
      at(c);
      if (c > from) return c;
      c = new Date(from.getFullYear() + 1, month, day);
      return at(c);
    }
  }
  return new Date(from.getTime() + 86400000);
}

// ── Delegação ─────────────────────────────────────────────────────────────────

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
        if (attempt < 3) { await sleep(2000 * attempt); continue; }
        return { success: false, error: msg };
      }

      const userId = tecnico.usarId && tecnico.id
        ? tecnico.id
        : await lookupDelegationUserId(client, ticketId, tecnico.nome);
      if (!userId) {
        return { success: false, error: `Usuário "${tecnico.nome}" não encontrado` };
      }

      await delegateTicket(client, { ticketId, itemId, userId, userName: tecnico.nome, groupId });
      return { success: true };
    } catch (err) {
      console.warn(`[scheduler] tentativa ${attempt}/3 de delegação (#${ticketId}): ${err.message}`);
      if (attempt < 3) await sleep(2000 * attempt);
      else return { success: false, error: err.message };
    }
  }
  return { success: false, error: "Delegação falhou após 3 tentativas" };
}

// ── Executa um agendamento ────────────────────────────────────────────────────

export async function executeSchedule(schedule) {
  const { session, authToken, templateStr, unidades, todasUnidades, patrimonioFixo, tecnico } = schedule;
  const client  = createClient(session, authToken);
  const results = [];
  const nome    = schedule.nome || String(schedule._id);
  const horario = `${String(schedule.hora || 0).padStart(2, "0")}:${String(schedule.minuto || 0).padStart(2, "0")}`;
  const targets = todasUnidades ? [] : (unidades || []);

  const rows = [
    `Agendamento: ${nome}`,
    null,
    `Frequência   ${frequenciaLabel(schedule)}`,
    `Horário      ${horario}`,
    `Técnico      ${trunc(tecnico?.nome || "—", 40)}`,
  ];

  if (todasUnidades) {
    rows.push(null);
    rows.push("⚠  Todas as unidades: não implementado.");
    console.log(buildTable(rows));
    return [{ success: false, error: "Todas as unidades: não implementado" }];
  }

  if (!targets.length) {
    rows.push(null);
    try {
      const payload = applyTemplate(templateStr, { patrimonio: patrimonioFixo || "" });
      const id = await createTicket(client, payload);
      const delegResult = await tryDelegate(client, id, tecnico, payload.idGrupoAtual);
      results.push({ success: true, ticketId: id, delegated: delegResult?.success, delegError: delegResult?.error });
      rows.push(delegResult?.success
        ? `#${id}  [+] criado e delegado`
        : `#${id}  [+] criado  [x] delegacao: ${trunc(delegResult?.error, 24)}`);
    } catch (err) {
      const msg = err.response?.data ? JSON.stringify(err.response.data).slice(0, 200) : err.message;
      results.push({ success: false, error: msg });
      rows.push(`[x] ${trunc(msg, 44)}`);
    }
  } else {
    rows.push(`Unidades     ${targets.length}`);
    rows.push(null);

    for (const unit of targets) {
      const unitLabel = trunc(unit.nome, 28).padEnd(28);
      try {
        const patrimonio = patrimonioFixo || unit.sigla || "";
        let obj = applyTemplate(templateStr, { patrimonio });
        obj.idUnidade = unit.id;
        obj.unidade   = unit.nome;
        const nav = obj.builderObjects?.navAtendimentos;
        if (nav) {
          nav.idUnidadeNav = unit.id;
          nav["rlc_unidadesCadastradasNav.nome"] = unit.nome;
          nav.numeroPatrimonio = patrimonio;
          if (nav.rlc_unidadesCadastradasNav) {
            nav.rlc_unidadesCadastradasNav = {
              ...nav.rlc_unidadesCadastradasNav,
              nome: unit.nome, sigla: unit.sigla,
              idunidade: unit.id, fillColumn: unit.nome, key_0: unit.id,
            };
          }
        }

        const ticketId    = await createTicket(client, obj);
        const delegResult = await tryDelegate(client, ticketId, tecnico, obj.idGrupoAtual);
        results.push({ unit: unit.nome, success: true, ticketId, delegated: delegResult?.success, delegError: delegResult?.error });

        rows.push(delegResult?.success
          ? `${unitLabel}  #${ticketId}  [+]`
          : `${unitLabel}  #${ticketId}  [x] ${trunc(delegResult?.error, 16)}`);
      } catch (err) {
        const msg = err.response?.data ? JSON.stringify(err.response.data).slice(0, 200) : err.message;
        results.push({ unit: unit.nome, success: false, error: msg });
        rows.push(`${unitLabel}  [x] ${trunc(msg, 22)}`);
      }
      await sleep(500);
    }
  }

  const ok     = results.filter((r) => r.success).length;
  const deleg  = results.filter((r) => r.delegated).length;
  const falhas = results.filter((r) => !r.success).length;
  rows.push(null);
  rows.push(targets.length > 0
    ? `${ok} criado(s)  ·  ${deleg} delegado(s)  ·  ${falhas} falha(s)`
    : (results[0]?.success ? "[+] Concluido" : `[x] ${trunc(results[0]?.error, 42)}`));

  console.log(buildTable(rows));
  return results;
}

// ── Inicia o cron ─────────────────────────────────────────────────────────────

const MAX_ATTEMPTS            = 3;
const DELAY_BETWEEN_SCHEDULES = 500;

export async function initScheduler() {
  if (global._schedulerStarted) return;
  global._schedulerStarted = true;

  const cron = (await import("node-cron")).default;
  const { connectDB } = await import("./mongodb");
  const Schedule              = (await import("./models/Schedule")).default;
  const SchedulerConfig       = (await import("./models/SchedulerConfig")).default;
  const SchedulerNotification = (await import("./models/SchedulerNotification")).default;

  console.log("[scheduler] Cron iniciado — verifica a cada minuto.");

  try {
    await connectDB();
    const ativos = await Schedule.find({ ativo: true }).lean();
    if (ativos.length === 0) {
      console.log("[scheduler] Nenhum agendamento ativo.");
    } else {
      const grupos = {};
      for (const s of ativos) {
        const dt    = new Date(s.proximaExecucao);
        const chave = dt.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: process.env.TZ || "America/Sao_Paulo" });
        const qtd   = s.todasUnidades ? 1 : (s.unidades?.length || 1);
        if (!grupos[chave]) grupos[chave] = { dt, total: 0 };
        grupos[chave].total += qtd;
      }
      for (const [chave, { total }] of Object.entries(grupos).sort((a, b) => a[1].dt - b[1].dt)) {
        console.log(`[scheduler] ${total} chamado(s) agendado(s) para ${chave}`);
      }
    }
  } catch (e) {
    console.warn("[scheduler] Erro ao gerar resumo inicial:", e.message);
  }

  cron.schedule("* * * * *", async () => {
    try {
      await connectDB();
      const now = new Date();

      const cfg = await SchedulerConfig.findById("global").lean();
      if (!cfg?.session || !cfg?.authToken) {
        console.warn("[scheduler] Auth não configurada — pulando ciclo.");
        return;
      }

      const due = await Schedule.find({ ativo: true, proximaExecucao: { $lte: now } });
      if (!due.length) return;

      console.log(`[scheduler] ${now.toISOString()}: ${due.length} agendamento(s) vencido(s).`);

      let processados = 0;
      let falhas      = 0;

      for (let i = 0; i < due.length; i++) {
        const schedule = due[i];
        const label    = schedule.nome || String(schedule._id);
        const nextRun  = calcNextRun(schedule, now);

        const claimed = await Schedule.findOneAndUpdate(
          { _id: schedule._id, proximaExecucao: schedule.proximaExecucao },
          { $set: { proximaExecucao: nextRun, ultimaExecucao: now } },
        );
        if (!claimed) continue;

        if (!schedule.tecnico?.nome) {
          console.warn(buildTable([
            `Agendamento: ${label}`,
            null,
            "⚠  Sem técnico responsável — execução ignorada.",
          ]));
          await SchedulerNotification.create({
            scheduleId: schedule._id, scheduleName: label,
            tipo: "sem_tecnico",
            mensagem: `Agendamento "${label}" não foi executado: técnico responsável não definido.`,
          }).catch((e) => console.error("[scheduler] Erro ao criar notificação:", e.message));
          falhas++;
          continue;
        }

        let ok         = false;
        let execResults = [];
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
          try {
            execResults = await executeSchedule({ ...schedule.toObject(), session: cfg.session, authToken: cfg.authToken });
            ok = true;
            processados++;
            break;
          } catch (err) {
            console.warn(`[scheduler] "${label}" tentativa ${attempt}/${MAX_ATTEMPTS}: ${err.message}`);
            if (attempt < MAX_ATTEMPTS) await sleep(1000 * attempt);
          }
        }

        if (!ok) {
          falhas++;
          await SchedulerNotification.create({
            scheduleId: schedule._id, scheduleName: label,
            tipo: "erro_execucao",
            mensagem: `Agendamento "${label}" falhou após ${MAX_ATTEMPTS} tentativas.`,
          }).catch((e) => console.error("[scheduler] Erro ao criar notificação:", e.message));
        } else {
          for (const r of execResults) {
            if (!r.success) {
              await SchedulerNotification.create({
                scheduleId: schedule._id, scheduleName: label,
                tipo: "erro_unidade",
                mensagem: `Chamado não criado para "${r.unit}": ${r.error}`,
              }).catch((e) => console.error("[scheduler] Erro ao criar notificação:", e.message));
            } else if (!r.delegated && r.delegError) {
              await SchedulerNotification.create({
                scheduleId: schedule._id, scheduleName: label,
                tipo: "erro_delegacao",
                mensagem: `Chamado ${r.ticketId} criado mas delegação falhou${r.unit ? ` (${r.unit})` : ""}: ${r.delegError}`,
              }).catch((e) => console.error("[scheduler] Erro ao criar notificação:", e.message));
            }
          }
        }

        if (i < due.length - 1) await sleep(DELAY_BETWEEN_SCHEDULES);
      }

      console.log(`[scheduler] Ciclo concluído: ${processados}/${due.length} executados, ${falhas} falha(s).`);
    } catch (err) {
      console.error("[scheduler] Erro no cron:", err.message);
    }
  });
}
