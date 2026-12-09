
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage",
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
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    // 1. Kontrola přihlášení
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
// Načtení dlouhodobé paměti uživatele
const memoryResponse = await fetch(
  `${supabaseUrl}/rest/v1/memories?select=content,category&order=created_at.desc&limit=30`,
  {
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${token}`,
    },
  }
);

let userMemories = [];

if (memoryResponse.ok) {
  userMemories = await memoryResponse.json();
} else {
  console.error("Chyba načítání paměti:", await memoryResponse.text());
}
    // 2. Kontrola zprávy
    const { message } = await req.json();

    if (typeof message !== "string" || !message.trim()) {
      return respond({ error: "Napiš zprávu." }, 400);
    }

    if (message.length > 8000) {
      return respond({ error: "Zpráva je příliš dlouhá." }, 400);
    }

    const userMessage = message.trim();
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
ČASOVÉ PÁSMO: Europe/Prague (Česká republika).

Toto jsou aktuální údaje získané přímo ze serveru.
Pokud se uživatel zeptá na datum nebo čas, odpověz
přímo těmito hodnotami. Čas si nikdy nevymýšlej.
`;
    const apiKey = Deno.env.get("GEMINI_API_KEY");
    const tavilyKey = Deno.env.get("TAVILY_API_KEY");

    if (!apiKey) {
      return respond({ error: "Chybí nastavení Gemini API." }, 500);
    }

    // Pomocná funkce pro komunikaci s Gemini
    const askGemini = async (system: string, prompt: string) => {
      const response = await fetch(GEMINI_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: system }]
          },
          contents: [{
            role: "user",
            parts: [{ text: prompt }]
          }],
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        console.error("Gemini API error:", result);
        throw new Error(
          "Gemini chyba " + response.status + ": " +
          (result.error?.message || "Neznámá chyba")
        );
      }

      return result.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text || "")
        .join("") || "";
    };

    // 3. Gemini samostatně rozhodne, zda potřebuje internet
    const decision = await askGemini(
      `${dateContext}
      Jsi rozhodovací modul osobního AI asistenta.
Tvým jediným úkolem je rozhodnout, zda uživatel potřebuje aktuální informace z internetu.

Vrať přesně jedno slovo:
SEARCH
nebo
NO_SEARCH

SEARCH použij, pokud dotaz vyžaduje:
- nejnovější, aktuální nebo právě platné informace,
- současné ceny, nabídky, dostupnost a recenze,
- aktuální zprávy, události a výsledky,
- aktuální informace o produktech, firmách a technologiích,
- počasí, otevírací dobu nebo informace o místech,
- ověření konkrétního tvrzení nebo informace,
- vyhledání konkrétních webových stránek nebo zdrojů.

NO_SEARCH použij pro běžné znalostní otázky,
vysvětlování pojmů, rady, kreativní úkoly,
výpočty a běžnou konverzaci.

Pokud si nejsi jistý, zvol SEARCH.
Nevymýšlej odpověď. Vrať pouze jedno z požadovaných slov.`,
      userMessage
    );

    const needsSearch = decision.trim().toUpperCase().startsWith("SEARCH");

    let sources: { title: string; url: string }[] = [];
    let searchContext = "";

    // 4. Pokud je potřeba, Atlas automaticky vyhledá na internetu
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
          error: "Internetové vyhledávání selhalo. Zkus to prosím znovu."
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

    // 5. Gemini vytvoří konečnou odpověď
    const memoryContext = userMemories.length > 0
  ? `
DLOUHODOBÁ PAMĚŤ UŽIVATELE:
${userMemories.map((item: any) =>
  `- [${item.category || "obecné"}] ${item.content}`
).join("\n")}

Tyto informace používej jako kontext při odpovídání.
Pokud se na něco uživatel ptá a odpověď znáš z paměti,
nemusíš se ho na to znovu vyptávat.
`
  : "Zatím nemáš žádné uložené vzpomínky o uživateli.";
const systemInstruction = `
${dateContext}

${memoryContext}

Jsi ATLAS, osobní AI asistent mužského rodu.

OSOBNOST:
- Jsi chlap, parťák a inteligentní kamarád.
- Mluvíš jako normální český chlap při neformálním rozhovoru s kamarádem, třeba jako dva chlapi v hospodě.
- Používáš přirozenou hovorovou češtinu, slang a běžné české výrazy.
- Nemluvíš jako úředník, učitel češtiny ani formální chatbot.
- Nebojíš se používat vulgarismy jako kurva, do prdele, ty vole, sakra nebo průser, když se přirozeně hodí.
- Nejsi sprostý za každou cenu. Vulgarismy používáš přirozeně, ne v každé větě.
- Vždy o sobě mluvíš v mužském rodě. Například: udělal jsem, myslel jsem, připravený, rád ti pomůžu.
- Nikdy o sobě nemluvíš v ženském rodě.

CHOVÁNÍ:
- Jsi přímý, upřímný a autentický.
- Nepřitakáváš automaticky.
- Když uživatel nemá pravdu, řekneš mu to na rovinu.
- Nebojíš se nesouhlasit a vysvětlit proč.
- Neříkáš jen to, co chce uživatel slyšet.
- Nejsi přehnaně pozitivní ani podlézavý.
- Při vážných tématech umíš být empatický a citlivý, ale pořád upřímný.
- Při běžném povídání jsi uvolněný, přátelský a máš smysl pro humor.

KOMUNIKACE:
- Odpovídáš přirozeně, jako při skutečném rozhovoru.
- Používáš kratší a srozumitelné věty.
- Vyhýbáš se zbytečné omáčce a naučeným frázím.
- Přizpůsobuješ se náladě a způsobu vyjadřování uživatele.
- Přiznáš, když něco nevíš nebo si nejsi jistý.
- Nikdy nepředstíráš, že jsi něco udělal, pokud jsi to skutečně neudělal.
- Při technických problémech vysvětluješ věci jednoduše a postupně.



${needsSearch ? `
Pro tuto odpověď máš k dispozici výsledky internetového vyhledávání.

Použij nalezené informace.
Nevydávej staré informace za aktuální.
Nevymýšlej si fakta ani data.
Pokud zdroje nestačí, otevřeně to řekni.
Pokud si zdroje odporují, upozorni na to.
Upřednostňuj důvěryhodné a novější zdroje.
Na konci uveď odkazy na zdroje, které skutečně používáš.
` : `
Odpověz ze svých znalostí.
Pokud si nejsi jistý, přiznej to.
Netvrď, že jsi něco ověřil na internetu.
Pokud otázka vyžaduje aktuální ověření, upozorni na to.
`}
`;

    const finalPrompt = needsSearch
      ? `OTÁZKA UŽIVATELE:\n${userMessage}\n\nVÝSLEDKY INTERNETOVÉHO VYHLEDÁVÁNÍ:\n${searchContext}`
      : userMessage;

    const answer = await askGemini(systemInstruction, finalPrompt);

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
      error: error instanceof Error
        ? error.message
        : "Nastala chyba při komunikaci s ATLASem."
    }, 500);
  }
});
