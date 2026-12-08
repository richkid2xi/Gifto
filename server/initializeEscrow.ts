import "dotenv/config";
import { initializeEscrowConfig } from "./solana";

try {
  const result = await initializeEscrowConfig();
  console.info(`Escrow config: ${result.configAddress}`);
  console.info(
    result.signature
      ? `Initialization confirmed: ${result.signature}`
      : "Escrow config is already initialized with the configured authority and treasury.",
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : "Escrow config initialization failed.");
  process.exitCode = 1;
}
