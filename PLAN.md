# PLAN.md — Laravel Apps Script (Lascript) Architecture

Phase 1 MVP execution plan and architecture specification for **Laravel Apps Script** (`laravel-appsscript`, nickname **Lascript**).

> Multiverse tagline: **"Every cell deserves a model."**

---

## 1. High-Level Request Lifecycle

Lascript uses Google Apps Script's native Web App deployment (`doGet(e)` and `doPost(e)`) as the HTTP transport. There is no custom HTTP server.

```text
Google Apps Script Web App (doGet / doPost)
  │
  ▼
Lascript.handle(e, httpMethod)
  ├── Lascript.boot()                 # Idempotent route + migration registration
  ├── LascriptRequest.fromEvent()     # Parses pathInfo, query, JSON/form body, _method spoofing
  │
  ▼
Route.dispatch(request)
  ├── Match route + extract {params}  # 404 if unmatched path, 405 if unmatched method
  ├── Global middleware pipeline      # Lascript.use() / Route.use()
  ├── Route & group middleware        # e.g. tokenAuthMiddleware
  ├── Controller / handler execution
  │     ├── validate(request, rules)  # Throws LascriptValidationError -> 422 JSON error bag
  │     ├── Model (Eloquent-lite)     # Reads/writes Google Sheets tabs
  │     ├── dispatch(job)             # Sync execution for ShouldQueue jobs
  │     └── View.render(name, data)   # Blade-lite regex/token engine
  │
  ▼
LascriptResponse.toGasOutput()
  ├── json / text -> ContentService.createTextOutput(...).setMimeType(...)
  └── html / redirect -> HtmlService.createHtmlOutput(...)
```

---

## 2. Module Map

```text
laravel-appsscript/
  PLAN.md                             # Architecture, module map, key decisions
  README.md                           # Deadpan overview, verbatim quickstart, curl examples, FAQ, roadmap
  src/
    Http.gs                           # LascriptRequest (Request), LascriptResponse (Response), tokenAuthMiddleware
    Router.gs                         # LascriptRoute, LascriptRouter (Route), prefix/middleware groups, dispatch
    Validation.gs                     # validate(), validateSafe(), LascriptValidationError (422 error bag)
    Model.gs                          # Model base class, LascriptQuery, Google Sheets CRUD
    Schema.gs                         # Schema DSL (createTable, dropIfExists, hasTable), migrate(), migrateRollback()
    View.gs                           # View Blade-lite compiler ({{ }}, {!! !!}, @if/@else/@endif, @foreach/@endforeach)
    Queue.gs                          # ShouldQueue marker, LascriptQueue (sync by default), dispatch()
    Artisan.gs                        # onOpen() "Lascript" menu + editor-callable Artisan commands
    Lascript.gs                       # Lascript bootstrapper, doGet(e), doPost(e)
  example-app/
    Models/Post.gs                    # Post extends Model + registerAppMigrations()
    Controllers/PostController.gs     # PostController CRUD + Blade-lite views + PostPublishedJob + Sheet UI bridges
    routes.gs                         # registerAppRoutes() for /, /ui/posts, /posts, /admin/routes
    views/posts/index.html            # Posts list + create/edit/delete UI (Sheet modal + Web App compatible)
    views/posts/show.html             # Single post detail view
  tests/
    TestRunner.gs                     # Zero-dependency assert helpers, Logger + test_results tab writer, runAllTests()
    Routing.test.gs                   # Routing, params, named routes, groups, auth middleware, _method spoofing, 404/405
    Validation.test.gs                # Validation rules (required, string, integer, email, min, max) + 422 JSON response
    Model.test.gs                     # Model CRUD, auto-increment ID, where() queries, View.compile, Queue.dispatch
    Migration.test.gs                 # Schema DSL, migrate(), idempotent re-run, migrateRollback()
```

---

## 3. Key Architectural Decisions (Apps Script V8)

### 3.1 Routing via `e.pathInfo` and `_method` Spoofing
- Google Apps Script Web Apps append route paths after `/exec` (e.g. `/exec/posts/1`), populating `e.pathInfo` (`"posts/1"`). `LascriptRequest.fromEvent` normalizes leading and trailing slashes so root resolves to `'/'` and `posts/1/` resolves to `'/posts/1'`, with `?path=` as a fallback.
- Apps Script Web Apps only expose `doGet(e)` and `doPost(e)`. There is no `doPut` or `doDelete`.
- Lascript supports Laravel-style `_method` spoofing on `POST` requests via `query._method`, `json._method`, or `body._method` (`PUT`, `PATCH`, `DELETE`).

### 3.2 Honest HTTP Status Codes & `curl` Behavior
- `ContentService` always sends HTTP `200 OK` on the wire (after Google's initial `302 Found` redirect to `script.googleusercontent.com`), and `HtmlService` does not allow custom status headers either.
- `LascriptResponse` tracks the semantic status code (`200`, `201`, `302`, `401`, `404`, `405`, `422`, `500`) in memory and embeds `status` in framework JSON responses (like 422 validation bags, 401, 404, 405) so API consumers and tests inspect real status codes honestly.
- When calling `POST` endpoints via `curl`, commands use `curl -L -H "Content-Type: application/json" -d '...' <url>` **without** `-X POST`. Passing `-X POST` alongside `-L` causes `curl` to replay `POST` onto Google's redirect target (`script.googleusercontent.com`), which returns HTTP `405 Method Not Allowed`.

### 3.3 Flat Global Scope & File Load Order
- The Apps Script editor flattens all `.gs` files into a single global V8 scope and evaluates top-level statements in file order.
- Every class, constant, and function across `src/`, `example-app/`, and `tests/` uses a globally unique name.
- `class Post extends Model` requires `Model.gs` to be evaluated before `Post.gs`. The README quickstart documents exact paste order (`src/` core files first, then `example-app/` files, then `tests/`).
- Route and migration definitions live inside `registerAppRoutes()` and `registerAppMigrations()` functions, called lazily during `Lascript.boot()` or `migrate()`, avoiding top-level initialization race conditions.

### 3.4 Sheets as the Database (Zero-Dependency Store)
- One spreadsheet tab per table (`posts`, `migrations`, `test_results`).
- Row 1 holds column headers. Column A is always the auto-increment integer `id`.
- `Model.save()` assigns `max(id) + 1` on insert (no `LockService` in Phase 1; noted with a `// ponytail:` comment) and updates the matching row in place when `id` already exists.
- Empty tables (`lastRow <= 1`) short-circuit before calling `sheet.getRange(2, ...)` so Apps Script never throws an invalid range error.
- `Schema.dropIfExists` guards against deleting the final remaining sheet in a workbook.

### 3.5 Security & Blade-Lite Templating
- Zero `eval()` and zero `new Function()` anywhere in the codebase.
- `View.compile()` is a lightweight regex/token compiler (~115 lines) supporting `@foreach(list as item)`, `@if(cond)` / `@else` / `@endif`, HTML-escaped `{{ expr }}`, and raw `{!! expr !!}`.
- Property path resolution explicitly blocks `__proto__`, `constructor`, and `prototype`.
- Redirect responses validate target URLs against `^(/|https?://)` before emitting `HtmlService` meta-refresh/navigation output.

### 3.6 Artisan Menu & Editor Parity
- `onOpen()` registers a `"Lascript"` custom spreadsheet menu (`Serve info`, `Route list`, `Migrate`, `Migrate: rollback`, `Make controller`, `Make model`, `Posts UI`, `Run tests`).
- Every menu handler (`artisanServeInfo`, `artisanRouteList`, `artisanMigrate`, `artisanMigrateRollback`, `artisanMakeController`, `artisanMakeModel`, `artisanOpenPostsUi`, `artisanRunTests`) safely falls back when `SpreadsheetApp.getUi()` is unavailable (e.g., when run directly from the Apps Script editor or headless test runner) and always logs to `Logger`.

### 3.7 Queue-Lite (Sync Default)
- `ShouldQueue` provides a class marker (`static get shouldQueue() { return true; }`).
- `dispatch(job)` executes `job.handle()` synchronously by default in Phase 1 so the example app works immediately with zero trigger setup, while `LascriptQueue.fake()` enables test assertions without side effects.

---

## 4. Phase 1 Scope Boundary

**Included in Phase 1 (this build):**
- Routing DSL (`get`, `post`, `put`, `delete`, `{param}`, named routes, prefix + middleware groups)
- Global + per-route middleware pipeline + `tokenAuthMiddleware`
- `Request` / `Response` wrappers over `ContentService` and `HtmlService`
- `validate()` with `required`, `string`, `integer`, `email`, `min`, `max` and Laravel 422 error bags
- `Model` base class over Google Sheets (`all`, `find`, `create`, `where`, `save`, `delete`)
- `Schema` DSL + `migrate()` / `migrateRollback()` tracked in `migrations` tab
- Blade-lite `View` engine + `.html` templates
- `"Lascript"` Artisan menu + editor-callable functions
- Sync `Queue` + `dispatch()` + `ShouldQueue`
- Full `Post` CRUD example app (JSON API + Sheet UI) + zero-dependency test runner writing to `Logger` and `test_results`

**Explicitly excluded (Phase 2 roadmap only):**
- Eloquent relations (`hasMany` / `belongsTo`)
- Auth scaffolding
- Time-driven trigger queue worker / scheduler
- `tinker` REPL in a spreadsheet cell
- Real SQL via Apps Script `Jdbc`
- Task scheduler
