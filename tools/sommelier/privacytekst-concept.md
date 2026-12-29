# Privacytekst AI-sommelier

Status: door John akkoord op 2026-12-16 en in de demo geplaatst (venster van de sommelier, knop Privacy, `index.html` #somP). Nog niet in de privacyverklaring van Whiskysite.nl: daarvoor is Jacks akkoord nodig.

---

**AI-sommelier**

Op onze site kun je vragen stellen aan de AI-sommelier. Dat is een computerprogramma, geen medewerker. Je vraag en het gesprek in dat venster worden verwerkt door Anthropic (het taalmodel Claude), via onze server bij Supabase. De gesprekken bewaren we in een database in de EU. We gebruiken je vraag alleen om antwoord te geven en om de sommelier te verbeteren.

**Wat we bewaren:** de vraag, het antwoord, de aangeraden flessen en gebruikte bronnen, technische gegevens zoals de antwoordtijd, een willekeurige gesprekscode die alleen in je browsersessie bestaat, en of je duim omhoog of omlaag gaf. We bewaren geen IP-adres, geen naam en geen account. Om misbruik te beperken tellen we het aantal vragen per gesprek en per bezoeker. Voor die laatste telling maken we van het IP-adres een onomkeerbaar versleutelde code die elke dag verandert. De tellingen wissen we na twee dagen, gesprekken na 90 dagen. Dat gaat automatisch. Het gesprek staat ook tijdelijk in je eigen browser, tot je het tabblad sluit of op Opnieuw klikt.

Deel geen persoonsgegevens in het gesprek. De sommelier geeft algemeen advies; prijs, voorraad en levering op de productpagina zijn leidend. Alcohol verkopen we alleen aan personen van 18 jaar en ouder.

**Grondslag:** gerechtvaardigd belang (een vraag over ons assortiment beantwoorden). Anthropic verwerkt de gegevens als verwerker op grond van een verwerkersovereenkomst en gebruikt ze niet om modellen te trainen. Anthropic verwijdert vraag en antwoord in de regel binnen 30 dagen; bij een vermoeden van misbruik of een wettelijke plicht kan dat langer duren. Voor verwerking buiten de EU gelden de modelcontractbepalingen van de Europese Commissie.

Staat de AI-versie uit, dan krijg je eenvoudig advies uit je eigen browser. Je vraag gaat dan niet naar Anthropic en we bewaren hem niet.

---

Na Johns akkoord aangevuld met feiten (nagekeken op 2026-12-16):
- Anthropic: verwerkersovereenkomst is onderdeel van de Commercial Terms, geen training op klantinhoud, modelcontractbepalingen voor doorgifte (anthropic.com/legal/commercial-terms en /legal/data-processing-addendum); verwijdering in de regel binnen 30 dagen (privacy.claude.com, artikel 7996866).
- Database: Supabase TankeSmed-Web, regio eu-west-1. Wissen: cron-taak `ws_sommelier_opruimen`, elke nacht.

Nog te doen vóór opname in de privacyverklaring van Whiskysite.nl:
- Wie verantwoordelijke is, contactadres en rechten van de bezoeker: staan in de verklaring zelf, niet in deze alinea.
- De zin over het gesprek in je eigen browser is toegevoegd op 2026-12-29 en wacht op Johns akkoord.
- Verwerkersovereenkomst tussen Whiskysite.nl en TankeSmed: zie `Opdracht verwerkersovereenkomst.md`.
- Gaat Turnstile (Cloudflare) aan, dan een zin over Cloudflare toevoegen.
