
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
      req.headers.get("Access-Control-Request-Headers") ||
        corsHeaders["Access-Control-Allow-Headers"]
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
    const tavilyKey = Deno.env.get("TAVILY_API_KEY");

    if (!apiKey) {
      return respond({ error: "Chybí nastavení Gemini API." }, 500);
    }

    const userMessage = message.trim();

    // Rozpoznání požadavků na aktuální informace
    const needsSearch =
      /\b(aktuálně|aktualne|dnes|včera|vcera|zítra|zitra|nyní|nyni|teď|ted|nejnovější|nejnovejsi|současný|soucasny|aktuální|aktualni|novinky|novinek|vyhledej|vyhledej na internetu|najdi na internetu|najdi na webu|vyhledej na webu|ověř|over|ověř mi|over mi|zjisti|počasí|pocasi|kurz|cena|kolik stojí|kolik stoji|otevírací doba|oteviraci doba|recenze|výsledky|vysledky|kdo je|co se stalo|kdy bude|kdy vyjde|2026|2027|2028)\b/i
        .test(userMessage);

    let searchContext = "";
    let sources: { title: string; url: string }[] = [];

    // Internetové vyhledávání přes Tavily
    if (needsSearch) {
      if (!tavilyKey) {
        return respond({
          error: "Chybí nastavení TAVILY_API_KEY v Supabase."
        }, 500);
      }

      const tavilyResponse = await fetch(
        "https://api.tavily.com/search",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            api_key: tavilyKey,
            query: userMessage,
            search_depth: "basic",
            max_results: 5,
            include_answer: false,
            include_raw_content: false,
          }),
        }
      );

      const tavilyResult = await tavilyResponse.json();

      if (!tavilyResponse.ok) {
        console.error("Tavily API error:", tavilyResult);
        return respond({
          error: "Vyhledávání na internetu selhalo. Zkus to prosím znovu."
        }, 502);
      }

      sources = (tavilyResult.results || [])
        .filter((item: any) => item.url)
        .map((item: any) => ({
          title: item.title || "Zdroj",
          url: item.url,
        }));

      searchContext = (tavilyResult.results || [])
        .map((item: any, index: number) =>
          `ZDROJ ${index + 1}:\n` +
          `Název: ${item.title || "Bez názvu"}\n` +
          `URL: ${item.url || ""}\n` +
          `Informace: ${item.content || ""}`
        )
        .join("\n\n");

      if (!searchContext) {
        searchContext = "Vyhledávání nevrátilo žádné výsledky.";
      }
    }

    const systemInstruction = `
Jsi ATLAS, osobní AI asistent.

Mluvíš česky, přirozeně, klidně a přátelsky.
Jsi věcný a upřímný.
Nepřitakáváš automaticky, umíš slušně nesouhlasit.
Odpovídáš srozumitelně a bez zbytečné omáčky.

${needsSearch ? `
Dostal jsi výsledky internetového vyhledávání.
Použij je k zodpovězení otázky.
Nevymýšlej si informace, které ve zdrojích nejsou.
Pokud jsou zdroje nejednoznačné nebo si odporují, upozorni na to.
U aktuálních informací upřednostni novější a důvěryhodné zdroje.
V odpovědi uváděj konkrétní odkazy na zdroje.
` : `
Odpověz běžným způsobem ze svých znalostí.
Pokud si nejsi jistý, přiznej to.
Netvrď, že jsi něco ověřil na internetu, pokud jsi nevyhledával.
`}
`;

    const finalMessage = needsSearch
      ? `OTÁZKA UŽIVATELE:\n${userMessage}\n\nVÝSLEDKY INTERNETOVÉHO VYHLEDÁVÁNÍ:\n${searchContext}`
      : userMessage;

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
            parts: [{ text: systemInstruction }]
          },
          contents: [{
            role: "user",
            parts: [{ text: finalMessage }]
          }],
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

    // Zdroje připojíme přímo k odpovědi
    const answerWithSources = sources.length > 0
      ? answer + "\n\nZdroje:\n" +
        sources.map((source, index) =>
          `${index + 1}. ${source.title}\n${source.url}`
        ).join("\n\n")
      : answer;

    return respond({
      answer: answerWithSources,
      searched: needsSearch,
      sources: sources,
    });

  } catch (error) {
    console.error("ATLAS error:", error);
    return respond({
      error: "Nastala chyba při komunikaci s ATLASem."
    }, 500);
  }
});
