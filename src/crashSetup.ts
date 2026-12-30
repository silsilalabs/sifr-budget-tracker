// Turns crash reporting on as the app starts. Imported first in main.tsx, so
// errors while the rest of the app loads are caught too.
import { App as CapApp } from "@capacitor/app";
import { resolveBackendConfig } from "./backendTypes";
import { installCrashReporter, reportPrepared, setCrashVersion } from "./crashReporter";
import { platformBridge } from "./mobile/platformBridge";

declare const __SIFR_BUILD__: string;

const config = resolveBackendConfig(import.meta.env);
const android = platformBridge.isNativePlatform() && platformBridge.getPlatform() === "android";

if (config?.kind === "supabase") {
  installCrashReporter({
    supabaseUrl: config.url,
    key: config.anonKey,
    platform: android ? "android" : "web",
    version: typeof __SIFR_BUILD__ === "string" ? __SIFR_BUILD__ : "dev",
  });
  if (android) {
    void CapApp.getInfo()
      .then((info) => setCrashVersion(info.version))
      .catch(() => undefined)
      .then(() => platformBridge.takeCrashReports())
      .then((reports) => reports.forEach(reportPrepared));
  }
}
