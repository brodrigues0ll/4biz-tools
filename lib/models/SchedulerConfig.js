import mongoose from "mongoose";

const SchedulerConfigSchema = new mongoose.Schema({
  _id:                { type: String, default: "global" },
  session:            { type: String, default: "" },
  authToken:          { type: String, default: "" },
  updatedAt:          { type: Date,   default: Date.now },
  intervaloLeituraMs: { type: Number, default: 60000  }, // intervalo entre leituras globais (padrão 60s)
  maxSnapshotAgeMs:   { type: Number, default: 300000 }, // snapshot mais velho que isso é descartado (padrão 5min)
});

export default mongoose.models.SchedulerConfig ||
  mongoose.model("SchedulerConfig", SchedulerConfigSchema);
