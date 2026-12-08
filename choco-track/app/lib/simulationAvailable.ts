/**
 * Simulated sales exist only where the server is started with SIMULATE_SALES=1 (./start.sh does this for the dev app).
 * The production stack never sets it, so there the panel is not offered and the server refuses to save or use a simulation.
 */
export const simulationAvailable = (env: Readonly<Record<string, string | undefined>> = process.env): boolean => env.SIMULATE_SALES === '1';
