import axios from "axios";

const REAL_URL = "/4biz/serviceRequestIncident/serviceRequestIncident.load";

function makeClient(session, authToken) {
  return axios.create({
    baseURL: "https://nav.4biz.one/4biz",
    headers: {
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7",
      "Cache-Control": "no-transform, no-store, no-cache, must-revalidate, post-check=0, pre-check=0",
      Connection: "keep-alive",
      "Content-Type": "application/json",
      DNT: "1",
      Origin: "https://nav.4biz.one",
      Pragma: "no-cache",
      Referer: "https://nav.4biz.one/4biz/pages/serviceRequestIncident/serviceRequestIncident.load?iframe=true",
      "Sec-Fetch-Dest": "empty",
      "Sec-Fetch-Mode": "cors",
      "Sec-Fetch-Site": "same-origin",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36",
      "X-Requested-With": "XMLHttpRequest",
      "sec-ch-ua": '"Google Chrome";v="149", "Chromium";v="149", "Not)A;Brand";v="24"',
      "sec-ch-ua-mobile": "?0",
      "sec-ch-ua-platform": '"Windows"',
      charset: "UTF-8",
      encoding: "UTF-8",
      Cookie: session ? `SESSION=${session}; HYPER-AUTH-TOKEN=${authToken}` : `HYPER-AUTH-TOKEN=${authToken}`,
    },
  });
}

async function fetchTicketInfo(client, ticketId) {
  const { data } = await client.post(
    "/rest/citajax/ticket/serviceRequestIncident/atualizarLista",
    {
      object: {
        paginaSelecionada: 1,
        palavraChave: "",
        idSolicitacao: ticketId,
        idTipo: -1,
        idContrato: -1,
        idGrupoAtual: -1,
        tarefaAtual: "Todos",
        exibicao: "",
        tipoVisualizacao: "",
        exibicaoSubSolicitacoes: false,
        ordenarPor: "NSolicitacao",
        itensPorPagina: 10,
        totalize: false,
      },
      realUrl: REAL_URL,
    },
  );
  const ticket = (data.requests || []).find((t) => t.id === ticketId);
  if (!ticket) throw new Error(`Chamado #${ticketId} não encontrado ou sem permissão`);
  return ticket;
}

const PROJECT_EMPTY = {
  idProjeto: null, nome: null, processo: null, idProcesso: null, nomeProcesso: null,
  descricaoProcesso: null, nomeGestor: null, progresso: null, tipoProjeto: null,
  dataCriacao: null, criadoPor: null, dataAlteracao: null, alteradoPor: null,
  excluidoPor: null, motivoExclusao: null, origem: null, dataFim: null,
  existeLinhaBaseAtiva: null, existeTarefas: null, tarefaDTOs: null,
  tarefaLigacaoDTOs: null, idProjetoTemplate: null, projetoBasesConhecimento: null,
  idRequisicaoMudanca: null,
};

const EVENT_EMPTY = {
  id: null, classification: null, date: null, host: null, managed: null, tool: null, category: null, epls: null,
};

function buildSla(prazohh, prazomm) {
  if (prazohh == null && prazomm == null) return null;
  const h = String(prazohh ?? 0);
  const m = String(prazomm ?? 0).padStart(2, "0");
  return `${h}:${m}`;
}

async function restoreFullTicket(client, ticket) {
  const { data } = await client.post(
    "/rest/citajax/ticket/serviceRequestIncident/checkExecutionPermissionAndRestoreRequest",
    {
      object: {
        idSolicitacaoServico: String(ticket.id),
        idItemTrabalho: String(ticket.idItemTrabalho),
        view: false,
        advancedSearch: false,
        reclassificar: "N",
        commentMode: false,
      },
      realUrl: REAL_URL,
    },
  );
  return data;
}

// Completa o objeto restaurado com os campos que a tela normalmente acrescenta
// (via chamadas paralelas de getRelatedKnowledges, getRelatedConfigurationItems etc.)
// antes de enviar para reativaSolicitacao.
function completeTicketObject(base) {
  return {
    ...base,
    categoria: base.categoria ?? 4,
    configurationItems: base.configurationItems ?? [],
    enviaEmailCriacao: true,
    enviaEmailFinalizacao: true,
    enviaEmailAcoes: true,
    project: base.project ?? PROJECT_EMPTY,
    event: base.event ?? EVENT_EMPTY,
    knowledges: base.knowledges ?? [],
    problems: base.problems ?? [],
    changes: base.changes ?? [],
    releases: base.releases ?? [],
    tasks: base.tasks ?? [],
    signatures: base.signatures ?? [],
    relatedRequests: base.relatedRequests ?? [],
    subRequests: base.subRequests ?? [],
    interestedPartsRequestDTOs: base.interestedPartsRequestDTOs ?? [],
    groupList: base.groupList ?? [],
    userList: base.userList ?? [],
    arrayEmail: base.arrayEmail ?? [],
    interestedPartsDeletedIds: base.interestedPartsDeletedIds ?? [],
    relatedWorkarounds: base.relatedWorkarounds ?? [],
    listUserConfigurationItems: base.listUserConfigurationItems ?? [],
    sla: base.sla ?? buildSla(base.prazohh, base.prazomm),
    view: false,
    commentMode: false,
    dzUuid: base.dzUuid ?? null,
  };
}

async function reactivateTicket(client, ticket) {
  // Passo 1: valida acesso concorrente (objeto reduzido, igual ao fluxo de encerramento)
  await client.post(
    "/rest/citajax/ticket/serviceRequestIncident/validateConcurrentAccess",
    {
      object: {
        id: ticket.id,
        idItemTrabalho: ticket.idItemTrabalho,
        idUsuarioResponsavelAtual: ticket.idUsuarioResponsavelAtual,
        dtLastModification: ticket.dtLastModification,
      },
      realUrl: REAL_URL,
    },
  );

  // Passo 2: recupera o objeto completo do chamado (estado "restaurado" pela tela)
  const restored = await restoreFullTicket(client, ticket);
  const fullObject = completeTicketObject(restored);

  // Passo 3: valida novamente com o objeto completo, replicando o fluxo da tela
  await client.post(
    "/rest/citajax/ticket/serviceRequestIncident/validateConcurrentAccess",
    { object: fullObject, realUrl: REAL_URL },
  );

  // Passo 4: reativa
  try {
    const { data } = await client.post(
      "/rest/citajax/ticket/serviceRequestIncident/reativaSolicitacao",
      { object: fullObject, realUrl: REAL_URL },
    );
    return data;
  } catch (err) {
    if (err.response) {
      const d = err.response.data;
      const msg = d?.message || d?.localizedMessage || d?.detailMessage || "";
      throw new Error(`[reativação] HTTP ${err.response.status}: ${msg || JSON.stringify(d).slice(0, 300)}`);
    }
    throw new Error(`[reativação] ${err.message}`);
  }
}

export async function POST(request) {
  const { session, authToken, ticketIds } = await request.json();

  if (!authToken) {
    return Response.json({ error: "HYPER-AUTH-TOKEN obrigatório." }, { status: 400 });
  }
  if (!ticketIds?.length) {
    return Response.json({ error: "Nenhum chamado informado." }, { status: 400 });
  }

  const client = makeClient(session, authToken);

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const send = (payload) => controller.enqueue(enc.encode(`data: ${JSON.stringify(payload)}\n\n`));

      for (let i = 0; i < ticketIds.length; i++) {
        const ticketId = ticketIds[i];
        try {
          const ticket = await fetchTicketInfo(client, ticketId);
          await reactivateTicket(client, ticket);
          send({ index: i, ticketId, success: true });
        } catch (err) {
          const detail = err.response
            ? `HTTP ${err.response.status}: ${JSON.stringify(err.response.data).slice(0, 3000)}`
            : err.message;
          send({ index: i, ticketId, success: false, error: detail });
        }
        if (i < ticketIds.length - 1) await new Promise((r) => setTimeout(r, 600));
      }

      send({ done: true });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
