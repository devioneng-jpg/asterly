export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { initLogger } = await import("braintrust");
  initLogger({ projectName: "Asterly" });
}
