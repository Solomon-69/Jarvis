// What both halves of a delegated run use: the log name of bridge calls and the shape of a text tool result.
export const CLIENT = "claude-code-channel"; // log name of calls that come through the bridge
export const text = (t, isError = false) => ({ content: [{ type: "text", text: t }], ...(isError && { isError: true }) });
