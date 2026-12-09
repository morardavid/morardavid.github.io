// Public settings only. Nothing here is secret: an ElevenLabs agent id and an
// Apps Script web app URL are both visible to any visitor's browser anyway.
// Protect them on the server side instead (allowed origins, rate limits, usage caps).
window.SITE_CONFIG = {
  // ElevenLabs Conversational AI agent id, e.g. "agent_01abc...". Leave empty to hide the widget.
  elevenLabsAgentId: "",
  // Google Apps Script web app URL (.../exec) for the summary workflow. Leave empty for demo mode.
  summaryWebhookUrl: "https://script.google.com/macros/s/AKfycbyWm7d7qo8ZVr22VKMxMKb2EY8XmaC47dh8Q1zwPefAbxZq6mVVEXF_Keth3mceTro5/exec"
};
