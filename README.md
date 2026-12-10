# Laravel Apps Script (Lascript)

> **"Every cell deserves a model."**

A Laravel-inspired web framework written in idiomatic Google Apps Script (V8 runtime). No TypeScript build step, no npm dependencies, no external database. Your Google Sheet is the database, and Google's Web App deployment is the HTTP engine.

## Why does this exist?

Laravel officially went to Rust and Go. The community answered with COBOL (twice), Brainfuck, HolyC, Assembly, a TI-83 calculator, and PowerShell. Google Apps Script is next: the spreadsheet macro language, finally getting a web framework.

To be completely clear: **this is a joke and an experiment. It is not for production.** Every HTTP `ContentService` response returns `200 OK` on the wire after a `302` redirect, there is no `doPut` or `doDelete`, and your ORM is literally `sheet.getRange()`. Still, it has routing, middleware, 422 validation bags, Eloquent-lite models, migrations, Blade-lite views, a queue facade, Artisan in a spreadsheet menu, and a working test runner.

---

## Quickstart (Copy-Paste into a Plain Google Sheet)

Zero `clasp`, zero Node, and zero paid Google Workspace features required.

### 1. Clone the repository (optional, to grab the files locally)

```bash
git clone https://github.com/rzwibowo/lappscript.git
cd lappscript
```

### 2. Create a Google Sheet and open Apps Script

1. Create a new blank Google Sheet at [sheets.new](https://sheets.new).
2. Open **Extensions > Apps Script**.
3. Delete the default `Code.gs` file (or overwrite it with the first file below).

### 3. Paste the files in load order

Apps Script evaluates `.gs` files in the order shown in the editor's left sidebar (or alphabetically), and JavaScript `class` declarations are not hoisted. **Add the `src/` files before `example-app/`** so `Model` is defined before `class Post extends Model`.

Add these **Script (`.gs`)** files in order:

1. `01_Http` (`src/Http.gs`)
2. `02_Router` (`src/Router.gs`)
3. `03_Validation` (`src/Validation.gs`)
4. `04_Model` (`src/Model.gs`)
5. `05_Schema` (`src/Schema.gs`)
6. `06_View` (`src/View.gs`)
7. `07_Queue` (`src/Queue.gs`)
8. `08_Artisan` (`src/Artisan.gs`)
9. `09_Lascript` (`src/Lascript.gs`)
10. `10_Post` (`example-app/Models/Post.gs`)
11. `11_PostController` (`example-app/Controllers/PostController.gs`)
12. `12_routes` (`example-app/routes.gs`)
13. `13_TestRunner` (`tests/TestRunner.gs`)
14. `14_Routing.test` (`tests/Routing.test.gs`)
15. `15_Validation.test` (`tests/Validation.test.gs`)
16. `16_Model.test` (`tests/Model.test.gs`)
17. `17_Migration.test` (`tests/Migration.test.gs`)

Add these **HTML (`.html`)** files via **+ > HTML**:

1. `posts_index` (`example-app/views/posts/index.html`)
2. `posts_show` (`example-app/views/posts/show.html`)

Click **Save**.

### 4. Run Migrations from the Spreadsheet Menu

1. Reload your Google Sheet tab in the browser.
2. Wait a few seconds for the custom **Lascript** menu to appear next to **Help**.
3. Click **Lascript > Migrate** (authorize the script when Google prompts you).
   - This creates the `migrations` tab and the `posts` tab with bold, frozen headers (`id`, `title`, `body`, `author`, `created_at`, `updated_at`).

### 5. Deploy as a Web App

1. Back in the Apps Script editor, click **Deploy > New deployment**.
2. Click the gear icon next to *Select type* and choose **Web app**.
3. Set **Execute as**: `Me`.
4. Set **Who has access**: `Anyone` (required for anonymous `curl` calls; Google otherwise redirects to a login HTML page).
5. Click **Deploy** and copy your Web App URL:
   `https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec`

### 6. Test the API with `curl`

Export your URL once to keep commands short:

```bash
export LASCRIPT_URL="https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec"
```

> **Important `curl` rule for Apps Script:** Never pass `-X POST` together with `-L` and `-d`. Google Apps Script responds with a `302 Found` redirect to `script.googleusercontent.com`; forcing `-X POST` causes `curl` to replay `POST` onto the redirect target and get HTTP `405 Method Not Allowed`. Using `-L -d '...'` without `-X POST` lets `curl` follow the redirect properly.

**Create a post (`POST /posts`):**

```bash
curl -L -H "Content-Type: application/json" \
  -d '{"title":"Hello Sheets","body":"Every cell deserves a model.","author":"ada@example.com"}' \
  "$LASCRIPT_URL/posts"
```

**Trigger a Laravel-style 422 validation error (`POST /posts`):**

```bash
curl -L -H "Content-Type: application/json" \
  -d '{"title":"Hi","body":"no","author":"not-an-email"}' \
  "$LASCRIPT_URL/posts"
```

**List all posts (`GET /posts`):**

```bash
curl -L "$LASCRIPT_URL/posts"
```

**Fetch a single post (`GET /posts/1`):**

```bash
curl -L "$LASCRIPT_URL/posts/1"
```

**Update a post (`PUT /posts/1` via `_method` spoofing):**

```bash
curl -L -H "Content-Type: application/json" \
  -d '{"_method":"PUT","title":"Hello Updated Sheets","body":"Updated directly in row 2.","author":"ada@example.com"}' \
  "$LASCRIPT_URL/posts/1"
```

**Delete a post (`DELETE /posts/1` via `_method` spoofing):**

```bash
curl -L -H "Content-Type: application/json" \
  -d '{"_method":"DELETE"}' \
  "$LASCRIPT_URL/posts/1"
```

**Call a middleware-protected route (`GET /admin/routes`):**

```bash
# Returns 401 JSON payload:
curl -L "$LASCRIPT_URL/admin/routes"

# Returns 200 JSON route table (default demo token unless LASCRIPT_API_TOKEN ScriptProperty is set):
curl -L "$LASCRIPT_URL/admin/routes?token=lascript-secret"
```

Open `$LASCRIPT_URL` in a browser to view the Blade-lite Web UI, or click **Lascript > Posts UI** inside the spreadsheet to manage rows from a Sheets modal dialog.

---

## What's Inside (Phase 1 Features)

| Module | File | What it does |
| --- | --- | --- |
| Bootstrap & Transport | [src/Lascript.gs](src/Lascript.gs) | `doGet(e)` / `doPost(e)` native Web App entry points and idempotent `Lascript.boot()` |
| HTTP Wrappers & Auth | [src/Http.gs](src/Http.gs) | `Request` (`query`, `body`, `json`, `params`, `_method`), `Response` (`json`, `view`, `html`, `text`, `redirect`), `tokenAuthMiddleware` |
| Router & Middleware | [src/Router.gs](src/Router.gs) | `Route.get/post/put/delete`, `/posts/{id}` params, `.name()`, `Route.url()`, `Route.group({ prefix, middleware })`, `Route.use()` |
| Validation | [src/Validation.gs](src/Validation.gs) | `validate(request, rules)` supporting `required`, `string`, `integer`, `email`, `min`, `max` with 422 Laravel error bags |
| Eloquent-lite | [src/Model.gs](src/Model.gs) | `Model` over Sheets (`all()`, `find()`, `create()`, `where()`, `save()`, `delete()`), auto-increment `id` in column A |
| Schema & Migrations | [src/Schema.gs](src/Schema.gs) | `Schema.createTable()`, `dropIfExists()`, `hasTable()`, `migrate()`, `migrateRollback()` tracked in `migrations` tab |
| Blade-lite Views | [src/View.gs](src/View.gs) | Zero-`eval` template compiler supporting `{{ escaped }}`, `{!! raw !!}`, `@if`/`@else`/`@endif`, `@foreach`/`@endforeach` |
| Queue-lite | [src/Queue.gs](src/Queue.gs) | `ShouldQueue` marker and `dispatch(job)` running synchronously in Phase 1 (with `LascriptQueue.fake()` for tests) |
| Artisan (Sheets Edition) | [src/Artisan.gs](src/Artisan.gs) | Custom **Lascript** spreadsheet menu (`Serve info`, `Route list`, `Migrate`, `Migrate: rollback`, `Make controller`, `Make model`, `Posts UI`, `Run tests`) + callable functions |
| Test Runner | [tests/TestRunner.gs](tests/TestRunner.gs) | Zero-dependency `assert*` helpers writing to `Logger` and the `test_results` tab |

---

## Honest Apps Script Constraints

1. **No `doPut` or `doDelete` in Apps Script:** Web Apps only invoke `doGet(e)` and `doPost(e)`. Lascript handles `PUT`, `PATCH`, and `DELETE` via Laravel-style `_method` spoofing over `POST` (`{"_method":"PUT"}` or `?_method=DELETE`).
2. **`ContentService` always sends HTTP 200 on the wire:** Apps Script does not let scripts set custom HTTP status codes (like `404` or `422`) on `TextOutput` or `HtmlOutput`. `LascriptResponse` tracks the semantic status code in memory and embeds `"status": 422` (or `401`, `404`, `405`) inside framework JSON payloads.
3. **Authorization headers on anonymous Web Apps:** Google strips or intercepts certain headers on anonymous Web App calls, so `tokenAuthMiddleware` supports both `Authorization: Bearer <token>` and `?token=<token>` / `json.token`. Configure `LASCRIPT_API_TOKEN` in **Project Settings > Script Properties** before sharing a sheet.

---

## Running the Test Suite

From Google Sheets:
1. Click **Lascript > Run tests** (or run `artisanRunTests` / `runAllTests` from the Apps Script editor).
2. View detailed pass/fail timings in **View > Execution log** (`Logger`) and in the generated **`test_results`** spreadsheet tab.

Note: `Migration.test.gs` tests `migrate()` and `migrateRollback()` end to end, so run **Lascript > Migrate** afterward if you want a fresh `posts` tab ready for `curl` requests.

---

## FAQ

**Why build Laravel in Google Apps Script?**
Because nobody stopped us, and every cell deserves a model.

**Which implementation should I use in production?**
PHP.

**Can I run this without `clasp`?**
Yes. Everything in Phase 1 is plain V8 JavaScript (`.gs`) and `.html` templates designed to be pasted straight into the online Apps Script editor.

**Does `View.compile` use `eval()` or `new Function()`?**
No. Nowhere in the repository uses `eval()` or `new Function()`.

---

## Phase 2 Roadmap (Not Built Yet)

The following items are intentionally deferred to Phase 2 and are **not** implemented in this repository:

- Eloquent relations (`hasMany` / `belongsTo`)
- Auth scaffolding
- Time-driven trigger queue worker and task scheduler
- `tinker` REPL inside a spreadsheet cell
- Real SQL driver via Apps Script `Jdbc`
