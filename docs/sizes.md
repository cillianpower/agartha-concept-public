# sizes

how agartha's sizes follow from its fixed numbers. kept from docs/systems.md (2026-12-08); its reading of each
reference is in the explorations-2026-12-09 tag.

agartha already has a fixed base, and none of it is borrowed: inter display 13 (dms's base × the 1.1
`fontScale`), the notch radius 10 and the glass radius 20 (both measured), niri's gaps of 8, the bar of 24 and the
mac strip of 32. the question is what follows from those, as each reference built out from its own fixed things.

1. **the line is inter's own.** **measured**: inter display's ascender + descender is 1.21 em. rounded up, that
   gives 13 → 16, 12 → 15, 11 → 14 and 10 → 13, which is apple's macos table exactly, from inter's own metrics.
   so agartha's 16 at 13 isn't borrowed from apple: inter happens to produce it. at title sizes inter gives
   15 → 19 and 17 → 21, where apple adds leading on purpose (20, 22). whether agartha does the same is open.
2. **heights are the line plus an even inset**, as in aqua. at 13 pt: a row is 16 + 6 = 22, the bar is 16 + 8 = 24
   (already the token), a field is 22 and a button is 20. at 11 pt the same insets give rows of 20. the mac strip of
   32 is hardware (the notch's height), and it is two lines.
3. **radii are concentric with the hardware**, as liquid glass's are, and are no longer a table. working inward
   from the glass's 20: a panel padded 10 has rows of radius 10, the notch's. a window that meets the glass with a
   gap of 8 would need 20 − 8 = 12 to be concentric, but it is 10. so either the gap becomes 10 or the window
   radius becomes 12; agartha's numbers disagree here, and this is for the owner to decide.
4. **widths come from the cell in the terminal**, and from the em elsewhere. inter's lowercase averages 0.49 em,
   so a 13 pt menu of 24 characters needs about 150 px of text plus its insets.
5. **the xmb's ratios, not its sizes.** a label two thirds of its item and a pitch about 2.4 times the item size
   keep the cross readable at any scale. that matters for the phone and the 4k monitor, where pixels don't carry
   over and ratios do.
6. **weight and tracking are part of the system**, as in apple's. agartha's 400 floor and 500 shell weight stand.
   mavericks keeps bold for one or two places, and so should agartha. inter has its own size-based tracking; check
   it in agartha's qt labs before anything uses it.

what this changes from the grid concept: the capital-10 system there was a coincidence that happened to fit (13.74
px is the one size where the cap height equals the notch radius). this system needs no coincidence: the height
unit is the text's line, the radii come from the hardware by concentricity, and spacing is in steps of 2. the
grid concept's "line" system was closest to it.
