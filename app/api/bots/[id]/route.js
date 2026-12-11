import { connectDB } from "@/lib/mongodb";
import Bot from "@/lib/models/Bot";

function calcProximaExecucao(bot, from = new Date()) {
  return new Date(from.getTime() + bot.intervaloMin * 60 * 1000);
}

export async function GET(request, { params }) {
  try {
    await connectDB();
    const { id } = await params;
    const bot = await Bot.findById(id).lean();
    if (!bot) return Response.json({ error: "Não encontrado." }, { status: 404 });
    return Response.json(bot);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  try {
    await connectDB();
    const { id } = await params;
    const body = await request.json();

    const bot = await Bot.findById(id);
    if (!bot) return Response.json({ error: "Não encontrado." }, { status: 404 });

    if (Object.keys(body).length === 1 && body.ativo !== undefined) {
      bot.ativo = body.ativo;
      if (body.ativo) bot.proximaExecucao = calcProximaExecucao(bot);
      await bot.save();
      return Response.json(bot);
    }

    const fields = [
      "nome", "intervaloMin", "filaOrigemId", "unidade",
      "modo", "apenasMonitorar", "filaDestinoId", "nomeFilaDestino", "tecnico", "justificativa",
      "carenciaReativacaoMin",
    ];
    for (const f of fields) {
      if (body[f] !== undefined) bot[f] = body[f];
    }
    if (body.ativo !== undefined) bot.ativo = body.ativo;
    bot.proximaExecucao = calcProximaExecucao(bot);

    await bot.save();
    return Response.json(bot);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    await connectDB();
    const { id } = await params;
    await Bot.findByIdAndDelete(id);
    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
