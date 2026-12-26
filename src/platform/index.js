// The running operating system's side of the service. Modules ask `platform` instead of testing
// process.platform themselves; darwin.js keeps the macOS behaviour. Jarvis ships for macOS only.
import { darwin } from "./darwin.js";

export const platform = darwin;
export { darwin };
