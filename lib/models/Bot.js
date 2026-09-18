import mongoose from "mongoose";

const UnidadeSchema = new mongoose.Schema(
  { id: Number, nome: String, sigla: String },
  { _id: false },
);

const TecnicoSchema = new mongoose.Schema(
  { id: Number, nome: String, email: String, usarId: Boolean },
  { _id: false },
);

const BotSchema = new mongoose.Schema({
  nome:            { type: String, default: "" },
  ativo:           { type: Boolean, default: true },
  intervaloMin:    { type: Number, required: true, default: 5 },
  filaOrigemId:    { type: Number, default: 2 },
  unidade:         UnidadeSchema,
  apenasMonitorar: { type: Boolean, default: false },
  filaDestinoId:   { type: Number, default: null },
  nomeFilaDestino: { type: String, default: "" },
  tecnico:         TecnicoSchema,
  ultimaExecucao:  { type: Date, default: null },
  proximaExecucao: { type: Date, required: true },
  criadoEm:        { type: Date, default: Date.now },
});

delete mongoose.models.Bot;
export default mongoose.model("Bot", BotSchema);
