export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { prepareLocalDatabase } = await import("./instrumentation-node");
    await prepareLocalDatabase();
  }
}
