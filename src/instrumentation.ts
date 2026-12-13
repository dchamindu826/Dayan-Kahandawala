/** Runs once when the server starts: background jobs (SMS, absent SMS, clean-up). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    await import("./lib/jobs");
  }
}
