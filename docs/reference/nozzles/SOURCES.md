# Nozzle reference sources

Captured 2026-10-19–21. Local paths are relative to this folder. `raw/` is
gitignored; `photos/` is tracked.

## Station truck units

| Unit | Source | Local reference |
|---|---|---|
| MAFCO SS402 | https://www.mafco-fire.com/product/ss-series-handline-nozzles/ | `photos/truck/mafco-ss602-21.jpg`, `photos/truck/mafco-ss6021.jpg` (SS602 series photo; exact S402 markings still to check), `raw/nozzles/mafco.html` |
| MAFCO SS402 dimensions | https://www.firebreaksa.co.za/wp-content/uploads/2022/01/Firebreak-SA_Firefighting-Nozzle_SS402.pdf | `raw/nozzles/ss402.pdf` |
| MAFCO SS402 valve | https://safequip.co.za/wp-content/uploads/2021/11/Safequip-Product-Guide-2021_v2.pdf | `raw/nozzles/safequip.pdf` — names the integral slide valve; the station unit has a bale handle over it |
| Protek Style 368 | https://www.protekfire.com.tw/handline-nozzles/selectable-gallonage-nozzles/105-368 | `photos/truck/protek-368.jpg`, `raw/nozzles/protek368.html` |
| Protek 368 reach | https://www.firearmour.com.sg/product/protek-handline-nozzle-368/ | All 15 points (each effective and overall) in `data/catalog/nozzle-reach.csv`: the five settings (95–250 gpm) at 75, 100 and 125 psi with the actual flow at each pressure (75/125 psi rows added 2026-11-03); page text in `raw/nozzles/protek368.html` |
| Protek 368 test conditions | [Protek catalogue, printed p. 86](https://chubbfs.com/au-en/wp-content/uploads/sites/5/2022/09/Protek-Catalogue.pdf) | The note under the 367/368 table specifies a 32° elevation in still air and defines the overall and effective footprints. Retain the Fire Armour distance transcription: at 125 gpm / 100 psi, the catalogue pairs 160 ft with an inconsistent 68 m. |
| Akron Mid-Range Turbojet 1723P | https://www.akronbrass.com/mid-range-turbojetr-nozzle-with-pistol-grip | `photos/truck/akron-1723.jpg`, `raw/nozzles/akron-1723.html` |
| Akron 1723P reach | https://www.fireresponse.com.au/wp-content/uploads/2022/04/flow-reach-turbojet-100-psi.pdf | `raw/nozzles/akron_turbojet_flow_reach_100psi.pdf` (catalog p. 190); 32° above horizontal, still conditions. The table has three style groups (1701–1703; 1714/1715/1717/1720; 1722/1723 and others), each at 75, 100 and 125 psi with the actual flow at each pressure. All 1720 and 1723 rows are in `data/catalog/nozzle-reach.csv` (added 2026-11-03). One misprint: the 1722/1723 125 psi, 125 gpm row prints 100 ft beside 49 m, read as 160 ft |
| Akron 1420 triple stacked tips | https://www.akronbrass.com/triple-stacked-tips-4 | `photos/truck/akron-1420.jpg`, `raw/nozzles/akron1420.html` |
| Akron 2018 catalog | https://media.idexcorp.com/m/219b47fe497c7f8c/original/2018-Akron-Brass-Catalog.pdf | Not in the raw cache (18 MB). "Technical Data: Flow & Reach Data", PDF pp. 175–178 (printed 173–176), all at 32°, still conditions: the Turbojet table above; Assault nozzles rated at 100 and at 75 psi (no 50 psi build, so nothing for the station's 48634028); Solid Bore Tips styles 1430 (1/2, 7/8 in) and 439 (1/2, 15/16 in) at 50 and 80 psi. The 439 15/16 in rows are in `nozzle-reach.csv` under AKR-439-15-16. The 1430 7/8 in rows are in `nozzle-reach.csv` as AKR-1430-7-8 (no catalog row; the basis for the generic 7/8 in tip). PDF p. 178 also has the Akromatic master-stream table; its 5160/5177 rows (80 psi, 250–1250 gpm) are in `nozzle-reach.csv` under AKR-51600004 |
| Reach at low pressure, fog | https://elkhartbrass.com/wp-content/uploads/catalog-f9-T-G.pdf | `raw/nozzles/elkhart_catalog_f9_technical_data.pdf`, pp. T-2 to T-5: straight stream at 32°, 4 ft above ground, still air, to the last droplets, 40 to 200 psi. Rows at 40–125 psi for four selectable handline families (17 settings) in `data/catalog/nozzle-reach.csv`; they set the pressure law of MODEL.md §3.14. Captured 2026-12-24 |
| Reach at low pressure, solid tips | Freeman's tests, in *Hydraulics for Fire Protection*, table 6-10 | `raw/nozzles/elkhart_effective_range_solid_streams.pdf`: effective range at 30–35° in a moderate wind, 20 to 90 psi. Tips 1″, 1⅛″ and 1¼″ in the CSV; only the ratio between pressures is used |
| MAFCO SS402 reach | the MAFCO, Firebreak SA and Safequip sources above | None published: checked 2026-11-03 |
| TFT G-Force reach | `TFT G-Force_manual_fixed_selectable_automatic_curves.pdf`, `TFT_g_force_manual.pdf` | Reach charts only for the EN 15182 6-bar builds (`TFT-GP*-EN`, `TFT-GDP*-EN` rows at 87 psi). None for the US GF3C2S (100 psi) or GF3D2S (75 psi): checked 2026-11-03 |
| Viper VB9520 shutoff | https://www.northridgefire.com/i210569-vb9520-1-5-nh-nozzle-shut-off-with-grip.html | `photos/truck/viper-vb9520.jpg`, `photos/truck/viper-vb9520-2.jpg`, `raw/nozzles/viper.html` |
| Viper VB9520 literature | https://www.cssupplyinc.com/1-1-2-ball-shutoff-w-pistol-grip-model-vb9520/ | `raw/nozzles/viper-catalog.pdf`, `raw/nozzles/kuriyama.pdf` |
| Smooth-bore reach | https://depotsafety.co.id/wp-content/uploads/2017/12/Flow-Reach-Data.pdf | Protek flow/reach table (1 in tip at 50 psi); baseline row in `data/catalog/nozzle-reach.csv`; not Akron-specific; no local PDF copy |

## Existing art photo sets

- `photos/refs2/` — product photo set used by the TFT, Elkhart, Akron, and POK
  art comments. File prefixes identify the model (`tft-*`, `elk-*`, `akr-*`,
  `pok-*`); the individual source pages are the manufacturer/distributor
  product pages named in `data/catalog/nozzles.csv`.
- `photos/refs/tft-m-rs1000-nj_01-10.png` — TFT master-stream plate used by
  `tft-m-rs1000-nj.ts`.
- `raw/refs/` and `raw/refs2/` — full local copies of the photo captures,
  including duplicates and page screenshots. Gitignored.

## Technical PDFs in the raw cache

These are local copies of manufacturer/distributor documents. The filenames
preserve their source names; use the manufacturer site if a link is needed.

- `LIM-030.pdf` — TFT Handline automatic nozzle manual.
- `TFT_Handline_automatic_manual.pdf`
- `TFT G-Force_manual_fixed_selectable_automatic_curves.pdf`
- `TFT_g_force_manual.pdf`
- `TFT_QuadraFog_ThunderFog_manual.pdf`
- `tft-lot.pdf` — TFT flow/reach and smooth-bore data.
- `Elkhart_smooth-bore_flow_&_reactionchart.pdf`
- `elkhart_effective_range_solid_streams.pdf`
- `elkhart_chiefxd_reach.pdf`
- `elkhart_cswl_reach_height.pdf`
- `elkhart_sm1250_reach_height.pdf`
- `elkhart_xd_bulletin_0156.pdf`
- `elkhart_xstream_performance.pdf`
- `Elkhart_Select-O-Matic_flow-vs-pressure chart_sheet.pdf`
- `pok-cat.pdf` — POK catalogue.
- `safequip.pdf` — Safequip 2021 product guide (MAFCO SS402).
- `ss402.pdf` — Firebreak SA SS402 sheet.
- `kuriyama.pdf` — Kuriyama/Viper fire nozzle catalogue.
- `akron_turbojet_flow_reach_100psi.pdf` — Akron Turbojet reach table.

## Notes

- The `raw/` cache is intentionally ignored: it is large and contains full
  scrapes. It can be deleted after the catalog and art are considered fully
  scraped; `photos/` plus this file remain the durable reference.
- Actual truck-unit photos are still missing. They are needed to confirm the
  Viper/1420 pairing, the MAFCO S402 markings, and the installed tip size.
