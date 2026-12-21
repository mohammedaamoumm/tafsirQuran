// Catch-all for the Express API (tafsir, tafsir-speech, reader-state,
// tafsir-audio, health). Specific functions (alkouchi, tts) win first.
import serverModule from "../server.js";

export default serverModule.app;
