/**
 * Lascript application bootstrap and native Google Apps Script Web App entry points.
 * No fake HTTP server: doGet(e) and doPost(e) are the entire HTTP transport.
 */

/**
 * Core Lascript application container.
 */
const Lascript = {
  booted: false,

  /**
   * Boots the framework idempotently, registering application routes and migrations.
   *
   * @returns {void}
   * @example
   * Lascript.boot();
   */
  boot() {
    if (this.booted) {
      return;
    }
    if (typeof registerAppMigrations === 'function') {
      registerAppMigrations();
    }
    if (typeof registerAppRoutes === 'function') {
      registerAppRoutes();
    }
    this.booted = true;
  },

  /**
   * Resets boot state and clears registered routes (primarily for testing).
   *
   * @returns {void}
   * @example
   * Lascript.reset();
   */
  reset() {
    this.booted = false;
    Route.reset();
  },

  /**
   * Registers a global middleware applied to all dispatched requests.
   *
   * @param {Function} middleware Middleware function `(request, next) => LascriptResponse`.
   * @returns {Object} Lascript app container for chaining.
   * @example
   * Lascript.use((req, next) => next(req));
   */
  use(middleware) {
    Route.use(middleware);
    return this;
  },

  /**
   * Handles a raw Apps Script Web App event and returns a GAS Content/Html output.
   *
   * @param {Object} [e] Apps Script Web App event object.
   * @param {string} [httpMethod='GET'] Native transport verb ('GET' or 'POST').
   * @returns {GoogleAppsScript.Content.TextOutput|GoogleAppsScript.HTML.HtmlOutput} Native GAS response.
   * @example
   * return Lascript.handle(e, 'GET');
   */
  handle(e, httpMethod) {
    this.boot();
    const request = LascriptRequest.fromEvent(e, httpMethod);
    const response = Route.dispatch(request);
    return response.toGasOutput();
  }
};

/**
 * Native Google Apps Script Web App entry point for HTTP GET requests.
 *
 * @param {Object} [e] Apps Script GET event object.
 * @returns {GoogleAppsScript.Content.TextOutput|GoogleAppsScript.HTML.HtmlOutput} Web App response.
 * @example
 * // Deployed at https://script.google.com/macros/s/<ID>/exec/posts
 * doGet({ pathInfo: 'posts', parameter: {} });
 */
function doGet(e) {
  return Lascript.handle(e, 'GET');
}

/**
 * Native Google Apps Script Web App entry point for HTTP POST requests.
 * Supports _method=PUT and _method=DELETE spoofing for full REST CRUD.
 *
 * @param {Object} [e] Apps Script POST event object.
 * @returns {GoogleAppsScript.Content.TextOutput|GoogleAppsScript.HTML.HtmlOutput} Web App response.
 * @example
 * // Deployed at https://script.google.com/macros/s/<ID>/exec/posts
 * doPost({ pathInfo: 'posts', postData: { contents: '{"title":"Hi","body":"...","author":"a@b.com"}' } });
 */
function doPost(e) {
  return Lascript.handle(e, 'POST');
}
