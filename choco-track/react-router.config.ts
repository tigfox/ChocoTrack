import type { Config } from "@react-router/dev/config";
import { actionOrigins } from "./app/lib/actionOrigins";

export default {
  allowedActionOrigins: [...actionOrigins(process.env)],
} satisfies Config;
