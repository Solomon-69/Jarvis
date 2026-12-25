// Parts that act on the real Mac by themselves can be switched off by an environment variable. In a test they are off unless the
// test asks for them, however it is started: one run by itself once typed into the app that was in front.
export const isOff = (name) => process.env[name] === "0" || (!!process.env.NODE_TEST_CONTEXT && process.env[name] !== "1");
