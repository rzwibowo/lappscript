/**
 * Artisan, Sheets edition: adds a "Lascript" custom menu to Google Sheets
 * and exposes every command as a directly callable Apps Script editor function.
 */

/**
 * Safely retrieves SpreadsheetApp UI when running interactively in Google Sheets.
 * Returns null when invoked from the Apps Script editor, triggers, or headless tests.
 *
 * @returns {GoogleAppsScript.Base.Ui|null} Spreadsheet UI handle or null.
 * @private
 */
function getLascriptUi() {
  try {
    return SpreadsheetApp.getUi();
  } catch (err) {
    return null;
  }
}

/**
 * Logs a message to Logger and optionally displays a Google Sheets alert dialog.
 *
 * @param {string} title Alert dialog title.
 * @param {string} message Body message to log and show.
 * @returns {void}
 * @private
 */
function notifyLascript(title, message) {
  Logger.log('[' + title + '] ' + message);
  const ui = getLascriptUi();
  if (ui) {
    ui.alert(title, message, ui.ButtonSet.OK);
  }
}

/**
 * Google Sheets simple trigger that builds the "Lascript" Artisan menu on spreadsheet open.
 *
 * @returns {void}
 * @example
 * onOpen();
 */
function onOpen() {
  const ui = getLascriptUi();
  if (!ui) {
    return;
  }
  ui.createMenu('Lascript')
    .addItem('Serve info', 'artisanServeInfo')
    .addItem('Route list', 'artisanRouteList')
    .addSeparator()
    .addItem('Migrate', 'artisanMigrate')
    .addItem('Migrate: rollback', 'artisanMigrateRollback')
    .addSeparator()
    .addItem('Make controller', 'artisanMakeController')
    .addItem('Make model', 'artisanMakeModel')
    .addSeparator()
    .addItem('Posts UI', 'artisanOpenPostsUi')
    .addItem('Run tests', 'artisanRunTests')
    .addToUi();
}

/**
 * Artisan `serve` equivalent: reports the deployed Web App URL and usage tips.
 *
 * @returns {string} Serve info message.
 * @example
 * artisanServeInfo();
 */
function artisanServeInfo() {
  let serviceUrl = null;
  try {
    serviceUrl = ScriptApp.getService().getUrl();
  } catch (err) {
    serviceUrl = null;
  }

  const lines = [
    'Lascript Web App Transport',
    'URL: ' + (serviceUrl || '(Not deployed yet — use Deploy > New deployment > Web app)'),
    '',
    'Example curl:',
    '  curl -L "' + (serviceUrl || 'https://script.google.com/macros/s/<ID>/exec') + '/posts"'
  ];
  const message = lines.join('\n');
  notifyLascript('Lascript Serve Info', message);
  return message;
}

/**
 * Artisan `route:list`: boots routes, logs an ASCII table to Logger, and shows it in Sheets.
 *
 * @returns {Array<Object>} Registered route metadata list.
 * @example
 * artisanRouteList();
 */
function artisanRouteList() {
  Lascript.boot();
  const routes = Route.list();
  const header = 'METHOD   | PATH                      | NAME                 | MIDDLEWARE';
  const divider = '---------+---------------------------+----------------------+-----------';
  const rows = routes.map((r) => {
    const method = (r.method + '        ').slice(0, 8);
    const path = (r.path + '                         ').slice(0, 25);
    const name = ((r.name || '-') + '                    ').slice(0, 20);
    return method + ' | ' + path + ' | ' + name + ' | ' + r.middlewareCount;
  });

  const table = [header, divider].concat(rows).join('\n');
  notifyLascript('Lascript Route List (' + routes.length + ')', table);
  return routes;
}

/**
 * Artisan `migrate`: runs all pending migrations and updates the `migrations` tab.
 *
 * @returns {{ migrated: string[], batch: number }} Migration summary.
 * @example
 * artisanMigrate();
 */
function artisanMigrate() {
  const result = migrate();
  const message = result.migrated.length > 0
    ? 'Migrated (batch ' + result.batch + '):\n- ' + result.migrated.join('\n- ')
    : 'Nothing to migrate. All migrations are already up to date.';
  notifyLascript('Lascript Migrate', message);
  return result;
}

/**
 * Artisan `migrate:rollback`: rolls back the latest migration batch.
 *
 * @returns {{ rolledBack: string[], batch: number }} Rollback summary.
 * @example
 * artisanMigrateRollback();
 */
function artisanMigrateRollback() {
  const result = migrateRollback();
  const message = result.rolledBack.length > 0
    ? 'Rolled back (batch ' + result.batch + '):\n- ' + result.rolledBack.join('\n- ')
    : 'Nothing to roll back.';
  notifyLascript('Lascript Migrate: Rollback', message);
  return result;
}

/**
 * Artisan `make:controller`: generates a starter Lascript controller snippet (logs + dialog).
 *
 * @param {string} [name] Optional controller name (defaults to 'SampleController' or prompt input).
 * @returns {string} Generated controller boilerplate code.
 * @example
 * artisanMakeController('CommentController');
 */
function artisanMakeController(name) {
  let controllerName = name;
  const ui = getLascriptUi();
  if (!controllerName && ui) {
    const promptRes = ui.prompt('Make Controller', 'Enter controller name (e.g. CommentController):', ui.ButtonSet.OK_CANCEL);
    if (promptRes.getSelectedButton() !== ui.Button.OK) {
      return '';
    }
    controllerName = promptRes.getResponseText().trim();
  }
  controllerName = (controllerName || 'SampleController').replace(/[^a-zA-Z0-9_]/g, '');

  const snippet = [
    'const ' + controllerName + ' = {',
    '  index(request) {',
    '    return Response.json({ status: 200, data: [] });',
    '  },',
    '  store(request) {',
    '    const data = validate(request, { title: "required|string|max:120" });',
    '    return Response.json({ status: 201, data }, 201);',
    '  }',
    '};'
  ].join('\n');

  notifyLascript('Generated ' + controllerName, snippet);
  return snippet;
}

/**
 * Artisan `make:model`: generates a starter Lascript Model subclass snippet (logs + dialog).
 *
 * @param {string} [name] Optional model class name (defaults to 'Sample' or prompt input).
 * @returns {string} Generated model boilerplate code.
 * @example
 * artisanMakeModel('Comment');
 */
function artisanMakeModel(name) {
  let modelName = name;
  const ui = getLascriptUi();
  if (!modelName && ui) {
    const promptRes = ui.prompt('Make Model', 'Enter model name (e.g. Comment):', ui.ButtonSet.OK_CANCEL);
    if (promptRes.getSelectedButton() !== ui.Button.OK) {
      return '';
    }
    modelName = promptRes.getResponseText().trim();
  }
  modelName = (modelName || 'Sample').replace(/[^a-zA-Z0-9_]/g, '');
  const tableName = modelName.toLowerCase() + 's';

  const snippet = [
    'class ' + modelName + ' extends Model {',
    '  static get table() {',
    "    return '" + tableName + "';",
    '  }',
    '  static get fillable() {',
    "    return ['name', 'created_at', 'updated_at'];",
    '  }',
    '}'
  ].join('\n');

  notifyLascript('Generated ' + modelName + ' Model', snippet);
  return snippet;
}

/**
 * Opens the Blade-lite Posts UI inside a Google Sheets modal dialog.
 *
 * @returns {string} Rendered HTML string.
 * @example
 * artisanOpenPostsUi();
 */
function artisanOpenPostsUi() {
  Lascript.boot();
  let posts = [];
  if (Schema.hasTable('posts')) {
    posts = Post.all().map((p) => p.toJSON());
  }
  const html = View.render('posts.index', {
    title: 'Lascript Posts',
    posts,
    hasTable: Schema.hasTable('posts'),
    inSheetModal: true,
    baseUrl: ''
  });

  const ui = getLascriptUi();
  if (ui) {
    const output = HtmlService.createHtmlOutput(html).setWidth(780).setHeight(560);
    ui.showModalDialog(output, 'Lascript: Posts');
  } else {
    Logger.log('[Lascript Posts UI] Rendered ' + html.length + ' chars.');
  }
  return html;
}

/**
 * Runs the zero-dependency Lascript test suite from the menu or editor.
 *
 * @returns {{ total: number, passed: number, failed: number, results: Array<Object> }} Test run summary.
 * @example
 * artisanRunTests();
 */
function artisanRunTests() {
  if (typeof runAllTests !== 'function') {
    throw new Error('runAllTests() is not defined. Paste tests/TestRunner.gs and *.test.gs.');
  }
  const summary = runAllTests();
  const message = 'Tests: ' + summary.passed + '/' + summary.total + ' passed (' + summary.failed + ' failed).\nSee the "test_results" tab and Logger for details.';
  notifyLascript('Lascript Test Runner', message);
  return summary;
}
