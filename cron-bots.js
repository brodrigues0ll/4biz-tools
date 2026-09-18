import { connectDB } from "./lib/mongodb.js";
import { initBotRunner } from "./lib/botRunner.js";

await connectDB();
await initBotRunner();

console.log("[cron-bots] Bots iniciado.");

process.on("SIGTERM", () => { console.log("[cron-bots] Encerrando..."); process.exit(0); });
process.on("SIGINT",  () => { console.log("[cron-bots] Encerrando..."); process.exit(0); });
