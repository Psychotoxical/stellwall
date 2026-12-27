# Changelog

Every version has its own section. The section of a version becomes the text of its release draft. Changes that are not released yet collect under `## [Unreleased]`.

## [Unreleased]

### Fixed

- iPhone: a row on the shopping list, in the to-dos and in the meal plan opens when the swipe drifts a little up or down. Until now only an almost level swipe did.

## [0.1.24] - 2026-12-27

### Added

- Duty plan (web, Android, iPhone): the night shift, 20:30 to 6:15 the next morning, to pick by hand and to read from a photo of the plan.

### Changed

- The web app loads faster: scripts, styles and pages are sent compressed (Brotli, else gzip), about a quarter of the size, and larger answers of the API as well. Files with a hash in their name stay in the browser until a new version replaces them.
- iPhone: TestFlight keeps the app without a release. Every week the release run checks TestFlight; when the newest build ends within a month, the latest release is uploaded again under a new build number.
- Tests use neutral placeholder names and a generic network address.

### Fixed

- Waste calendar: a pickup the collection service lists twice shows up only once in the review list.
- Calendar lists (web, Android, iPhone): with many people on an event, their chips move under the title instead of squeezing it into single letters. On Android "ganztägig" stays on one line at large text.
- iPhone: windows such as "Eintrag bearbeiten" close with a calm pull from the middle or from a text field. Until now they sprang back unless the pull was quick or covered half the window.

## [0.1.23] - 2026-12-04

### Added

- Waste calendar (web; the apps open it in the browser): pick the place, the street and your bins from the district's collection service (RegioIT, Kreis Heinsberg), check the pickups, choose who they are for and a reminder the evening before. Stellwall fetches new dates every week, also the next year's. Earlier imported pickups of the same bin and day are replaced. Who it is for, the reminder and the bins can be changed later for all pickups at once.
- Cooking together (web, Android, iPhone): ticks in the cooking view are shared by everyone cooking the same recipe that day. Each tick shows who set it, the view shows who cooks along, and "Haken zurücksetzen" starts over.

## [0.1.22] - 2026-12-01

### Added

- Meal plan (web, Android, iPhone): a planned meal can be dragged onto another day with a long press; onto a planned day the two swap. Its sheet offers "Verschieben auf" with "Morgen" first, the other days and the next week, and a note after each move puts it back.

## [0.1.21] - 2026-12-01

### Changed

- Duty plan photo (web, Android, iPhone): instead of drawing boxes, tap the row; a band across the whole photo snaps to the printed lines of the table. The photo can be enlarged, the marked band is shown large to check, and ▲ ▼ move it one row.
- The repository now carries a license notice: private project, all rights reserved.

## [0.1.20] - 2026-12-01

### Fixed

- Duty plan photo (web, Android, iPhone): the two steps show which one is next and which are done, the current step stands on the photo itself, each box is labelled ("Tage", "Deine Zeile"), and the page says what is still missing before "Lesen" works.
- Duty plan: a tap on a day that already has a shift asks whether to change or remove it, instead of removing it at once; "Leeren" became "Monat leeren", which asks first.

### Added

- Duty plan: "Für wen?" fills in the plan for another family member; the shifts sit with them in the calendar.

## [0.1.19] - 2026-11-30

### Added

- Duty plan (web, Android, iPhone): under Kalender → Dienstplan pick a shift and tap the days; everyone sees the shifts in the calendar. A photo of the printed plan can be read too: mark the row with the days and your own row, check the shifts it found, then save them. Reading photos needs an OpenAI key on the server.

## [0.1.18] - 2026-11-28

### Added

- Shopping lists (web, Android, iPhone): "Weg durch den Laden" under "Listen verwalten" puts the areas in the order you walk through the shop; the list shows them that way for everyone who sees it, each list with its own order.
- To-do challenge: an admin sets it up under "Mehr" (web) with a prize, an optional code and link, and who plays. The start page announces it at once in a coloured box; it counts from the first of the next month, every ticked-off to-do is a point and everyone sees the standings. Whoever leads at the end of the month sees the prize with its code to copy and a link to redeem; with a tie all leaders win, without any points it carries on into the next month.
- To-dos nobody has can be taken over with one tap ("Übernehmen"); if someone else was quicker, the page says so.

### Fixed

- iPhone: a swipe that starts on a row's tick box no longer ticks the row off; a short swipe opens the row, a long one deletes it without "Das hat nicht geklappt".
- iPhone releases revoke the development certificate each upload makes, so the Apple account no longer runs out of certificates and TestFlight uploads keep working.

## [0.1.17] - 2026-11-28

### Changed

- Swiping a row (iPhone and Android) works like iPhone notifications: a short swipe only opens the row and shows its button, a tap on it ticks off or deletes; only a long swipe across most of the row does it at once, with a tick where it counts. A quick flick does nothing.

### Fixed

- iPhone UI tests for row swipes start beside the tick box, so a swipe is not taken for a tap on it.
- Android builds fetch libraries from Google's copy of Maven Central first, so a busy Maven Central no longer stops a release.

## [0.1.16] - 2026-11-28

### Added

- Recipe book (web, Android, iPhone): Mealie's categories as chips over the list, fullest first; several narrow the list together, "Ohne Kategorie" finds recipes in none.
- Recipe page: "Kategorien" sets a recipe's categories in Mealie; a newly added recipe asks for them right away.
- Start page: each line of "Seit du zuletzt hier warst" stays until it is ticked off, one by one or with "Alle gesehen"; opening the shopping list no longer clears it.

### Changed

- Save and cancel stay at the bottom of long windows while the list scrolls (iPhone and Android: choosing a recipe for a day, shopping for recipes, categories).
- iPhone: an ingredient note starting with "und" follows without a comma ("Mehl und Mehl zum Arbeiten").

### Fixed

- Recipe steps (web, Android, iPhone): bold and italic text from Mealie shows as such, without the stars.
- Web: a recipe picture changed in Mealie shows up at once instead of a day later.
- Web: on a recipe page the step numbers stand by the first line of each step again, not the last.

## [0.1.15] - 2026-11-28

### Added

- Recipe book (web, Android, iPhone): every Mealie recipe under Essen → Rezepte, with search; a recipe page without a planned day shops its ingredients (with the pantry check) and can be planned for a day; recipes without servings keep their amounts as written.
- Adding recipes to Mealie from Stellwall: photographed pages (Mealie's AI reads them), a link, or typed text.

### Changed

- Recipe lines like "450 g Mehl und Mehl zum Arbeiten" put only "Mehl" on the shopping list.

### Fixed

- iPhone app: the event, birthday and shopping windows show the colour world the page shows, also right after changing it.

### Added

- Android app: pull a page down to load it again; swipe a shopping row right to tick it off and left to delete it, a to-do right to tick it off; a long press on a shopping row offers the same and editing.
- iPhone app: swipe from the left edge to go back; pull a page down to load it again; swipe a row right to tick it off and left to delete it (shopping, to-dos, meal plan); a long press on a row offers the same; tapping the open tab again starts it afresh at the top; light taps when ticking, adding and deleting; small windows open at half height.

## [0.1.14] - 2026-11-27

### Added

- Shopping: picking something asks how many with one tap (1 to 5, or another amount); the amount field beside the search is gone. A name Stellwall does not know asks for its store section right there.
- Shopping: "Gelernte Vorschläge" under the list tools: what the family typed in can be moved to another section for good or forgotten; a learned suggestion also has an × while typing.
- Colour world "Psysonic": Catppuccin Latte and Mocha with Mauve.

### Changed

- Shopping: a section changed on an item is remembered for that name. Recipe names like "Zwiebel(n)" join the Zwiebeln, and names like "Knoblauchzehen" find their section through the catalog word in them.
- First own password: the field is called "Altes Passwort"; right after signing in the web app no longer asks for it again, like the Android and iPhone app.
- iPhone app: chips never break inside and full rows move on to the next line; "ganztägig" stays whole at large text sizes.

### Fixed

- Web: the colour world picker shows Pink's colours.

## [0.1.13] - 2026-11-27

### Changed

- Server: when Firebase refuses a message to a phone, the log says why (status and error code, never the phone's token).

## [0.1.12] - 2026-11-27

### Added

- iPhone app: Start with today for you, shopping lists, the calendar with series and birthdays, the meal plan with cooking mode and shopping, to-dos, documents with Apple's document scanner, Mehr with profile, colour world, light or dark, password and notifications. Every release uploads it to TestFlight.
- Notifications to iPhones: the server adds an alert for Apple to every message to a phone.

### Changed

- Meal plan: "Aus dem Plan nehmen" sits at the top of a day, above the recipe list, in the web, Android and iPhone app. On the iPhone a long press on a day takes its meal out too.
- Web: "Liste leeren" and "Liste löschen" from the list tools ask again and work; the question used to close the moment it opened.
- iPhone app: recipe pictures stay inside their frame; the phone is listed as "iPhone-App" under notifications.

## [0.1.11] - 2026-11-27

### Added

- A new colour world "Pink": a candy pink ground with berry buttons, light and dark.

### Changed

- The image check for text recognition leaves more margin around its test page.

### Fixed

- Choosing who may see something no longer closes the form it was opened from (documents, birthdays, to-dos, shopping lists).

## [0.1.10] - 2026-11-27

### Added

- Documents: upload PDF, JPG or PNG (up to 30 MB) on the web, scan with the phone's document scanner or pick a file in the Android app. Each document has a name, a category, an optional "gültig bis" with a reminder 1 week, 1 month or 3 months before, and who may see it.
- The text of every document is recognized in the background (German and English), so the search finds words inside scans too.
- A notification at 09:00 when a document runs out, with the switch "Ablaufende Dokumente".
- Documents are stored encrypted; the key lives apart from the data (`DOCS_KEY_FILE`, see `deploy/compose.yaml`).
- Members whose password the administration chose pick an own one right after signing in (web and Android); this also applies to accounts that exist already.
- Android app: light, dark or as the system has it, under Mehr → Darstellung.
- Start greets by the time of day: "Guten Morgen", "Guten Mittag", "Guten Tag", "Guten Abend", "Gute Nacht".

## [0.1.9] - 2026-11-27

### Added

- Shopping lists can be emptied at once ("Liste leeren"); the list itself stays.

### Fixed

- Meal plan: a tap on a recipe plans it right away, no more scrolling down to Save.
- Shopping for the meal plan works again after its list was deleted: a new family list "Wocheneinkauf" is made, also when none was chosen yet.

## [0.1.8] - 2026-11-27

### Added

- Android app: sign-in that stays signed in, Start with the board, "Heute für dich" and areas, shopping lists with suggestions, ticking and live updates, the calendar with month, week and upcoming views, events, series and birthdays, the meal plan with recipes, cooking mode and shopping for the week, and to-dos.
- Android app: Mehr with name, colour, colour world and password, notifications through Firebase with a tap opening the right page, and updates from the family server.
- The server sends notifications to Android phones (with a Firebase service account) and offers the newest Android app for download.
- Mehr in the web app links the Android app for a first install on a phone.
- The Android app has its own icon: the four l of the wordmark in the family colours.

## [0.1.7] - 2026-11-26

### Added

- Colour worlds: each person picks Salbei, Flieder, Pfirsich, Himmel, Rosé or Sonne under My account, and the whole app takes it on, light and dark, on all their devices.
- A new round "stellwall" wordmark with the four l in the family colours.
- The meal plan has its own tab; everything else is behind the round picture top right.
- Back buttons on every page below an area.
- Calendar week and upcoming views as a compact agenda: a date column beside the events, empty days as a thin line.

### Fixed

- Shopping list: tick boxes line up whether or not an item has an amount.
- Sheets on the iPhone can no longer be pushed sideways by wide date and time fields.

## [0.1.6] - 2026-11-26

### Added

- Push notifications, switched on per device under More → Notifications; each person chooses what they are told about.
- Events entered or changed for you, to-dos given to you, shopping (bundled after five quiet minutes), being set as cook, and birthdays.
- Reminders for events and to-dos at the set time; birthdays, all-day events and to-dos without a time at 18:00 the evening before.
- Quiet from 22:00 to 7:00; reminders for events still come on time. Nobody is told about anything they cannot see, or about their own changes.
- On an iPhone the page explains how to add Stellwall to the home screen first, which Apple requires for notifications.
- Recipe view: tap an ingredient or step to cross it out while cooking.

### Fixed

- Meal plan: without a search word all recipes are listed, not just the first 24; who cooks and servings sit above the list.
- Mealie connection test shows how many recipes there are in total, not just the first page.

## [0.1.5] - 2026-11-26

### Added

- Meal plan: one lunch per day, either a recipe from Mealie or a free text, with who cooks and how many servings.
- Recipe view with ingredients recalculated for the servings and large steps; the screen stays on while it is open.
- "Buy the week's ingredients": what is needed is ticked, pantry items are asked about, everything goes onto one list chosen by the administration and adds up with what is already there.
- Pantry list that everyone can change, filled with common basics.
- Mealie connection under More (administration only); the key is never shown again after saving.
- More shows the running version, and a bar offers to reload when a new version is ready.

## [0.1.4] - 2026-11-26

### Fixed

- Phones: pages no longer move sideways, forms in sheets scroll in one place, and Save stays visible at the bottom, also with the keyboard open.
- Phones: the tab bar hides while typing, the page behind a sheet stays still, and date fields show the full year on small screens.
- Phones: the shopping field moves up when typing so its suggestions are not hidden by the keyboard.

## [0.1.3] - 2026-11-26

### Added

- Calendar with month, week and "upcoming" views, showing everyone's events or only your own.
- Events: all-day or with times, place and note, who it is for, and whether everyone may see it.
- Repeating events weekly, every two weeks, monthly or yearly; changes apply to this one, this and following, or all.
- Birthdays, also for people outside the family, with the age they turn, a reminder lead time and who gets reminded.
- One-time import of a calendar file from Google or Apple, or a shared calendar link, with a preview first; importing the same file again adds nothing twice.
- The start screen lists today's events and birthdays, and the board shows events others entered for you.

## [0.1.2] - 2026-11-26

### Added

- To-dos: who takes care of it, who may see it, a date and time, and repeating on chosen weekdays, daily or monthly.
- "Must be confirmed": such to-dos are checked off, everyone sees who did it, and missed ones stay on top as overdue.
- Reminder times can be set already; they reach the phone once notifications are ready.
- Suggestions while typing from about 180 household tasks, learning from what you type.
- The start screen shows your to-dos for today, and the board shows to-dos others gave you.

### Fixed

- The sign-in and setup pages start at the top on phones.

## [0.1.1] - 2026-11-26

### Added

- Shopping lists: several lists, each with "who may see this", sorted by store section.
- Suggestions while typing from a catalog of about 1,600 everyday items; items you type yourself are learned (from private lists only for yourself).
- Adding the same item twice merges it and adds up the amounts.
- Changes show up on every device right away.
- Checked items stay visible for the rest of the day and disappear at midnight.
- The start screen board shows what others added since you last looked; new entries are highlighted.

### Security

- Build tools updated to versions without known security issues.

## [0.1.0] - 2026-11-26

### Added

- First setup creates an admin account; members sign in once and stay signed in on each device.
- Admins add, edit and remove family members and reset passwords.
- "My account": name, colour, password, signed-in devices, light and dark mode.
- Start screen with the change board and the six areas that come next.
- Installable as an app on phones and desktops.

### Changed

- Repository cleanup: design notes are no longer part of the source tree.

