"""Cuts a font down to the letters that a source file writes: python letters.py <font> <source.ts> <out.woff> (needs fonttools[woff])

    python blender/letters.py "$(python -c 'import bpy, pathlib; print(next(pathlib.Path(bpy.utils.resource_path("LOCAL")).glob("datafiles/fonts/Noto Sans CJK*")))')" src/unit-models/jrw-kiha120-faces.ts assets/fonts/noto-cab.woff

Blender brings Noto Sans CJK along (OFL 1.1). Its plain letters are the Chinese ones; those for Japanese are taken in their place.
"""
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


def japanese(font):
    """Which letters the font has another form of for Japanese, and which that is."""
    table, forms = font["GSUB"].table, {}
    for script in table.ScriptList.ScriptRecord:
        for of in script.Script.LangSysRecord:
            if of.LangSysTag.strip() != "JAN":
                continue
            for feature in (table.FeatureList.FeatureRecord[i] for i in of.LangSys.FeatureIndex):
                if feature.FeatureTag == "locl":
                    for look in (table.LookupList.Lookup[i] for i in feature.Feature.LookupListIndex):
                        for part in look.SubTable:
                            forms.update(getattr(getattr(part, "ExtSubTable", part), "mapping", {}))
    return forms


def main(source, written, target):
    letters = {c for c in Path(written).read_text("utf8") if c.isprintable()} | set(map(chr, range(0x20, 0x7F)))
    font = TTFont(source)
    forms = japanese(font)
    for table in font["cmap"].tables:
        table.cmap.update({code: forms[name] for code, name in table.cmap.items() if chr(code) in letters and name in forms})
    options = subset.Options(layout_features=[], hinting=False, name_IDs=["*"])
    options.drop_tables += ["vhea", "vmtx", "VORG", "BASE", "GSUB", "GPOS"]
    cut = subset.Subsetter(options)
    cut.populate(unicodes=map(ord, letters))
    cut.subset(font)
    font.flavor = "woff"
    font.save(target)
    print(f"{target}: {len(letters)} letters, {Path(target).stat().st_size} bytes")


main(*sys.argv[1:4])
