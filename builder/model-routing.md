# Modely E.L.IO.

Chat i vývoj používají stávající serverový GEMINI_API_KEY. U účtu Google musí zůstat aktivní bezplatná úroveň, pokud má být provoz bez poplatků. ELIO_SINGLE_MODEL=true omezí generování na základní model. Změna klíčů nevyžaduje jejich zápis do kódu.

## Volitelné služby pro samostatné dotazy

Použij pouze účty na bezplatném tarifu bez automatického přechodu na placený provoz. V Supabase v Edge Functions → Secrets doplň podle potřeby následující hodnoty. Potvrzovací přepínače pouze vyjadřují volbu správce. Aplikace sama fakturační tarif nezjistí.

| Služba | Serverové proměnné |
|---|---|
| Groq | GROQ_API_KEY a ELIO_GROQ_FREE=true |
| Cloudflare Workers AI | CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN s oprávněním pro Workers AI a ELIO_CF_FREE=true |
| OpenRouter | OPENROUTER_API_KEY, používá se jen openrouter/free |

Po přihlášení se dostupní poskytovatelé objeví v Nastavení → Soukromí a kontext. Volba je ve výchozím stavu vypnutá. Pro vyzkoušení zapni volbu, otevři nový chat a zadej neosobní dotaz. Po odhlášení se volba vypne. Klíče nikdy neposílej do chatu.

Alternativní služba může zpracovat pouze první text nového rozhovoru. Nedostává uloženou paměť, předchozí zprávy, přílohy ani nastavení osobnosti. Rozpoznání citlivého textu je orientační. Při psaní osobních údajů nech volbu vypnutou. Stávající klasifikace záměru a další funkce stále využívají Google. Vývoj neposílá zdrojový kód volitelným poskytovatelům.

Chat vybírá podle typu úlohy a záznamů úspěšnosti a latence za poslední den. Měří technické dokončení, nikoli pravdivost odpovědi. Po přechodné chybě zkusí nejvýše dvě zálohy. Odmítnutí kvůli bezpečnosti výběr ukončí. Vývoj rezervuje kvótu pro každý pokus a používá pevné pořadí podle druhu úlohy. Kontroly dostupnosti při vydání posílají krátký syntetický dotaz. Úspěšná kontrola nezaručuje dostupnost při dalších požadavcích.
