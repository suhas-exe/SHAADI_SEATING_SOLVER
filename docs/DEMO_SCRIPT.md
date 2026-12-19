# Demo Video Script

**Length:** target **2:45**, hard limit under 3:00 · **Recorder/editor:** Suhas (lane C, handed over by Jenny) · **Backup:** Prateek
**Record on:** Sunday, from the deployed Amplify URL (never localhost). No live demo; the video is what gets judged.

---

## 1. Shot list

| # | Time | On screen | Clicks / actions | Voice-over (draft) |
|---|---|---|---|---|
| 1 | 0:00–0:20 | Title card, then the empty hall map | — | "Seat 400 guests at a winter wedding. Nani must stay warm, wheelchair users need space, and these two uncles must not meet. Everyone wants the same warm tables, and then a family RSVPs at the last minute." |
| 2 | 0:20–0:45 | **Guests & hall** tab → **Rules** → **Hall map** | Pick the **Lawn with tent** hall card → **Load sample wedding** (opens **Rules**: the uncles' keep-apart pair is listed) → open the **Hall map** tab, **Airflow** on | "We load a 400-guest wedding and pick the lawn with a tent. Tables near the heaters glow warm; tables by the doors are cold. 'Away from the draught' is now something you can see." |
| 3 | 0:45–1:15 | **Solve** tab: stat cards and hard-rule checklist → **Hall map** | Open the **Solve** tab → **Run solver** → zoom in on the stat cards and the hard-rules checklist → **Open the hall map** (tables full) | "One click. In under ten seconds, all 400 guests are seated. Zero rules broken: no table over capacity, wheelchair users at accessible tables, every child with an adult from their family, and the uncles apart." |
| 4 | 1:15–1:40 | **Hall map**: **Selected seat** panel | In the search box type "Kamla" (Kamla Devi Sharma, G001, our Nani) → click her; then type "Raju" (Raju Verma, G002) → click | "Click any guest to see why they sit there. Nani: warm zone, warmth 0.84, on the bride's side, with family at her table. Raju uncle: five tables away from Mohan uncle." |
| 5 | 1:40–2:10 | **Late RSVP** tab → banner, **Tables that changed**, **Who moved, and why** → pulsing tables | Open the **Late RSVP** tab (the Sharma family of 6 is already filled in) → **Find seats for 6 guests** → **See it on the hall map** | "The night before, the Sharma family of six RSVPs. Most tools would reshuffle everyone. We move as few people as possible." (banner appears) "Four guests moved, all rules met. Shanti Devi, in her wheelchair, sits with her son and both grandchildren. Everyone else keeps their seat." |
| 6 | 2:10–2:30 | **Find your seat** tab → phone screen recording | Show the QR code on the **Find your seat** tab (or the **Print card** page) → scan it on the phone → type a name → big table number, mini map and walking directions | "On the day, guests scan a QR code at the entrance, type their name, and see their table on the map, with directions from the door." |
| 7 | 2:30–2:45 | Architecture diagram (from `ARCHITECTURE.md` §3) | — | "Built on AWS: Amplify hosts the app; API Gateway sends solves to a Step Functions Express workflow of Python Lambdas, which validate, solve, check every rule and save to DynamoDB, with S3 for uploads and exports." |

Notes:
- The numbers in the voice-over ("four guests moved", "five tables away", "0.84") must be **re-read from the actual run** and the script updated before recording. Because the seed is fixed, they are the same on every run with the same data.
- If the Step Functions fallback (ADR-001) was used, change line 7 to: "...API Gateway calls Python Lambdas that validate, solve, check and save; the Step Functions workflow orchestrates the same steps." Never claim something the deployed build doesn't do.
- Shot 5 uses the family in `data/late_family_sharma.json`. The **Late RSVP** form is pre-filled with the same 6 people; if it was edited, reload the page, or use **Paste CSV rows** with the file's rows (keep them in a text file).

## 2. Pre-recording checklist

- [ ] Latest `main` deployed: Amplify build green; SAM stack updated
- [ ] `VITE_USE_MOCKS=false` on Amplify (check the network tab shows calls to the API)
- [ ] All Lambdas warmed: sample → solve → explain → seat → RSVP once ([runbook §7](DEPLOYMENT_RUNBOOK.md#7-before-recording-sunday))
- [ ] Fresh wedding for the take; nothing pre-solved on screen
- [ ] Browser: fresh profile, no extensions or bookmarks bar, zoom 110–125%, 1920×1080 window
- [ ] Notifications off (Windows Focus Assist; phone on Do Not Disturb)
- [ ] Phone: seat page opened once; screen recording ready
- [ ] `?demo=offline` tab open as a backup
- [ ] Recorder: OBS or the Xbox Game Bar (`Win + G`), 1080p, 30 fps, mic level checked

## 3. Fallbacks during recording

| Problem | Do this |
|---|---|
| A step is slow (cold start) | Keep recording, re-warm, retake that shot and cut it in editing |
| Backend down | Record shots 2–5 with `?demo=offline` (same UI, precomputed plan). Say nothing different, but don't claim live timing |
| QR scan fails on camera | Type the seat URL on the phone; cut the scan |
| Running long | Trim shot 6 to 10 s and shot 1 to 15 s |

## 4. Editing and upload

- Cut dead time between clicks; add captions for the key numbers ("0 rules broken", "4 guests moved").
- Final length **2:45 ± 10 s**; check it's under 3:00 in the exported file.
- Upload (YouTube unlisted or as the form asks); open the link in a private window to confirm it plays.
- Put the link in the README and the write-up.
