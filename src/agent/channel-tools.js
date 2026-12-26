// What a deciding agent is offered over the channel (channel.js serves it; src/fast/tools.js says the same in fewer words).
import { RELEASE_TOOL } from "../claude-control.js";
import { TOOLS } from "../tools.js";
import { SETTINGS_HELP, WEB } from "./tools.js";
import { BAR_HELP, BAR_PROPERTIES } from "./bar.js";
import { PLACE_HELP, PLACE_PROPERTIES } from "./barplace.js";
import { APP_SETTINGS_HELP, APP_SETTINGS_PROPERTIES } from "./appsettings.js";
import { PRODUCT_DOCS_HELP, PRODUCT_DOCS_PROPERTIES } from "./product-docs.js";
import { TOGETHER_TOOL } from "./together.js";
import { FORWARD_POINTS_HELP, FORWARD_POINTS_PROPERTIES } from "../point/agent-tool.js";
import { MARK_HELP, MARK_PROPERTIES } from "../point/mark.js";
import { nativeTools } from "./native-tools/index.js";

// The tools that do a whole job in one call without the screen (native-tools/). A deciding agent has them beside observe and act.
export const DIRECT = new Set(["notes", "new_note", "files", "calendar", "document", "check_dates", "calculate", "reminders", "mac_settings", "system_appearance", "system_popup", "shortcuts", "in_front", "remember", "run_command"]);

export const CHANNEL_TOOLS = [
  ...TOOLS.filter((t) => t !== RELEASE_TOOL), // giving the Mac back is for agents from outside
  TOGETHER_TOOL,
  {
    name: "open_app",
    description: "Launch an app in the background (it is not brought to the front unless front: true, which only the user may ask for). " +
      "In a browser, url opens a website and search searches the web for words: the browser shows the page (Chrome and Edge come to the front), and the result says which page it shows. Each url gets its own tab: no cmd+t. " +
      "Use it to search or open a site (在浏览器搜索 X, 打开 X 网站) instead of typing into the address bar, where a Return in a background browser may load nothing. " +
      "An email draft is one call: app Mail, url mailto:ADDRESS?subject=...&body=... (percent-encoded, %0A for a new line). It stays open unsent.",
    inputSchema: { type: "object", required: ["app"], properties: { app: { type: "string", description: "Bundle id, app name or .app path" }, front: { type: "boolean" }, ...WEB } },
  },
  { name: "open_settings", description: SETTINGS_HELP, inputSchema: { type: "object", properties: {} } },
  { name: "resize_bar", description: BAR_HELP, inputSchema: { type: "object", properties: BAR_PROPERTIES } },
  { name: "place_bar", description: PLACE_HELP, inputSchema: { type: "object", required: ["target"], properties: PLACE_PROPERTIES } },
  { name: "change_settings", description: APP_SETTINGS_HELP, inputSchema: { type: "object", properties: APP_SETTINGS_PROPERTIES } },
  { name: "product_docs", description: PRODUCT_DOCS_HELP, inputSchema: { type: "object", properties: PRODUCT_DOCS_PROPERTIES } },
  { name: "forward_points", description: FORWARD_POINTS_HELP, inputSchema: { type: "object", properties: FORWARD_POINTS_PROPERTIES } },
  { name: "mark_screen", description: MARK_HELP, inputSchema: { type: "object", properties: MARK_PROPERTIES } },
  ...nativeTools().map((t) => t.function).filter((f) => DIRECT.has(f.name)).map((f) => ({ name: f.name, description: f.description, inputSchema: f.parameters })),
  {
    name: "reply",
    description: "Answer the command bar user for the task run_id: one or two short sentences in the user's language. Call it once, when the task is done or cannot be done. " +
      "done: true only when the whole task is done and the app shows it; false when any part was not done (an act failed or was refused), and then text says what was not done and why. " +
      "standby: true then keeps waiting for the user's next command-bar words (about 2 minutes) and returns them as this call's result, so a follow-up starts at once.",
    inputSchema: { type: "object", required: ["run_id", "text"], properties: { run_id: { type: "string" }, text: { type: "string" }, done: { type: "boolean" }, standby: { type: "boolean" } } },
  },
];
