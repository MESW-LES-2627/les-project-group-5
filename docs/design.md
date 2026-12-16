# Design Report — Gesture-Based Web Instrument

This report describes the design of the project and the reasons behind it. It is updated at the end of every iteration. The sources of the models are in [`design/`](design/): the EventStorming board opens in [diagrams.net](https://app.diagrams.net) and the UML diagrams are [PlantUML](https://plantuml.com) files.

## History

| Iteration | Changes |
|---|---|
| 0 | First version of the EventStorming board, the domain model and the component diagram. |
| 1 | Domain model: Preferences moved to Playing, Calibration Profile added. Components: Vercel, Postgres on Supabase, Health, Settings. Change scenario 1. |
| 2 | Report reorganized, project overview and EventStorming findings added. Domain model: accounts as built, key, scale, layout (pad grid or piano) and sensitivity as preferences. Components: Accounts (sign up, email confirmation, login and logout), Email Sender and API client. Scenario 1 analysis rewritten. Change scenario 2. |
| 3 | Domain model: exercise progress (status, attempts, no stored stars), password reset link, saved copy of the preferences. Components: Settings Sync, saved settings, game progress, password reset and the shared current user; real email over SMTP. Note on scenario 2 (implemented). Design patterns (Adapter, Strategy, Observer, Repository) and code smells (Duplicate Code, Large Class, Shotgun Surgery, Long Method). |

## 1. Project overview

A musical instrument that runs in the browser and is played with hand gestures in front of a webcam: the hand's position chooses the note and its openness sets the volume. It is meant for beginners, for music students without an instrument, and for people with a limited range of motion. See the [vision](iterations/0/vision.md) and the [MVP](iterations/0/mvp.md).

**Central responsibilities:** turn the camera image into sound in real time; let the player adjust the instrument; an ear-training game (planned); optional accounts that keep settings and progress.

**Constraints that shape the design:**

- **Real time runs in the browser.** The camera image never leaves the device, and the network would be too slow for playing.
- **The account is optional.** Every page works without logging in, so the instrument cannot depend on the server.
- **Vercel:** static site plus a serverless API, with no state kept in memory between requests.
- **Postgres on Supabase, used only as a database** ([ADR 001](adr/001-database-choice.md)).
- **Few frameworks:** plain TypeScript, Fastify only for HTTP, hand-written SQL, dependencies created by hand.
- **External systems:** webcam, MediaPipe, Web Audio and an email provider (not chosen yet).

## 2. Domain discovery and modeling

### 2.1. EventStorming results

![EventStorming](design/eventstorming.png)

The board ([source](design/eventstorming.drawio)) shows the player's timeline (account, playing, game) and, for each subdomain, the commands, aggregates, events, policies and external systems.

**Main findings:**

- **Three subdomains.** Playing is **core** (it is what makes the product different), Game is **supporting**, and Accounts is **generic**. They became the main boundaries of the code.
- **Playing is a fast loop.** *Hand Detected → Note Played → Note Stopped* repeats many times per second, and *Hand Lost* must stop the note. So the loop runs in the browser, with the rules kept apart from the camera and audio.
- **Saving is an extra step.** The policies say "*if logged in*, save the settings / progress", so playing works the same without an account. That is why Preferences belong to Playing, not to Accounts ([scenario 2](#42-scenario-2--saving-the-settings-in-the-account-iteration-2)).
- **Account rules:** confirmation email, login blocked after 5 failures in 15 minutes, password reset by email.
- **Hot spots** (open questions): per-user calibration ([scenario 1](#41-scenario-1--per-user-hand-calibration-iteration-1)), head mode, vibrato, more layouts, recording.

### 2.2. Domain model

![Domain model](design/domain-model.png)

The model ([source](design/domain-model.puml)) uses the words of the problem, not of the code.

- **Playing.** The player's **calibration profile** turns a hand gesture into values from 0 to 1. The gesture points at a **pad** of the **layout** (a cell of the pad grid or a key of the piano), and the hand's openness sets the volume. Each pad stands for a **degree** of the **scale** (a key and a mode, major or natural minor).
- **Preferences:** play with (hand, or head and mouth; hand by default), dominant hand, camera preview, key, mode, layout (pad grid or piano) and sensitivity (from 0, Low, to 1, High; 0.5 by default). The sensitivity is chosen only for head mode (the hand always uses the default, 0.5) and scales the calibration: higher sensitivity means a smaller movement reaches every note. An account only keeps a copy of the preferences.
- **Game.** An exercise has a melody (a sequence of degrees). The player has an **exercise progress** for each exercise: its status (in progress, completed or failed), the total number of attempts and the best number of attempts (1 to 3). A round has at most three attempts; the third failure fails the exercise, and the player can restart it. Stars are not stored: they will be computed from the best number of attempts.
- **Accounts.** An account can be used only after its email is confirmed with a **confirmation link** (valid for 24 hours, and it can be sent again). Each logged-in device has a **session** (valid for 30 days). A forgotten password is replaced through a **password reset link** (valid for 30 minutes). The account keeps a saved copy of the preferences, with a version number, so copies saved by older versions of the app can still be read.

**Non-obvious choices:**

- The calibration profile belongs to the player, because it describes the body and the camera, not the music.
- A pad stands for a *degree*, not a pitch, so changing the key doesn't change the layout.

## 3. High-level architecture

![Component diagram](design/component-diagram.png)

[Source](design/component-diagram.puml). Components marked **«planned»** are not built yet.

| Component | Responsibility |
|---|---|
| **Player App** | The pages and the composition root [`main.ts`](../packages/web/src/main.ts), the only place that creates and connects the concrete classes. |
| **Settings** | [`SettingsStore`](../packages/web/src/settings/SettingsStore.ts) holds the player's choices, notifies when one changes and keeps them between visits through the [`SettingsStorage`](../packages/web/src/settings/SettingsStorage.ts) interface. [`CookieSettingsStorage`](../packages/web/src/settings/CookieSettingsStorage.ts) saves them in a cookie for one week (guests, [#34](https://github.com/MESW-LES-2627/les-project-group-5/issues/34)). |
| **Instrument** | The rules of playing (layouts, scale, notes), in the `domain` package, with no dependency on the browser. |
| **Hand Tracking, Sound** | Wrap MediaPipe and Web Audio behind interfaces ([`HandTracker`](../packages/web/src/tracking/HandTracker.ts), [`Synth`](../packages/web/src/audio/Synth.ts)). |
| **API client** | [`ApiClient`](../packages/web/src/api/ApiClient.ts), the only code that calls the server. |
| **Settings Sync** | [`SettingsSync`](../packages/web/src/settings/SettingsSync.ts) listens to `SettingsStore` and, while the player is logged in, loads the settings from the account at login and saves them 0.5 s after the last change. |
| **Game** | Exercises (from `exercises.json`), attempts and melody playback, in the browser. Progress is saved through the API client. |
| **API** | A serverless function built with Fastify. Each feature has a controller, a service and a repository interface, connected in [`createDependencies.ts`](../packages/server/src/createDependencies.ts). |
| **Health** | `GET /api/health`, which checks the server and the database. |
| **Accounts** | Sign up, email confirmation (and sending it again), password reset, and login and logout with a session cookie. |
| **Settings (server)** | `GET` and `PUT /api/settings`: the saved copy of a logged-in player's settings, checked against [`PlayerSettings`](../packages/domain/src/settings/PlayerSettings.ts). |
| **Game Progress** | Records attempts and applies the round rules for each exercise. |
| **Current user** | [`shared/auth`](../packages/server/src/shared/auth/CurrentUser.ts) with the `requireUser` check: routes with a player's own data take the user from the session, never from the request. Settings and Game Progress use it; it reads sessions through the `SessionReader` interface, which Login implements. |
| **Email Sender** | The `EmailSender` interface. `SmtpEmailSender` sends real emails when SMTP is configured; otherwise `ConsoleEmailSender` writes them to the log. |
| **Database access** | One `pg` pool and hand-written SQL to Postgres on Supabase. |

**Why these boundaries:**

- **Real time in the browser, accounts on the server**, connected only through the API client, so the instrument works when the server is down.
- **Domain rules apart from browser APIs.** Playing is the part that changes most, and this boundary lets it change and be tested without a camera or speakers.
- **Interfaces at the server's edges** (repositories, `EmailSender`), so services are tested with fakes and the email provider can be chosen later.

## 4. Future change scenarios: coupling, cohesion, and design decisions

We analyze coupling in three dimensions:

- **Strength:** how much one part knows about another. From strongest to weakest: *intrusive*, *functional* (shared rule), *model* (shared data model), *contract* (only an agreed interface).
- **Distance:** same module, another package, another program over the network, or data stored today and read by future code.
- **Volatility:** how often the parts change (the core subdomain changes most).

Strong coupling is fine at short distance, and long distance is fine with weak coupling. The risk is **strong + distant + volatile**.

### 4.1. Scenario 1 — Per-user hand calibration (Iteration 1)

*Written on 2026-11-04. Analysis rewritten on 2026-11-15 with the three dimensions; the decision did not change.*

#### Change scenario and design context

Everyone plays with the same [`DEFAULT_CALIBRATION_PROFILE`](../packages/domain/src/calibration/CalibrationProfile.ts), so some players can't reach the edge pads or full volume, especially players with a limited range of motion. In the change, a calibration assistant measures the player's ranges and the instrument uses **that player's profile**.

Affected: [`InstrumentLoop`](../packages/web/src/instrument/InstrumentLoop.ts) (keeps the profile `readonly`), [`main.ts`](../packages/web/src/main.ts), [`SettingsStore`](../packages/web/src/settings/SettingsStore.ts), a new calibration page, and saving the profile in the account. `CalibrationProfile` itself doesn't change: a measured profile is just another instance.

#### Coupling and cohesion analysis

| Coupling | Strength | Distance | Volatility | Result |
|---|---|---|---|---|
| `InstrumentLoop` → `CalibrationProfile` | Model (domain type, injected) | Short | High (core) | Balanced: the loop doesn't know where the profile comes from |
| `main.ts` → default profile | Model | Short | Low | Fine: the composition root knows every part |
| Profile → saved in the account | Model | Long | High | Risky; handled in scenario 2 |

- **What breaks:** only the `readonly` profile in the loop, which needs a setter.
- **Cohesion:** the `calibration` module only normalizes values; which profile to use is decided in `main.ts`. `SettingsStore` repeats the same getter, setter and listeners for each setting (two settings on 11-04, five on 11-15).

#### Alternatives, decision, and consequences

- **(a) The loop reads the profile from `SettingsStore`.** Fewer lines, but the loop would depend on a class that changes with every new setting.
- **(b) Inject the profile from `main.ts`,** with `SettingsStore` as the only source and `loop.setCalibrationProfile()`, as already done for the dominant hand.
- **(c) A `CalibrationSource` interface asked every frame.** Weaker coupling, but the distance is already short, so it adds an interface for little gain.

**Decision: (b).** The only coupling to Settings stays in the composition root, and it follows a pattern the team already uses. **Cost:** one setter and a few wiring lines. **Plan:** no change now; when the assistant is built, add the profile to the store, the setter on the loop, the wiring and the page.

> **Note (2026-11-19).** The setter arrived with the sensitivity setting, not with the assistant: [`main.ts`](../packages/web/src/main.ts) listens to the sensitivity in `SettingsStore` and calls `loop.setCalibrationProfile(calibrationForSensitivity(...))`, as decided in (b). The calibration assistant does not exist yet; when it is built, it only needs to provide its measured profile through the same path.

### 4.2. Scenario 2 — Saving the settings in the account (Iteration 2)

*Written on 2026-11-15.*

#### Change scenario and design context

The settings live only in the browser's memory and are lost on reload. That is intended for guests. Story [#35](https://github.com/MESW-LES-2627/les-project-group-5/issues/35) asks that a **logged-in** player's settings be saved automatically, loaded at login on any device, still applied when saving fails (with a message), and reachable only by their owner.

It is plausible because it comes right after login in the backlog, the EventStorming has the policy *"if logged in, save the settings"*, and the `user_settings` table ([migration 002](../packages/server/migrations/002_create_settings_and_progress.sql)) already exists, unused.

Affected: `SettingsStore`, `main.ts`, `ApiClient`, the settings page, a new server feature, the session (login), the `user_settings` table, and the domain types of each setting.

> **Note (2026-11-20).** Guest settings are no longer lost on reload: story [#34](https://github.com/MESW-LES-2627/les-project-group-5/issues/34) keeps them in a cookie for one week. `SettingsStore` receives a `SettingsStorage` in its constructor and only `CookieSettingsStorage` touches `document.cookie`. Saving in the account can be another `SettingsStorage` (or sit next to it) without changing the store. Scales are saved by a fixed `ScaleType.id`, not by the name shown to people, so the server can use the same ids.

#### Coupling and cohesion analysis

| Coupling | Strength | Distance | Volatility |
|---|---|---|---|
| ① Settings page → `SettingsStore` | Model | Short | High |
| ② Browser → server (settings over HTTP) | Model | Long (network) | High |
| ③ Server → `user_settings` | Model, repeated in SQL | Longest (stored data) | High |
| ④ Settings routes → session | Functional | Short | Low (generic) |

① and ④ are balanced. **② and ③ are the risky combination:** they share the meaning of each value across the longest distances, and settings change often (the store went from two to five settings in eleven days). The code already shows the problem: **the table disagrees with the domain.**

| Setting | Domain | `user_settings` |
|---|---|---|
| Layout | `'pad-grid' \| 'single-box'` | `'pad_grid' \| 'piano'` |
| Scale | `ScaleType.MAJOR`, `ScaleType.NATURAL_MINOR` | `'major' \| 'natural_minor'` |
| Sensitivity | Not built yet | Required |

The compiler can't see SQL, so the mismatch went unnoticed until this analysis. Nothing writes to the table yet, but the first save would be rejected by the database. The fix is now recorded in [#35](https://github.com/MESW-LES-2627/les-project-group-5/issues/35).

> **Note (2026-11-19).** Since this analysis, the piano layout and the sensitivity setting were added to the code: two more changes to the settings in three days, which confirms their high volatility. Today the layout values differ only in spelling (`pad_grid` in the table, `pad-grid` in the code), and sensitivity matches the table (a number from 0 to 1). The scale still has no stored form in the code.

**Cohesion:** saving from inside `SettingsStore` would mix keeping the choices (synchronous, never fails) with saving them remotely (asynchronous, may fail, only when logged in).

#### Alternatives, decision, and consequences

- **(a) Mirror the store in the API and the table, and save from each setter.** Least code today, but every new setting touches five places in three languages with nothing checking that they agree, and the store loses cohesion.
- **(b) Store the settings as one opaque JSON column.** The server never changes, but it can't validate what it stores. The coupling moves into the data, where it is hardest to see.
- **(c) One shared contract and a separate sync component:**
  - `PlayerSettings` in the `domain` package, with a version, used by both browser and server. Missing or unknown fields take the default.
  - `SettingsSync` in the browser, which saves through `ApiClient` only when the player is logged in and loads the settings at login.
  - `features/settings/` on the server (`GET`/`PUT /api/settings`), with the user taken from the session.
  - Migration 003 to fix the table.

**Decision: (c).** It turns ② and ③ into contract coupling, checked by the compiler on both sides, and keeps `SettingsStore` with a single job.

**Consequences:** a wrong value is caught at compile time or by the server, not in production; old saved data keeps working; guests are unaffected. The cost is one more type, one more component per side, and a migration per new setting, which we accept so the database can still reject invalid data.

**Plan:** implement in Iteration 3 with #35 (login is already built), in this order: `PlayerSettings`, migration 003, the server feature, the `ApiClient` methods, `SettingsSync`.

> **Note (2026-12-01).** Implemented as decided in (c), in [#117](https://github.com/MESW-LES-2627/les-project-group-5/pull/117) and [#119](https://github.com/MESW-LES-2627/les-project-group-5/pull/119): `PlayerSettings` with a version in `domain`, `features/settings/` on the server and `SettingsSync` in the browser. Three differences from the plan: the migration is **004** (003 had been used for a session index); at login the **account wins** if it has saved settings, otherwise the settings on screen (from the guest cookie) are saved to it; and `SettingsSync` saves **0.5 s after the last change**, so dragging the sensitivity slider sends one request. If loading fails, the next change saves everything on screen. The user is taken from the session in `shared/auth`, not from Login, to respect the rule that server features don't import each other.

## 5. Existing design pattern instances

All code links and numbers in sections 5 and 6 point to commit [`66a835d`](https://github.com/MESW-LES-2627/les-project-group-5/tree/66a835d05d86f070d9bac61f2fb09df769c757aa) (2026-12-01), so the evidence does not change when the code does.

### 5.1. Keeping the real-time loop independent of MediaPipe — Adapter

#### Problem in context

The instrument loop needs, on every frame, the hands in the camera image. MediaPipe gives them in its own format, loads a model asynchronously, needs strictly increasing timestamps and can fail on the GPU. If the loop used MediaPipe directly, the core of the product would depend on a library we don't control, and it could only be tested with a real camera.

#### The pattern: selection and implementation

**Pattern and rationale.** [Adapter](https://refactoring.guru/design-patterns/adapter) (GoF): the loop talks to an interface written in our own terms (`TrackedHand`), and one class converts MediaPipe to it. It fits because the problem is an *incompatible interface* of an external library, not a missing feature.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Client | [`InstrumentLoop`][loop-tracker] | Calls `tracker.detect()` on every frame ([`tick`][loop-tick]) |
| Target | [`HandTracker`][hand-tracker] | `init()` and `detect()`, returning our `TrackedHand[]` |
| Adapter | [`MediaPipeHandTracker`][mp-tracker] | Calls `detectForVideo()`, fixes timestamps and converts the result ([`detect`][mp-detect]) |
| Adaptee | `HandLandmarker` from `@mediapipe/tasks-vision` | Only this file may import it (ESLint rule) |
| Test double | [`FakeHandTracker`][fake-tracker] | Returns the hands a test gives it |

The same pattern hides Web Audio ([`Synth`][synth] / [`WebAudioSynth`][webaudio]) and email ([`EmailSender`][email-sender] with [`ConsoleEmailSender`][console-sender] and [`SmtpEmailSender`][smtp-sender], chosen in [`createDependencies.ts`][deps-email]).

**Illustration:**

![Adapter](design/pattern-adapter.png)

#### Consequences and alternatives

- **Benefits.** The loop and the domain never see MediaPipe types. [`InstrumentLoop.test.ts`](https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/instrument/InstrumentLoop.test.ts) runs without a camera. The GPU-to-CPU fallback lives only in the adapter. With email, the real SMTP sender was added without touching `AccountService`.
- **Costs.** One more interface and a conversion on every frame (cheap: a few landmarks). The interface must stay small, or the fake becomes hard to keep.
- **Alternative: call MediaPipe in the loop.** Less code, but the loop could only be tested with a camera, and a library update would touch the core. Rejected because playing is the core subdomain, the part that changes most.

### 5.2. Changing how notes are arranged while playing — Strategy

#### Problem in context

The same eight degrees can be arranged in different ways: a 2×4 pad grid, two columns on narrow screens, or a piano keyboard. Each arrangement draws different regions and answers "which degree is at this point?" differently. The arrangement changes while the app runs, when the player picks another layout or when the screen width crosses 720 px. The rest of the instrument (tracking, volume, sound) must not care which one is active.

#### The pattern: selection and implementation

**Pattern and rationale.** [Strategy](https://refactoring.guru/design-patterns/strategy) (GoF): a family of interchangeable algorithms behind one interface, chosen at run time. It fits because the variation is a whole algorithm (geometry and hit testing), not a parameter.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Strategy | [`Layout`][layout] | `regions(scale)` to draw and `hitTest(point)` to find the degree |
| Concrete strategies | [`PadGridLayout`][pad-grid], [`TwoColumnLayout`][two-column], [`PianoLayout`][piano], [`SingleBoxLayout`][single-box] | Single box is a prototype, no longer a player choice ([`SettingsPage.ts`][single-box-note]) |
| Context | [`Instrument`][instrument] | Keeps a `Layout` and replaces it with `setLayout()` |
| Client | [`main.ts`][main-layouts] | Maps the setting to a strategy (pad grid → two columns on narrow screens) and [applies it][main-apply-layout] when the setting or the screen changes |

**Illustration:**

![Strategy](design/pattern-strategy.png)

#### Consequences and alternatives

- **Benefits.** The piano ([#96](https://github.com/MESW-LES-2627/les-project-group-5/pull/96)) was added as a new strategy class; tracking and sound did not change. It still needed two lines in the `Layout` interface and drawing code in `InstrumentPage` (see Costs). Each layout is tested alone (`PianoLayout.test.ts`, `PadGridLayout.test.ts`).
- **Costs.** The choice of strategy lives in `main.ts`, which is already too large (see 6.2). A layout that looks very different still reaches outside its class: the piano draws keys outside the scale, so it changed the `Layout` interface and the page that draws the cells.
- **Alternative: one class with a `switch` on the layout kind.** Fine for two layouts, but every new layout would touch the same method and its tests. Rejected because layouts are a hot spot from the EventStorming ("more layouts").

### 5.3. Telling several parts that a setting changed — Observer

#### Problem in context

When the player changes a setting, several parts must react: the loop (sensitivity), the instrument (layout), the sound and the page (key and scale), the settings page, and, for a logged-in player, the copy in the account. `SettingsStore` must not depend on those parts: some are in the browser, and the account is on the server (see [scenario 2](#42-scenario-2--saving-the-settings-in-the-account-iteration-2)).

#### The pattern: selection and implementation

**Pattern and rationale.** [Observer](https://refactoring.guru/design-patterns/observer) (GoF): the store keeps a list of listeners and calls them after a change; each part subscribes itself. It fits because the number of interested parts grows and the store must stay unaware of them.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Subject | [`SettingsStore`][store-subscribe] | One `subscribe…()` per setting, and [`subscribeChanges()`][store-changes] for any change. Each returns a function that unsubscribes |
| Notification | [`persist()`][store-persist] and each setter | Calls the listeners after a real change only |
| Observers | Functions in [`main.ts`][main-observers] (`applyLayout`, `applyScale`, `applySensitivity`) | Update the instrument, the loop, the sound and the pages |
| Observer | [`SettingsSync`][sync] | [Subscribes on login][sync-start], [saves 0.5 s after the last change][sync-changed], unsubscribes on logout |

**Illustration:**

![Observer](design/pattern-observer.png)

#### Consequences and alternatives

- **Benefits.** Saving in the account was added without changing what the store does: `SettingsSync` only subscribes. The store is tested without any of its observers.
- **Costs.** The flow is harder to follow: to know what a setting change does, one has to find every `subscribe…()` call. The store repeats the same listener code for each setting (to be addressed in Iteration 4).
- **Alternative: the settings page calls each part directly.** Simple, but the page would know the loop, the sound and the account, and a change coming from another place (log out, loading from the account) would have to repeat those calls. Rejected for that coupling.

### 5.4. Keeping business rules apart from SQL — Repository

#### Problem in context

The server rules (an account logs in only after confirming its email, the third failed attempt ends a round, only the owner reads their settings) need to read and save data. The project uses hand-written SQL with no ORM. If the services wrote SQL, the rules could only be tested with a real Postgres, and a change in a table would spread through the rules.

#### The pattern: selection and implementation

**Pattern and rationale.** Repository is not a GoF pattern. We use the definitions from:

- Martin Fowler et al., *Patterns of Enterprise Application Architecture*, Addison-Wesley, 2002 (ISBN 0-321-12742-0), chapter 13, pattern "Repository" by Edward Hieatt and Rob Mee. Summary in [Fowler's catalog](https://martinfowler.com/eaaCatalog/repository.html): it "mediates between the domain and data mapping layers using a collection-like interface".
- Eric Evans, *Domain-Driven Design: Tackling Complexity in the Heart of Software*, Addison-Wesley, 2003 (ISBN 978-0-321-12521-7), chapter 6 "The Life Cycle of a Domain Object", section "Repositories".

**Situation:** a service needs objects that live in the database. **Problem:** the service should express rules in domain terms, without knowing how the data is stored. **Resolution:** the service depends on an interface with domain-oriented methods; one class implements it with SQL, and the tests use an in-memory implementation. Our repositories are closer to Evans' description (methods named after domain needs, one per aggregate) than to Fowler's (a collection with query objects): we have no generic query language, only the questions each service needs.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Client (domain logic) | [`SettingsService`][settings-service] | Depends only on the interface |
| Repository | [`SettingsRepository`][settings-repo] | `find(userId)`, `save(userId, settings, savedAt)` |
| Data mapping | [`PostgresSettingsRepository`][pg-settings-repo] | The only place with the `user_settings` SQL |
| Test double | [`InMemorySettingsRepository`][mem-settings-repo] | Used in the controller and service tests |
| Wiring | [`createDependencies.ts`][deps-repos] | Creates the Postgres implementations and injects them |

The same structure exists in [`AccountRepository`][account-repo], [`SessionRepository`][session-repo] and [`ExerciseProgressRepository`][progress-repo], and the architecture rules enforce it: only `Postgres*.ts` files may import `pg`.

**Illustration:**

![Repository](design/pattern-repository.png)

#### Consequences and alternatives

- **Benefits.** All service tests run without a database. The SQL of each feature is in one class, so a table change (like migration 004 in scenario 2) does not reach the services.
- **Costs.** Each feature has an interface, a Postgres class and a fake to keep in step. Some interfaces are wide and command-like (`AccountRepository` has six operations), closer to a data access object than to a collection.
- **Alternative: services call SQL helpers directly** (a Table Data Gateway). Less code, but services would need a database in every test. Rejected because the rules are what we most need to test.

## 6. Existing code smells and possible refactorings

Smell names and refactorings follow the [refactoring.guru catalog](https://refactoring.guru/refactoring/smells). Numbers come from the project's ESLint rules (`max-lines` 300, `complexity` 10).

### 6.1. Duplicate Code — the `find()` helper in every page

**Location and evidence.** [Duplicate Code](https://refactoring.guru/smells/duplicate-code). The same function, "find an element or throw", is copied in nine pages: [`ConfirmEmailPage`][find-1], [`ForgotPasswordPage`][find-2], [`GamePage`][find-3], [`InstrumentPage`][find-4], [`LoginPage`][find-5], [`ResendConfirmationPage`][find-6], [`ResetPasswordPage`][find-7], [`SettingsPage`][find-8], [`SignUpPage`][find-9]. Six copies are identical; three have already drifted: `InstrumentPage`, `SettingsPage` and `GamePage` use another error message, and `GamePage` also takes a `ParentNode`.

**Design consequences.** Small, but it grows with every page (four copies on 2026-11-15, nine today) and the copies already drift. A better error message, or a change in how missing elements are reported, needs nine edits.

**Possible refactoring.** [Extract Method](https://refactoring.guru/extract-method) into one shared function (for example `pages/dom.ts`), then replace each copy with an import. Behaviour to keep: throw with the missing selector. Low risk, but the pages have no unit tests, so the check is manual: open each page once.

**Implementation status.** Not done.

### 6.2. Large Class — the web composition root `main.ts`

**Location and evidence.** [Large Class](https://refactoring.guru/smells/large-class). [`main.ts`][main] has 421 lines; ESLint counts 348 without blank lines and comments, above its limit of 300. Besides creating the objects, it holds the screen routes ([lines 69–90][main-routes]), the game mode ([147–178][main-game]), the wiring of every setting ([202–266][main-settings]), the account pages ([296–318][main-accounts]) and the login and logout flow ([from line 320][main-login]).

**Design consequences.** It is the only place that wires objects (on purpose, see 5.2 and 5.3), but it also contains behaviour, which is not tested: `main.ts` has no tests. It changed in 12 commits between the Iteration 2 report and this one, almost one per feature.

**Possible refactoring.** [Extract Class](https://refactoring.guru/extract-class), in small steps: a `Router` for the routes, an `InstrumentSession` for start, stop and errors of the instrument, and an `AccountFlow` for login, logout and `SettingsSync`. `main.ts` keeps only the creation of objects. Risk: the order of the wiring matters (for example, the session check before the game page), so each step should come with a test of the extracted class.

**Implementation status.** Not done.

### 6.3. Shotgun Surgery — the game rules live in two places

**Location and evidence.** [Shotgun Surgery](https://refactoring.guru/smells/shotgun-surgery). Adding an exercise needs a change in [`exercises.json`][exercises-json] **and** in the fixed list [`exerciseIds`][exercise-ids] of the server, as the code comment itself warns; forgetting the second makes the server reject the progress. The rule "three attempts per round" is written three times: [`=== 3`][rule-status] and [`>= 3`][rule-final] in `ExerciseProgressService`, and [`=== 3`][rule-web] in the browser's `GameProgressController`.

**Design consequences.** One rule change (four attempts, a new exercise) needs coordinated edits in two packages with nothing to check that they agree. It is the same kind of long-distance coupling that scenario 2 analysed, and the game rules are also the only rules outside the `domain` package.

**Possible refactoring.** [Replace Magic Number with Symbolic Constant](https://refactoring.guru/replace-magic-number-with-symbolic-constant) (`ATTEMPTS_PER_ROUND`), then [Move Method](https://refactoring.guru/move-method) / [Move Field](https://refactoring.guru/move-field) to put the round rules and the exercise list in `domain`, used by both the browser and the server. Risk: the server would read the exercises from `domain` instead of the JSON file, so the file has to move or be generated. The existing service tests protect the rules.

**Implementation status.** Not done.

### 6.4. Long Method — `InstrumentPage.render`

**Location and evidence.** [Long Method](https://refactoring.guru/smells/long-method). [`render`][render] (lines 200–230) has a cyclomatic complexity of 14 (ESLint limit 10). In one method it moves the pointer, changes the selected cell, updates the volume bar, writes the debug panel and sets the status message.

**Design consequences.** It runs on every frame, so a mistake is visible at once, but it is hard to change one part without reading all of it, and its branches are not tested separately.

**Possible refactoring.** [Extract Method](https://refactoring.guru/extract-method) for each part (`showPointer`, `showSelectedCell`, `showVolume`, `showDebug`), with `render` calling them in order. No behaviour change; the risk is low, and each extracted method can get a small test with a fake frame.

**Implementation status.** Not done.

[loop-tracker]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/instrument/InstrumentLoop.ts#L37
[loop-tick]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/instrument/InstrumentLoop.ts#L101-L108
[hand-tracker]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/tracking/HandTracker.ts#L8-L14
[mp-tracker]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/tracking/MediaPipeHandTracker.ts#L16
[mp-detect]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/tracking/MediaPipeHandTracker.ts#L47-L55
[fake-tracker]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/tracking/FakeHandTracker.ts#L8
[synth]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/audio/Synth.ts#L6
[webaudio]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/audio/WebAudioSynth.ts#L27
[email-sender]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/shared/email/EmailSender.ts#L12
[console-sender]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/shared/email/ConsoleEmailSender.ts#L8
[smtp-sender]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/shared/email/SmtpEmailSender.ts#L16
[deps-email]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/createDependencies.ts#L51
[layout]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/domain/src/layouts/Layout.ts#L13-L22
[pad-grid]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/domain/src/layouts/PadGridLayout.ts#L40
[two-column]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/domain/src/layouts/TwoColumnLayout.ts#L29
[piano]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/domain/src/layouts/PianoLayout.ts#L36
[single-box]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/domain/src/layouts/SingleBoxLayout.ts#L15
[single-box-note]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/SettingsPage.ts#L9
[instrument]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/domain/src/instrument/Instrument.ts#L22-L30
[main-layouts]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/main.ts#L97-L103
[main-apply-layout]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/main.ts#L202-L210
[store-subscribe]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/settings/SettingsStore.ts#L167-L201
[store-changes]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/settings/SettingsStore.ts#L161-L165
[store-persist]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/settings/SettingsStore.ts#L226-L230
[main-observers]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/main.ts#L202-L266
[sync]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/settings/SettingsSync.ts#L24
[sync-start]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/settings/SettingsSync.ts#L40-L59
[sync-changed]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/settings/SettingsSync.ts#L71-L79
[settings-service]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/features/settings/SettingsService.ts#L12-L14
[settings-repo]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/features/settings/SettingsRepository.ts#L7-L13
[pg-settings-repo]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/features/settings/PostgresSettingsRepository.ts#L15
[mem-settings-repo]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/features/settings/testDoubles.ts#L6
[deps-repos]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/createDependencies.ts#L31-L42
[account-repo]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/features/accounts/AccountRepository.ts#L54
[session-repo]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/features/accounts/SessionRepository.ts#L18
[progress-repo]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/features/gameProgress/ExerciseProgressRepository.ts#L18
[find-1]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/ConfirmEmailPage.ts#L85
[find-2]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/ForgotPasswordPage.ts#L77
[find-3]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/GamePage.ts#L365
[find-4]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/InstrumentPage.ts#L242
[find-5]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/LoginPage.ts#L94
[find-6]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/ResendConfirmationPage.ts#L99
[find-7]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/ResetPasswordPage.ts#L139
[find-8]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/SettingsPage.ts#L205
[find-9]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/SignUpPage.ts#L133
[main]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/main.ts
[main-routes]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/main.ts#L69-L90
[main-game]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/main.ts#L147-L178
[main-settings]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/main.ts#L202-L266
[main-accounts]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/main.ts#L296-L318
[main-login]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/main.ts#L320
[exercises-json]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/public/exercises.json
[exercise-ids]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/features/gameProgress/ExerciseProgressService.ts#L7-L8
[rule-status]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/features/gameProgress/ExerciseProgressService.ts#L67
[rule-final]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/server/src/features/gameProgress/ExerciseProgressService.ts#L57
[rule-web]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/GameProgressController.ts#L335-L337
[render]: https://github.com/MESW-LES-2627/les-project-group-5/blob/66a835d05d86f070d9bac61f2fb09df769c757aa/packages/web/src/pages/InstrumentPage.ts#L200-L230
