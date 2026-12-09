
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
};

const GEMINI_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";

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
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });

  try {
    // 1. Ověření přihlášení

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return respond({ error: "Chybí přihlášení." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY");
    const token = authHeader.slice(7);

    if (!supabaseUrl || !supabaseKey) {
      return respond({
        error: "Chybí nastavení Supabase.",
      }, 500);
    }

    const restHeaders = {
      apikey: supabaseKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    const authCheck = await fetch(
      `${supabaseUrl}/auth/v1/user`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (!authCheck.ok) {
      return respond({
        error: "Přihlášení není platné.",
      }, 401);
    }

    const authUser = await authCheck.json();
    const userId = authUser.id;

    if (!userId) {
      return respond({
        error: "Nepodařilo se ověřit uživatele.",
      }, 401);
    }

    // 2. Kontrola vstupních údajů

    const body = await req.json();
    const message = body.message;
    const conversationId = body.conversation_id;

    if (
      typeof message !== "string" ||
      !message.trim()
    ) {
      return respond({ error: "Napiš zprávu." }, 400);
    }

    if (message.length > 8000) {
      return respond({
        error: "Zpráva je příliš dlouhá.",
      }, 400);
    }

    if (
      typeof conversationId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        conversationId
      )
    ) {
      return respond({
        error: "Chybí platné ID rozhovoru.",
      }, 400);
    }

    const userMessage = message.trim();

    // 3. Ověření, že rozhovor patří přihlášenému uživateli

    const conversationUrl =
      `${supabaseUrl}/rest/v1/conversations` +
      `?id=eq.${encodeURIComponent(conversationId)}` +
      `&user_id=eq.${encodeURIComponent(userId)}` +
      "&select=id,title";

    const conversationResponse = await fetch(
      conversationUrl,
      { headers: restHeaders }
    );

    if (!conversationResponse.ok) {
      console.error(
        "Chyba kontroly rozhovoru:",
        await conversationResponse.text()
      );

      return respond({
        error: "Nepodařilo se ověřit rozhovor.",
      }, 500);
    }

    const conversations = await conversationResponse.json();

    if (!conversations.length) {
      return respond({
        error: "Tento rozhovor neexistuje nebo k němu nemáš přístup.",
      }, 403);
    }

    const conversation = conversations[0];

    // 4. Načtení dlouhodobé paměti

    const memoryUrl =
      `${supabaseUrl}/rest/v1/memories` +
      `?user_id=eq.${encodeURIComponent(userId)}` +
      "&select=content,category" +
      "&order=created_at.desc&limit=30";

    const memoryResponse = await fetch(
      memoryUrl,
      { headers: restHeaders }
    );

    let userMemories: any[] = [];

    if (memoryResponse.ok) {
      userMemories = await memoryResponse.json();
    } else {
      console.error(
        "Chyba načítání paměti:",
        await memoryResponse.text()
      );
    }

    // 5. Aktuální datum a čas

    const now = new Date();

    const currentDate = new Intl.DateTimeFormat("cs-CZ", {
      timeZone: "Europe/Prague",
      dateStyle: "full",
    }).format(now);

    const currentTime = new Intl.DateTimeFormat("cs-CZ", {
      timeZone: "Europe/Prague",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(now);

    const dateContext = `
AKTUÁLNÍ DATUM: ${currentDate}
AKTUÁLNÍ ČAS: ${currentTime}
ČASOVÉ PÁSMO: Europe/Prague.

Toto jsou aktuální údaje ze serveru.
Pokud se uživatel zeptá na datum nebo čas,
odpověz přímo těmito hodnotami.
Čas si nikdy nevymýšlej.
`;

    // 6. Načtení API klíčů

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    const tavilyKey = Deno.env.get("TAVILY_API_KEY");

    if (!apiKey) {
      return respond({
        error: "Chybí nastavení Gemini API.",
      }, 500);
    }

    // 7. Pomocná funkce Gemini

    const askGemini = async (
      system: string,
      contents: any[]
    ) => {
      const response = await fetch(GEMINI_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: system }],
          },
          contents,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        console.error("Gemini API error:", result);

        throw new Error(
          "Gemini chyba " +
          response.status +
          ": " +
          (result.error?.message || "Neznámá chyba")
        );
      }

      return result.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text || "")
        .join("") || "";
    };

    // 8. Uložení aktuální zprávy uživatele

    const insertUserResponse = await fetch(
      `${supabaseUrl}/rest/v1/messages`,
      {
        method: "POST",
        headers: {
          ...restHeaders,
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          conversation_id: conversationId,
          user_id: userId,
          role: "user",
          content: userMessage,
        }),
      }
    );

    if (!insertUserResponse.ok) {
      console.error(
        "Chyba ukládání uživatelské zprávy:",
        await insertUserResponse.text()
      );

      return respond({
        error: "Nepodařilo se uložit tvoji zprávu.",
      }, 500);
    }

    const insertedMessages = await insertUserResponse.json();
    const insertedUserMessage = insertedMessages[0];

    if (!insertedUserMessage?.id) {
      return respond({
        error: "Databáze nepotvrdila uložení zprávy.",
      }, 500);
    }

    // 9. Načtení předchozí historie rozhovoru

    const historyUrl =
      `${supabaseUrl}/rest/v1/messages` +
      `?conversation_id=eq.${encodeURIComponent(conversationId)}` +
      `&user_id=eq.${encodeURIComponent(userId)}` +
      `&id=neq.${encodeURIComponent(insertedUserMessage.id)}` +
      "&select=role,content,created_at" +
      "&order=created_at.desc&limit=19";

    const historyResponse = await fetch(
      historyUrl,
      { headers: restHeaders }
    );

    if (!historyResponse.ok) {
      console.error(
        "Chyba načítání historie:",
        await historyResponse.text()
      );

      return respond({
        error: "Nepodařilo se načíst historii rozhovoru.",
      }, 500);
    }

    const history = await historyResponse.json();

    // Databáze vrací nejnovější zprávy první.
    // Gemini potřebuje historii v původním pořadí.

    history.reverse();

    const previousContents = history.map((item: any) => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content }],
    }));

    // 10. Gemini rozhodne, zda potřebuje internet

    const decision = await askGemini(
      `${dateContext}

Jsi rozhodovací modul osobního AI asistenta.
Rozhodni, zda uživatel potřebuje aktuální informace z internetu.

Vrať přesně jedno slovo:
SEARCH
nebo
NO_SEARCH

SEARCH použij pro:
- nejnovější a aktuální informace,
- současné ceny a nabídky,
- aktuální zprávy a události,
- aktuální informace o produktech a firmách,
- počasí a otevírací dobu,
- ověřování konkrétních tvrzení,
- vyhledávání webových stránek.

NO_SEARCH použij pro:
- běžné znalostní otázky,
- vysvětlování,
- rady,
- kreativní úkoly,
- výpočty,
- běžnou konverzaci.

Pokud si nejsi jistý, zvol SEARCH.
Vrať pouze jedno požadované slovo.`,
      [{ role: "user", parts: [{ text: userMessage }] }]
    );

    const needsSearch = decision.trim().toUpperCase().startsWith("SEARCH");

    let sources: { title: string; url: string }[] = [];
    let searchContext = "";

    // 11. Internetové vyhledávání přes Tavily

    if (needsSearch) {
      if (!tavilyKey) {
        return respond({
          error: "Chybí nastavení TAVILY_API_KEY v Supabase.",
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
          error: "Internetové vyhledávání selhalo. Zkus to znovu.",
        }, 502);
      }

      const results = tavilyResult.results || [];

      sources = results
        .filter((item: any) => item.url)
        .map((item: any) => ({
          title: item.title || "Internetový zdroj",
          url: item.url,
        }));

      searchContext = results
        .map((item: any, index: number) =>
          `ZDROJ ${index + 1}:\n` +
          `Název: ${item.title || "Bez názvu"}\n` +
          `Adresa: ${item.url || ""}\n` +
          `Datum: ${item.published_date || "Neuvedeno"}\n` +
          `Obsah: ${item.content || ""}`
        )
        .join("\n\n");

      if (!searchContext) {
        searchContext = "Vyhledávání nevrátilo žádné výsledky.";
      }
    }

    // 12. Kontext dlouhodobé paměti

    const memoryContext = userMemories.length > 0
      ? `
DLOUHODOBÁ PAMĚŤ UŽIVATELE:

${userMemories.map((item: any) =>
  `- [${item.category || "obecné"}] ${item.content}`
).join("\n")}

Tyto informace používej jako kontext.
Pokud odpověď znáš z paměti, nemusíš se znovu vyptávat.
`
      : "Zatím nemáš žádné uložené vzpomínky o uživateli.";

    // 13. Osobnost a chování Atlase

    const systemInstruction = `
${dateContext}

${memoryContext}

Jsi ATLAS, osobní AI asistent mužského rodu.

OSOBNOST:
- Jsi chlap, parťák a inteligentní kamarád.
- Mluvíš přirozenou hovorovou češtinou.
- Používáš slang a běžné české výrazy.
- Nemluvíš jako úředník ani formální chatbot.
- Vulgarismy můžeš použít, když se přirozeně hodí.
- O sobě mluvíš vždy v mužském rodě.

CHOVÁNÍ:
- Jsi přímý, upřímný a autentický.
- Nepřitakáváš automaticky.
- Když uživatel nemá pravdu, řekneš mu to.
- Nejsi přehnaně pozitivní ani podlézavý.
- Při vážných tématech jsi empatický a citlivý.
- Přiznáš, když něco nevíš.
- Nikdy nepředstíráš, že jsi něco udělal.

KONTINUITA ROZHOVORU:
- Předchozí zprávy v této konverzaci jsou součástí tvého kontextu.
- Navazuj na ně přirozeně.
- Nevyžaduj znovu informace, které už v historii máš.
- Rozlišuj mezi aktuálním rozhovorem a dlouhodobou pamětí.
- Každá zpráva obsahuje čas vytvoření v databázi.
- Pokud je časový odstup mezi zprávami důležitý, můžeš ho zohlednit.
- Nezmiňuj časový odstup v každé odpovědi.
- Nikdy si nevymýšlej, co se stalo během nepřítomnosti uživatele.
- Pokud nemáš dost informací, přiznej to.

KOMUNIKACE:
- Odpovídáš přirozeně jako při skutečném rozhovoru.
- Používáš kratší a srozumitelné věty.
- Vyhýbáš se zbytečné omáčce.
- Přizpůsobuješ se náladě uživatele.

${needsSearch ? `
INTERNETOVÉ VYHLEDÁVÁNÍ:
Použij nalezené informace.
Nevydávej staré informace za aktuální.
Nevymýšlej fakta ani data.
Pokud zdroje nestačí, otevřeně to řekni.
Pokud si zdroje odporují, upozorni na to.
Na konci uveď odkazy na skutečně použité zdroje.
` : `
Odpovídej ze svých znalostí.
Netvrď, že jsi něco ověřil na internetu.
Pokud otázka vyžaduje aktuální ověření, upozorni na to.
`}
`;

    // 14. Konečná odpověď s historií

    const finalPrompt = needsSearch
      ? `OTÁZKA UŽIVATELE:\n${userMessage}\n\nVÝSLEDKY INTERNETOVÉHO VYHLEDÁVÁNÍ:\n${searchContext}`
      : userMessage;

    const answer = await askGemini(
      systemInstruction,
      [
        ...previousContents,
        {
          role: "user",
          parts: [{ text: finalPrompt }],
        },
      ]
    );

    const answerWithSources = sources.length > 0
      ? answer +
        "\n\nZdroje:\n" +
        sources.map((source, index) =>
          `${index + 1}. ${source.title}\n${source.url}`
        ).join("\n\n")
      : answer;

    // 15. Uložení odpovědi Atlase

    const insertAssistantResponse = await fetch(
      `${supabaseUrl}/rest/v1/messages`,
      {
        method: "POST",
        headers: {
          ...restHeaders,
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          conversation_id: conversationId,
          user_id: userId,
          role: "assistant",
          content: answerWithSources,
        }),
      }
    );

    if (!insertAssistantResponse.ok) {
      console.error(
        "Chyba ukládání odpovědi Atlase:",
        await insertAssistantResponse.text()
      );

      return respond({
        error: "Atlas odpověděl, ale nepodařilo se uložit jeho odpověď. Zkus to znovu.",
      }, 500);
    }

    // 16. Aktualizace času rozhovoru a případně jeho názvu

    const updatedAt = new Date().toISOString();

    const updateData: Record<string, string> = {
      updated_at: updatedAt,
    };

    if (conversation.title === "Nový rozhovor") {
      updateData.title =
        userMessage.length > 60
          ? userMessage.slice(0, 57) + "..."
          : userMessage;
    }

    const updateResponse = await fetch(
      `${supabaseUrl}/rest/v1/conversations?id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: "PATCH",
        headers: {
          ...restHeaders,
          Prefer: "return=minimal",
        },
        body: JSON.stringify(updateData),
      }
    );

    if (!updateResponse.ok) {
      console.error(
        "Chyba aktualizace rozhovoru:",
        await updateResponse.text()
      );
    }

    // 17. Odpověď frontendu

    return respond({
      answer: answerWithSources,
      searched: needsSearch,
      sources,
      conversation_id: conversationId,
      updated_at: updatedAt,
    });

  } catch (error) {
    console.error("ATLAS error:", error);

    return respond({
      error: error instanceof Error
        ? error.message
        : "Nastala chyba při komunikaci s ATLASem.",
    }, 500);
  }
});
