# Concept: alinea AI-sommelier voor de privacyverklaring

Status: concept. Pas na akkoord van John (en daarna Jack) opnemen in de privacyverklaring van Whiskysite.nl. De demo heeft zelf geen privacyverklaring.

---

**AI-sommelier**

Op onze site kun je vragen stellen aan de AI-sommelier. Dat is een computerprogramma, geen medewerker. Je vraag en het gesprek in dat venster worden verwerkt door Anthropic (het taalmodel Claude), via onze server bij Supabase in de EU. We gebruiken je vraag alleen om antwoord te geven en om de sommelier te verbeteren.

Wat we bewaren: de vraag, het antwoord, de aangeraden flessen, een willekeurige gesprekscode die alleen in je browsersessie bestaat, en of je duim omhoog of omlaag gaf. We bewaren geen IP-adres, geen naam en geen account. Om misbruik te beperken tellen we het aantal vragen per bezoeker met een onomkeerbaar versleutelde code die elke dag verandert; die telling wissen we na twee dagen. Gesprekken worden na 90 dagen automatisch verwijderd.

Deel geen persoonsgegevens in het gesprek. De sommelier geeft algemeen advies; prijs, voorraad en levering op de productpagina zijn leidend. Alcohol verkopen we alleen aan personen van 18 jaar en ouder.

Grondslag: gerechtvaardigd belang (een vraag over ons assortiment beantwoorden). Anthropic verwerkt de gegevens als verwerker op grond van een verwerkersovereenkomst en gebruikt ze niet om modellen te trainen.

---

Te controleren vóór opname:
- Verwerkersovereenkomst met Anthropic (commerciële voorwaarden) en de doorgifte buiten de EU: welke waarborg (EU-VS dataprivacykader of modelcontractbepalingen). Zie `Opdracht verwerkersovereenkomst.md`.
- Bewaartermijn Anthropic-zijde (standaard API-retentie) vermelden of verwijzen.
- Of Turnstile (Cloudflare) wordt aangezet; dan een zin over Cloudflare toevoegen.
