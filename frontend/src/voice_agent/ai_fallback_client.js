import {api} from "../api/client";

// Optional Gemini fallback for answers that local speech parsers cannot resolve.
// The caller must check the returned value against its current state and live API data.
export async function interpretAnswer(step, utterance, options = []) {
  try {
    return await api("/voice-booking/interpret", {
      method: "POST",
      body: JSON.stringify({step, utterance, options}),
    });
  } catch {
    return {step, status: "unavailable", value: ""};
  }
}

