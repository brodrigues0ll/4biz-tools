import { connectDB } from "@/lib/mongodb";
import Bot from "@/lib/models/Bot";

function calcProximaExecucao(bot, from = new Date()) {
  return new Date(from.getTime() + bot.intervaloMin * 60 * 1000);
}

export async function GET() {
  try {
    await connectDB();
    const bots = await Bot.find().sort({ criadoEm: -1 }).lean();
    return Response.json(bots);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    await connectDB();
    const body = await request.json();

    const now = new Date();
    const bot = await Bot.create({
      nome:            body.nome || "",
      ativo:           false,
      intervaloMin:    body.intervaloMin || 5,
      filaOrigemId:    body.filaOrigemId ?? 2,
      unidade:         body.unidade || null,
      modo:            body.modo || "delegacao",
      apenasMonitorar: body.apenasMonitorar ?? false,
      filaDestinoId:   body.filaDestinoId ?? null,
      nomeFilaDestino: body.nomeFilaDestino || "",
      tecnico:         body.tecnico || null,
      justificativa:   body.justificativa || null,
      carenciaReativacaoMin: body.carenciaReativacaoMin ?? 30,
      proximaExecucao: new Date(now.getTime() + (body.intervaloMin || 5) * 60 * 1000),
    });
    return Response.json(bot, { status: 201 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    await connectDB();
    const body = await request.json();

    if (body.toggleAll !== undefined) {
      await Bot.updateMany({}, { $set: { ativo: body.toggleAll } });
      return Response.json({ ok: true });
    }

    return Response.json({ error: "Action inválida." }, { status: 400 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
