#!/usr/bin/env python3
"""Zet de eigen producttekst van Whiskysite (Kleur / Neus / Smaak / Afdronk) als
aparte laag naast de catalogus, zodat de productpagina meer toont dan een regel
die de specificatietabel herhaalt.

Bron: de catalogus die 63_catalogus_demo.py met test 65 maakte
(C:\\Obsidian\\_Bouw\\whisky-demo\\catalogus-lokaal.js). Daarin staat per fles
`txt` (blokken {k: kopje, t: tekst}) en `tbron`. Alleen tbron == "winkel" gaat mee:
dat is de tekst die nu al in de winkel staat, deels door de winkel overgenomen
van distilleerderij of bottelaar. Niets wordt herschreven of bijverzonnen.

De catalogus zelf blijft ongewijzigd; de site legt deze laag eroverheen.

Gebruik (vanuit whisky-demo):
    python tools/winkelteksten.py C:/Obsidian/_Bouw/whisky-demo/catalogus-lokaal.js winkelteksten.js
"""
import html
import json
import re
import sys
from pathlib import Path


def laad(pad):
    t = Path(pad).read_text(encoding="utf-8")
    t = t[t.index("=") + 1:].strip().rstrip(";")
    return json.loads(t)


def kopje(k):
    k = k.strip()
    return k[:1].upper() + k[1:].lower()


# Kapotte tekens (mojibake): UTF-8 die ooit als Windows-1252 is gelezen, zoals "â€œ" voor "“".
# Zo'n reeks wordt teruggezet als hij precies terug te rekenen is; anders blijft hij staan.
# Een losse "â" tussen spaties is een gedachtestreepje waarvan de rest verloren ging.
_CP1252 = "".join(bytes([i]).decode("cp1252") for i in range(0x80, 0x100) if i not in (0x81, 0x8D, 0x8F, 0x90, 0x9D))
_MOJI = re.compile("[Â-ô][" + re.escape(_CP1252) + "]+")


def herstel(t):
    def terug(m):
        try:
            return m.group(0).encode("cp1252").decode("utf-8")
        except UnicodeError:
            return m.group(0)
    t = _MOJI.sub(terug, t)
    # "â€" zonder derde teken: het sluitende aanhalingsteken (byte 0x9D bestaat niet in Windows-1252).
    t = t.replace("â€", "”")
    return re.sub(r"(?<= )â(?= )", "–", t)


def blokken(txt):
    uit = []
    for b in txt:
        t = re.sub(r"\s{2,}", " ", herstel(html.unescape(b.get("t") or ""))).strip()
        if not t:
            continue
        r = {"t": t}
        if b.get("k"):
            r["k"] = kopje(b["k"])
        # een los kopje 'Proefnotities' zonder inhoud is een tussenkop, geen tekst
        if not r.get("k") and t.lower() in ("proefnotities", "tasting notes"):
            r = {"h": t[:1].upper() + t[1:].lower()}
        uit.append(r)
    return uit


def main():
    bron, doel = sys.argv[1], sys.argv[2]
    huidige = {p["id"] for p in laad("catalogus-lokaal.js")}
    uit = {}
    for p in laad(bron):
        if p.get("tbron") != "winkel" or not p.get("txt") or p["id"] not in huidige:
            continue
        b = blokken(p["txt"])
        if sum(len(x.get("t", "")) for x in b) >= 60:
            uit[p["id"]] = b
    kop = ("/* Eigen productteksten van Whiskysite (Kleur/Neus/Smaak/Afdronk) per product-id.\n"
           "   Gegenereerd door tools/winkelteksten.py — niet met de hand bijwerken. */\n")
    Path(doel).write_text(kop + "var WINKELTEKST=" +
                          json.dumps(uit, ensure_ascii=False, separators=(",", ":")) + ";\n",
                          encoding="utf-8", newline="\n")
    print(f"{len(uit)} producten met eigen winkeltekst -> {doel}")


if __name__ == "__main__":
    main()
