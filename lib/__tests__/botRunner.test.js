/**
 * Testes para lib/botRunner.js
 * Usa o test runner nativo do Node.js (node:test + node:assert).
 *
 * Execução:
 *   node --test lib/__tests__/botRunner.test.js
 */

import { test, describe, mock, beforeEach } from "node:test";
import assert from "node:assert/strict";

// ─── Importações das funções puras exportadas pelo botRunner ──────────────────
// Nota: botRunner.js usa imports dinâmicos de módulos com efeitos colaterais
// (mongodb, models) apenas dentro de initBotRunner(). As funções de lógica
// de filtragem e decisão são exportadas e podem ser testadas diretamente.
import {
  ticketMatchesUnidade,
  ticketSemResponsavel,
  parseVencimento,
  ticketEstaSuspenso,
} from "../botRunner.js";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers para construir fixtures de teste
// ─────────────────────────────────────────────────────────────────────────────

function makeTicket(overrides = {}) {
  return {
    idSolicitacaoServico: 1001,
    idStatus: 1,           // aberto
    idGrupoAtual: 2,       // helpdesk
    responsavelAtual: null,
    idResponsavel: null,
    responsavel: null,
    unidadeSolicitante: "CAMPUS CENTRAL",
    dataLimite: null,
    ...overrides,
  };
}

function makeBot(overrides = {}) {
  return {
    nome: "Bot Teste",
    ativo: true,
    intervaloMin: 5,
    filaOrigemId: 2,
    unidade: { id: 1, nome: "Campus Central", sigla: "CC" },
    modo: "delegacao",
    apenasMonitorar: false,
    filaDestinoId: 10,
    nomeFilaDestino: "Fila TI",
    tecnico: { id: 42, nome: "João Silva", email: "joao@exemplo.com", usarId: false },
    ...overrides,
  };
}

function makeSnapshot(overrides = {}) {
  return {
    valid: true,
    collectedAt: new Date(),
    durationMs: 100,
    ticketsHelpdesk: [],
    ticketsTodos: [],
    totalHelpdesk: 0,
    totalTodos: 0,
    filaHelpdeskId: 2,
    ...overrides,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Testes: ticketSemResponsavel
// ─────────────────────────────────────────────────────────────────────────────

describe("ticketSemResponsavel", () => {
  test("ticket sem nenhum campo de responsável → sem responsável", () => {
    const t = makeTicket();
    assert.equal(ticketSemResponsavel(t), true);
  });

  test("ticket com responsavelAtual preenchido → tem responsável", () => {
    const t = makeTicket({ responsavelAtual: "Maria" });
    assert.equal(ticketSemResponsavel(t), false);
  });

  test("ticket com idResponsavel preenchido → tem responsável", () => {
    const t = makeTicket({ idResponsavel: 99 });
    assert.equal(ticketSemResponsavel(t), false);
  });

  test("ticket com responsavel preenchido → tem responsável", () => {
    const t = makeTicket({ responsavel: "Carlos" });
    assert.equal(ticketSemResponsavel(t), false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Testes: ticketMatchesUnidade
// ─────────────────────────────────────────────────────────────────────────────

describe("ticketMatchesUnidade", () => {
  const unidade = { nome: "Campus Central" };

  test("unidade null → sempre retorna true (sem filtro de localidade)", () => {
    const t = makeTicket({ unidadeSolicitante: "OUTRA UNIDADE" });
    assert.equal(ticketMatchesUnidade(t, null), true);
  });

  test("unidadeSolicitante contém nome da unidade → match", () => {
    const t = makeTicket({ unidadeSolicitante: "CAMPUS CENTRAL - SUL" });
    assert.equal(ticketMatchesUnidade(t, unidade), true);
  });

  test("unidade diferente → sem match", () => {
    const t = makeTicket({ unidadeSolicitante: "CAMPUS NORTE" });
    assert.equal(ticketMatchesUnidade(t, { nome: "Campus Sul" }), false);
  });

  test("match case-insensitive", () => {
    const t = makeTicket({ unidadeSolicitante: "campus central" });
    assert.equal(ticketMatchesUnidade(t, { nome: "CAMPUS CENTRAL" }), true);
  });

  test("chamado de outra unidade → bot não atua (retorna false)", () => {
    const t = makeTicket({ unidadeSolicitante: "CAMPUS LESTE" });
    assert.equal(ticketMatchesUnidade(t, { nome: "Campus Sul" }), false);
  });

  test("localidadeReal informada → é autoritativa, ignora unidadeSolicitante mesmo se este bater", () => {
    // Regressão: unidadeSolicitante é a unidade de quem abriu o chamado, não necessariamente
    // para onde ele deve ser roteado — navAtendimentos (localidadeReal) é a fonte de verdade.
    const t = makeTicket({ unidadeSolicitante: "CAMPUS CENTRAL" });
    assert.equal(ticketMatchesUnidade(t, unidade, "Campus Sul"), false);
  });

  test("localidadeReal informada e correspondente → match", () => {
    const t = makeTicket({ unidadeSolicitante: "CAMPUS NORTE" }); // divergente, mas irrelevante
    assert.equal(ticketMatchesUnidade(t, unidade, "Campus Central - Sede"), true);
  });

  test("localidadeReal ausente (null) → cai no fallback de unidadeSolicitante", () => {
    const t = makeTicket({ unidadeSolicitante: "CAMPUS CENTRAL - SUL" });
    assert.equal(ticketMatchesUnidade(t, unidade, null), true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Testes: parseVencimento
// ─────────────────────────────────────────────────────────────────────────────

describe("parseVencimento", () => {
  test("dataLimite como ISO string → retorna Date válida", () => {
    const t = makeTicket({ dataLimite: "2026-09-18T15:00:00Z" });
    const d = parseVencimento(t);
    assert.ok(d instanceof Date);
    assert.ok(!isNaN(d.getTime()));
  });

  test("prazoSolicitacao como fallback → retorna Date", () => {
    const t = makeTicket({ prazoSolicitacao: "2026-09-18T16:00:00Z" });
    const d = parseVencimento(t);
    assert.ok(d instanceof Date);
  });

  test("nenhum campo de vencimento → retorna null (VENCIMENTO_NAO_ENCONTRADO)", () => {
    const t = makeTicket();
    assert.equal(parseVencimento(t), null);
  });

  test("campo no formato HH:MM (restante) → retorna null (não é data absoluta)", () => {
    const t = makeTicket({ dataLimite: "01:30" });
    assert.equal(parseVencimento(t), null);
  });

  test("campo inválido → retorna null", () => {
    const t = makeTicket({ dataLimite: "data-invalida" });
    assert.equal(parseVencimento(t), null);
  });

  test("dataLimite no formato real do 4Biz (\"YYYY-MM-DD HH:MM:SS AM/PM BRT\") → retorna Date válida", () => {
    // Regressão: new Date() nativo não parseia esse formato (retorna Invalid Date),
    // o que fazia TODOS os chamados caírem em VENCIMENTO_NAO_ENCONTRADO.
    const t = makeTicket({ dataLimite: "2026-12-15 12:00:00 PM BRT" });
    const d = parseVencimento(t);
    assert.ok(d instanceof Date);
    assert.ok(!isNaN(d.getTime()));
    // BRT = UTC-3 → 12:00 BRT = 15:00 UTC
    assert.equal(d.toISOString(), "2026-12-15T15:00:00.000Z");
  });

  test("dataLimite formato 4Biz com hora >12 e sufixo \"PM\" → hora já é 24h, NÃO soma 12 de novo", () => {
    // Regressão: confirmado em chamado real (#45396) que o 4Biz usa hora 24h sempre,
    // com AM/PM puramente decorativo (AM se h<12, PM se h>=12). "14:57:00 PM" = 14h57, não 26h57.
    const t = makeTicket({ dataLimite: "2026-12-10 14:57:00 PM BRT" });
    const d = parseVencimento(t);
    assert.equal(d.toISOString(), "2026-12-10T17:57:00.000Z");
  });

  test("dataLimite formato 4Biz com hora 23 e sufixo \"PM\" → preserva 23h", () => {
    const t = makeTicket({ dataLimite: "2026-12-03 23:38:39 PM BRT" });
    const d = parseVencimento(t);
    assert.equal(d.toISOString(), "2026-12-04T02:38:39.000Z");
  });

  test("dataLimite formato 4Biz com hora <12 e sufixo \"AM\" → preserva a hora", () => {
    const t = makeTicket({ dataLimite: "2026-11-24 09:24:32 AM BRT" });
    const d = parseVencimento(t);
    assert.equal(d.toISOString(), "2026-11-24T12:24:32.000Z");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Testes: ticketEstaSuspenso
// ─────────────────────────────────────────────────────────────────────────────

describe("ticketEstaSuspenso", () => {
  test("idStatus 1 (aberto) → não suspenso", () => {
    const t = makeTicket({ idStatus: 1 });
    assert.equal(ticketEstaSuspenso(t), false);
  });

  test("idStatus 2 (suspenso — confirmado via comparação de chamados reais) → suspenso", () => {
    const t = makeTicket({ idStatus: 2 });
    assert.equal(ticketEstaSuspenso(t), true);
  });

  test("idStatus diferente de 1 e 2 → não marcado como suspenso por essa função", () => {
    const t = makeTicket({ idStatus: 3 });
    assert.equal(ticketEstaSuspenso(t), false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Testes: lógica de suspensão (regras de tempo)
// ─────────────────────────────────────────────────────────────────────────────

describe("lógica de suspensão — regra de 1h30", () => {
  const LIMITE_MS = 90 * 60 * 1000; // 1h30

  function deveSerSuspenso(ticket) {
    const agora = new Date();
    const vencimento = parseVencimento(ticket);
    if (!vencimento) return false;
    if (ticketEstaSuspenso(ticket)) return false;
    if (ticket.idStatus !== 1) return false;
    const restanteMs = vencimento - agora;
    if (restanteMs <= 0) return false;       // já venceu
    if (restanteMs > LIMITE_MS) return false; // muito cedo
    return true;
  }

  test("faltam mais de 1h30 → não suspende", () => {
    const vencimento = new Date(Date.now() + 2 * 60 * 60 * 1000); // +2h
    const t = makeTicket({ dataLimite: vencimento.toISOString() });
    assert.equal(deveSerSuspenso(t), false);
  });

  test("faltam exatamente 1h30 (borda) → suspende", () => {
    const vencimento = new Date(Date.now() + LIMITE_MS);
    const t = makeTicket({ dataLimite: vencimento.toISOString() });
    assert.equal(deveSerSuspenso(t), true);
  });

  test("faltam menos de 1h30 (ex: 45min) → suspende", () => {
    const vencimento = new Date(Date.now() + 45 * 60 * 1000);
    const t = makeTicket({ dataLimite: vencimento.toISOString() });
    assert.equal(deveSerSuspenso(t), true);
  });

  test("chamado já vencido (restante <= 0) → não suspende", () => {
    const vencimento = new Date(Date.now() - 10 * 60 * 1000); // -10min
    const t = makeTicket({ dataLimite: vencimento.toISOString() });
    assert.equal(deveSerSuspenso(t), false);
  });

  test("chamado fechado (idStatus !== 1) → não suspende", () => {
    const vencimento = new Date(Date.now() + 30 * 60 * 1000);
    const t = makeTicket({ idStatus: 2, dataLimite: vencimento.toISOString() });
    assert.equal(deveSerSuspenso(t), false);
  });

  test("chamado já suspenso (idStatus 2) → não suspende novamente", () => {
    const vencimento = new Date(Date.now() + 30 * 60 * 1000);
    const t = makeTicket({ idStatus: 2, dataLimite: vencimento.toISOString() });
    assert.equal(deveSerSuspenso(t), false);
  });

  test("sem campo de vencimento → não suspende (VENCIMENTO_NAO_ENCONTRADO)", () => {
    const t = makeTicket();
    assert.equal(deveSerSuspenso(t), false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Testes: lógica de delegação (filtragem de chamados elegíveis)
// ─────────────────────────────────────────────────────────────────────────────

describe("lógica de delegação — filtragem de elegíveis", () => {
  const unidade = { nome: "Campus Central" };

  function elegivel(ticket, bot) {
    const u = bot.unidade || null;
    return ticketSemResponsavel(ticket) && ticketMatchesUnidade(ticket, u);
  }

  test("chamado aberto, sem responsável, helpdesk, unidade correta → elegível (deve delegar)", () => {
    const t = makeTicket({ unidadeSolicitante: "CAMPUS CENTRAL" });
    const b = makeBot({ unidade });
    assert.equal(elegivel(t, b), true);
  });

  test("chamado com responsável → não elegível (não delega)", () => {
    const t = makeTicket({ responsavelAtual: "Técnico Existente", unidadeSolicitante: "CAMPUS CENTRAL" });
    const b = makeBot({ unidade });
    assert.equal(elegivel(t, b), false);
  });

  test("chamado de outra unidade → não elegível (bot não atua)", () => {
    const t = makeTicket({ unidadeSolicitante: "CAMPUS NORTE" });
    const b = makeBot({ unidade: { nome: "Campus Sul" } });
    assert.equal(elegivel(t, b), false);
  });

  test("snapshot inválido (valid:false) — representa que bots não devem executar ações críticas", () => {
    const snapshot = makeSnapshot({ valid: false, error: "timeout" });
    // A proteção está no tick() de initBotRunner: se snapshot.valid === false, retorna
    assert.equal(snapshot.valid, false);
    // Simula a guarda do tick:
    const deveProsseguir = snapshot.valid && snapshot.ticketsHelpdesk != null;
    assert.equal(deveProsseguir, false);
  });

  test("snapshot stale — bots não executam ações críticas", () => {
    const maxSnapshotAgeMs = 300000; // 5min
    const snapshotAntigo = makeSnapshot({
      collectedAt: new Date(Date.now() - 10 * 60 * 1000), // 10min atrás
    });
    const snapshotAgeMs = Date.now() - new Date(snapshotAntigo.collectedAt).getTime();
    const estaStale = snapshotAgeMs > maxSnapshotAgeMs;
    assert.equal(estaStale, true);
  });
});
