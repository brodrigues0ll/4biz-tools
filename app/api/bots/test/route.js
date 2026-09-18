import { connectDB } from "@/lib/mongodb";
import SchedulerConfig from "@/lib/models/SchedulerConfig";
import { createClient } from "@/lib/4biz";

const REAL_URL = "/4biz/serviceRequestIncident/serviceRequestIncident.load";

export async function POST(request) {
  try {
    await connectDB();
    const { filaOrigemId, unidade } = await request.json();

    const cfg = await SchedulerConfig.findById("global").lean();
    if (!cfg?.session || !cfg?.authToken) {
      return Response.json({ error: "Credenciais não configuradas. Configure em Bots → ⚙" }, { status: 400 });
    }

    const client = createClient(cfg.session, cfg.authToken);
    const { data } = await client.post(
      "/rest/citajax/ticket/serviceRequestIncident/atualizarLista",
      {
        object: {
          paginaSelecionada: 1, palavraChave: "", idSolicitacao: null,
          idTipo: -1, idContrato: -1, idGrupoAtual: filaOrigemId ?? 2, tarefaAtual: "Todos",
          exibicao: "", tipoVisualizacao: "", exibicaoSubSolicitacoes: "N",
          situacaoSla: "", ordenarPor: "NSolicitacao", allowCommentOnly: false,
          itensPorPagina: 100, idStatus: 1, idStatusFluxo: null,
          totalRequests: 0, totalize: false,
        },
        realUrl: REAL_URL,
      },
    );

    const tickets = data?.requests || [];
    const semResp = tickets.filter((t) => !t.responsavelAtual && !t.idResponsavel && !t.responsavel);

    let elegiveis = semResp;
    if (unidade?.nome) {
      const target = unidade.nome.toLowerCase();
      elegiveis = semResp.filter((t) => {
        const candidates = [
          t.unidadeSolicitante, t.unidade, t.nomeUnidade,
          t["rlc_unidadesCadastradasNav.nome"],
        ].filter(Boolean);
        return candidates.some((c) => c.toLowerCase().includes(target));
      });
    }

    return Response.json({
      total: tickets.length,
      semResponsavel: semResp.length,
      elegiveis: elegiveis.map((t) => ({
        id: t.idSolicitacaoServico || t.id,
        solicitante: t.solicitante || t.nomeSolicitante || "—",
        unidade: t.unidadeSolicitante || t.unidade || t.nomeUnidade || "—",
      })),
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
