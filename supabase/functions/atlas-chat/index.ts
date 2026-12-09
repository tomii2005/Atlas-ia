
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
  const headers = new Headers(corsHeaders);
  headers.set(
    "Access-Control-Allow-Headers",
    req.headers.get("Access-Control-Request-Headers") || corsHeaders["Access-Control-Allow-Headers"]
  );
  return new Response("ok", { headers });
}

  const respond = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return respond({ error: "Chybí přihlášení." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const token = authHeader.slice(7);

    const authCheck = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${token}`,
      },
    });

    if (!authCheck.ok) {
      return respond({ error: "Přihlášení není platné." }, 401);
    }

    const { message } = await req.json();

    if (typeof message !== "string" || !message.trim()) {
      return respond({ error: "Napiš zprávu." }, 400);
    }

    if (message.length > 8000) {
      return respond({ error: "Zpráva je příliš dlouhá." }, 400);
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return respond({ error: "Chybí nastavení Gemini API." }, 500);
    }

    const geminiResponse = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{
              text: "Jsi ATLAS, osobní AI asistent. Mluvíš česky, přirozeně, klidně a přátelsky. Jsi věcný a upřímný. Nepřitakáváš automaticky, umíš slušně nesouhlasit. Odpovídáš srozumitelně a bez zbytečné omáčky."
            }]
          },
          contents: [{
  role: "user",
  parts: [{ text: message.trim() }]
}],
tools: [{
  google_search: {}
}]
        }),
      }
    );

    const result = await geminiResponse.json();

    if (!geminiResponse.ok) {
  console.error("Gemini API error:", result);
  return respond({
    error: "Gemini chyba " + geminiResponse.status + ": " +
      (result.error?.message || JSON.stringify(result))
  }, 502);
}

    const answer =
      result.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text || "")
        .join("") || "Zatím nemám odpověď.";

    return respond({ answer });

  } catch (error) {
    console.error("ATLAS error:", error);
    return respond({ error: "Nastala chyba při komunikaci s ATLASem." }, 500);
  }
});
