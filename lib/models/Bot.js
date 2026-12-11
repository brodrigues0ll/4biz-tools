import mongoose from "mongoose";

const UnidadeSchema = new mongoose.Schema(
  { id: Number, nome: String, sigla: String },
  { _id: false },
);

const TecnicoSchema = new mongoose.Schema(
  { id: Number, nome: String, email: String, usarId: Boolean },
  { _id: false },
);

const JustificativaSchema = new mongoose.Schema(
  { idJustificativa: Number, complemento: String },
  { _id: false },
);

const BotSchema = new mongoose.Schema({
  nome:            { type: String, default: "" },
  ativo:           { type: Boolean, default: true },
  intervaloMin:    { type: Number, required: true, default: 5 },
  filaOrigemId:    { type: Number, default: 2 },
  unidade:         UnidadeSchema,
  modo:            { type: String, enum: ["delegacao", "suspensao", "monitoramento"], default: "delegacao" },
  apenasMonitorar: { type: Boolean, default: false }, // mantido por compatibilidade; modo é fonte de verdade
  filaDestinoId:   { type: Number, default: null },
  nomeFilaDestino: { type: String, default: "" },
  tecnico:         TecnicoSchema,
  justificativa:   JustificativaSchema, // usado apenas no modo suspensão
  carenciaReativacaoMin: { type: Number, default: 30 }, // usado apenas no modo suspensão
  ultimaExecucao:  { type: Date, default: null },
  proximaExecucao: { type: Date, required: true },
  criadoEm:        { type: Date, default: Date.now },
});

delete mongoose.models.Bot;
export default mongoose.model("Bot", BotSchema);
