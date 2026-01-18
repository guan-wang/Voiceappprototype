import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as kv from "./kv_store.tsx";

const app = new Hono();

// Enable logger
app.use('*', logger(console.log));

// Enable CORS for all routes and methods
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Health check endpoint
app.get("/make-server-8f458ee1/health", (c) => {
  return c.json({ status: "ok" });
});

// Generate ephemeral token for OpenAI Realtime API
app.post("/make-server-8f458ee1/session", async (c) => {
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  
  if (!apiKey) {
    console.log("Error: OpenAI API key not found");
    return c.json({ error: "OpenAI API key not configured" }, 500);
  }

  try {
    console.log("Creating ephemeral session...");
    const response = await fetch('https://api.openai.com/v1/realtime/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-realtime-preview-2024-12-17',
        voice: 'alloy',
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.log("OpenAI session creation error:", response.status, error);
      return c.json({ error: "Session creation failed", details: error }, response.status);
    }

    const session = await response.json();
    console.log("Created ephemeral session successfully");
    return c.json(session);
  } catch (error) {
    console.log("Error creating session:", error);
    return c.json({ error: "Session creation failed", details: String(error) }, 500);
  }
});

Deno.serve(app.fetch);