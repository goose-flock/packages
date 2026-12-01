Archivo static cuts (SIL Open Font License 1.1, see OFL.txt).

google/fonts (ofl/archivo) ships only the variable fonts (Archivo[wdth,wght].ttf, wdth 62-125, wght 100-900),
so these static cuts were instanced from it with fontTools.varLib.instancer (2026-11-06):

  Archivo_ExtraCondensed-Light.ttf    wdth 62  wght 300   clock numerals, the x
  Archivo_ExtraCondensed-Medium.ttf   wdth 62  wght 500   list numerals
  Archivo_ExtraCondensed-Bold.ttf     wdth 62  wght 700   stat and count numerals
  Archivo-Regular.ttf                 wdth 100 wght 400   words
  Archivo-Medium.ttf                  wdth 100 wght 500   words, emphasised
  Archivo_ExtraCondensed-SemiBold.ttf wdth 62  wght 600   current-set, row and slab numerals
  Archivo-SemiBold.ttf                wdth 100 wght 600   titles
  Archivo_ExtraExpanded-SemiBold.ttf  wdth 125 wght 600   labels and units (caps)

The tnum/lnum OpenType features are kept, so fontVariant tabular-nums works.

Added 2026-11-20 (0.1.1), same instancer and variable font:

  Archivo_ExtraCondensed-Regular.ttf  wdth 62  wght 400   Regular condensed numerals
