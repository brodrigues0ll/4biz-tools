import { connectDB } from "@/lib/mongodb";
import SchedulerConfig from "@/lib/models/SchedulerConfig";
import Schedule from "@/lib/models/Schedule";

export async function GET() {
  try {
    await connectDB();
    const cfg = await SchedulerConfig.findById("global").lean();
    return Response.json({
      session:            cfg?.session   ? "***" : "",
      authToken:          cfg?.authToken ? "***" : "",
      configured:         !!(cfg?.session && cfg?.authToken),
      intervaloLeituraMs: cfg?.intervaloLeituraMs ?? 60000,
      maxSnapshotAgeMs:   cfg?.maxSnapshotAgeMs   ?? 300000,
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    await connectDB();
    const body = await request.json();

    const update = { updatedAt: new Date() };

    // Só atualiza credenciais se enviadas e não-vazias
    if (body.session)    update.session    = body.session;
    if (body.authToken)  update.authToken  = body.authToken;

    // Sempre atualiza intervalos se enviados
    if (body.intervaloLeituraMs != null) update.intervaloLeituraMs = Number(body.intervaloLeituraMs);
    if (body.maxSnapshotAgeMs   != null) update.maxSnapshotAgeMs   = Number(body.maxSnapshotAgeMs);

    await SchedulerConfig.findByIdAndUpdate("global", update, { upsert: true });

    // Propaga credenciais para agendamentos somente se foram atualizadas
    if (update.session && update.authToken) {
      await Schedule.updateMany({}, { $set: { session: update.session, authToken: update.authToken } });
    }

    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
