/**
 * HTTP Request, Response, and token-auth middleware for Lascript.
 * Wraps Google Apps Script Web App events (doGet/doPost), ContentService,
 * and HtmlService behind a Laravel-inspired interface.
 */

/**
 * Normalizes a URL path to start with '/' and have no trailing slash (except '/').
 *
 * @param {string} rawPath Raw path from e.pathInfo or query fallback.
 * @returns {string} Normalized path string.
 * @example
 * normalizeLascriptPath('posts/1/'); // '/posts/1'
 */
function normalizeLascriptPath(rawPath) {
  const cleaned = String(rawPath || '').trim().replace(/^\/+|\/+$/g, '');
  return cleaned ? '/' + cleaned : '/';
}

/**
 * Escapes HTML special characters for safe embedding in redirect markup.
 *
 * @param {string} value Unsafe string value.
 * @returns {string} HTML-escaped string.
 * @example
 * escapeLascriptRedirectHtml('<a&b>'); // '&lt;a&amp;b&gt;'
 */
function escapeLascriptRedirectHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Represents an incoming HTTP request adapted from a Google Apps Script event.
 */
class LascriptRequest {
  /**
   * Creates a LascriptRequest instance.
   *
   * @param {Object} [options] Request initialization options.
   * @param {string} [options.method='GET'] HTTP method.
   * @param {string} [options.path='/'] Normalized request path.
   * @param {Object} [options.query={}] Query string parameters.
   * @param {Object} [options.body={}] Form/body parameters.
   * @param {Object|null} [options.json=null] Parsed JSON payload if sent.
   * @param {Object} [options.headers={}] Simulated or forwarded headers.
   * @param {Object} [options.params={}] Matched route parameters.
   * @returns {LascriptRequest} New request instance.
   * @example
   * const req = new LascriptRequest({ method: 'GET', path: '/posts' });
   */
  constructor(options) {
    const opts = options || {};
    this.method = String(opts.method || 'GET').toUpperCase();
    this.path = normalizeLascriptPath(opts.path || '/');
    this.query = Object.assign({}, opts.query || {});
    this.body = Object.assign({}, opts.body || {});
    this.json = opts.json && typeof opts.json === 'object' ? Object.assign({}, opts.json) : null;
    this.headers = Object.assign({}, opts.headers || {});
    this.params = Object.assign({}, opts.params || {});
  }

  /**
   * Builds a LascriptRequest from a Google Apps Script doGet/doPost event object.
   * Supports Laravel-style _method spoofing over POST for PUT, PATCH, and DELETE.
   *
   * @param {Object} [e] Apps Script Web App event object.
   * @param {string} [httpMethod='GET'] Native GAS transport method ('GET' or 'POST').
   * @returns {LascriptRequest} Hydrated request instance.
   * @example
   * const req = LascriptRequest.fromEvent(e, 'POST');
   */
  static fromEvent(e, httpMethod) {
    const event = e || {};
    const query = Object.assign({}, event.parameter || {});
    const rawPath = event.pathInfo !== undefined && event.pathInfo !== null && event.pathInfo !== ''
      ? event.pathInfo
      : (query.path || '/');

    let json = null;
    let body = {};

    if (event.postData && typeof event.postData.contents === 'string' && event.postData.contents.trim() !== '') {
      const raw = event.postData.contents;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          json = parsed;
          body = Object.assign({}, parsed);
        }
      } catch (err) {
        // Fallback to form parameters when postData is not JSON.
        body = Object.assign({}, query);
      }
    } else if (String(httpMethod || 'GET').toUpperCase() !== 'GET') {
      body = Object.assign({}, query);
    }

    let resolvedMethod = String(httpMethod || 'GET').toUpperCase();
    if (resolvedMethod === 'POST') {
      const spoofed = (json && json._method) || body._method || query._method;
      if (spoofed) {
        const upper = String(spoofed).toUpperCase();
        if (upper === 'PUT' || upper === 'PATCH' || upper === 'DELETE' || upper === 'POST') {
          resolvedMethod = upper;
        }
      }
    }

    const headers = Object.assign({}, event.headers || {});
    return new LascriptRequest({
      method: resolvedMethod,
      path: rawPath,
      query,
      body,
      json,
      headers
    });
  }

  /**
   * Programmatic factory for creating requests in tests or editor scripts.
   *
   * @param {Object} [options] Request options (method, path, query, body, json, headers, params).
   * @returns {LascriptRequest} New request instance.
   * @example
   * const req = LascriptRequest.create({ method: 'POST', path: '/posts', json: { title: 'Hi' } });
   */
  static create(options) {
    return new LascriptRequest(options);
  }

  /**
   * Retrieves an input value checking JSON body, form body, query string, then route params.
   *
   * @param {string} key Field name to retrieve.
   * @param {*} [defaultValue=undefined] Fallback if key is missing.
   * @returns {*} Resolved input value or defaultValue.
   * @example
   * const title = req.input('title', 'Untitled');
   */
  input(key, defaultValue) {
    if (this.json && Object.prototype.hasOwnProperty.call(this.json, key)) {
      return this.json[key];
    }
    if (this.body && Object.prototype.hasOwnProperty.call(this.body, key)) {
      return this.body[key];
    }
    if (this.query && Object.prototype.hasOwnProperty.call(this.query, key)) {
      return this.query[key];
    }
    if (this.params && Object.prototype.hasOwnProperty.call(this.params, key)) {
      return this.params[key];
    }
    return defaultValue;
  }

  /**
   * Merges query, form body, and JSON body into a single flat input object.
   *
   * @returns {Object} Combined request input data.
   * @example
   * const payload = req.all();
   */
  all() {
    return Object.assign({}, this.query, this.body, this.json || {});
  }

  /**
   * Looks up a request header case-insensitively.
   *
   * @param {string} name Header name.
   * @returns {string|null} Header value or null if absent.
   * @example
   * const auth = req.header('Authorization');
   */
  header(name) {
    const target = String(name || '').toLowerCase();
    const keys = Object.keys(this.headers);
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i].toLowerCase() === target) {
        return this.headers[keys[i]];
      }
    }
    return null;
  }

  /**
   * Extracts an auth token from Authorization Bearer header, query.token, or json.token.
   * GAS Web Apps strip Authorization headers on anonymous calls, so query/json fallbacks are supported.
   *
   * @returns {string|null} Extracted token string or null.
   * @example
   * const token = req.bearerToken();
   */
  bearerToken() {
    const authHeader = this.header('Authorization');
    if (authHeader) {
      const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
      if (match) {
        return match[1].trim();
      }
    }
    if (this.query && this.query.token) {
      return String(this.query.token).trim();
    }
    if (this.json && this.json.token) {
      return String(this.json.token).trim();
    }
    return null;
  }
}

/**
 * Alias matching Laravel's Request naming in documentation and controllers.
 */
const Request = LascriptRequest;

/**
 * Wraps an outgoing response and converts it to ContentService or HtmlService output.
 */
class LascriptResponse {
  /**
   * Creates a LascriptResponse.
   *
   * @param {*} payload Response body (object for JSON, string for HTML/text).
   * @param {number} [status=200] Semantic HTTP status code tracked by Lascript.
   * @param {string} [contentType='json'] Output type ('json', 'html', 'text', 'redirect').
   * @param {string|null} [redirectUrl=null] Target URL when contentType is 'redirect'.
   * @returns {LascriptResponse} New response instance.
   * @example
   * const res = new LascriptResponse({ ok: true }, 200, 'json');
   */
  constructor(payload, status, contentType, redirectUrl) {
    this.payload = payload;
    this.status = typeof status === 'number' ? status : 200;
    this.contentType = contentType || 'json';
    this.redirectUrl = redirectUrl || null;
  }

  /**
   * Converts this response into a native Google Apps Script TextOutput or HtmlOutput.
   * Note: ContentService always sends HTTP 200 on the wire after Google's 302 redirect.
   *
   * @returns {GoogleAppsScript.Content.TextOutput|GoogleAppsScript.HTML.HtmlOutput} Native GAS output.
   * @example
   * return Response.json({ posts: [] }).toGasOutput();
   */
  toGasOutput() {
    if (this.contentType === 'html') {
      return HtmlService.createHtmlOutput(String(this.payload || ''));
    }

    if (this.contentType === 'redirect') {
      const url = String(this.redirectUrl || '/');
      if (!/^(\/|https?:\/\/)/i.test(url)) {
        return HtmlService.createHtmlOutput('<p>Invalid redirect target.</p>');
      }
      const safeAttr = escapeLascriptRedirectHtml(url);
      const safeJs = JSON.stringify(url);
      const html =
        '<!doctype html><html><head>' +
        '<meta http-equiv="refresh" content="0;url=' + safeAttr + '">' +
        '</head><body>' +
        '<p>Redirecting to <a href="' + safeAttr + '">' + safeAttr + '</a>...</p>' +
        '<script>window.top.location.href = ' + safeJs + ';</script>' +
        '</body></html>';
      return HtmlService.createHtmlOutput(html);
    }

    if (this.contentType === 'text') {
      return ContentService.createTextOutput(String(this.payload || ''))
        .setMimeType(ContentService.MimeType.TEXT);
    }

    return ContentService.createTextOutput(JSON.stringify(this.payload))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Laravel-style Response builder helpers mapped to ContentService and HtmlService.
 */
const Response = {
  /**
   * Builds a JSON response.
   *
   * @param {*} data Serializable JSON payload.
   * @param {number} [status=200] Semantic HTTP status code.
   * @returns {LascriptResponse} JSON response wrapper.
   * @example
   * return Response.json({ status: 201, data: post }, 201);
   */
  json(data, status) {
    return new LascriptResponse(data, typeof status === 'number' ? status : 200, 'json');
  },

  /**
   * Renders a Blade-lite HTML view and wraps it in an HTML response.
   *
   * @param {string} viewName Dot-notated view name (e.g. 'posts.index').
   * @param {Object} [data={}] Template context variables.
   * @param {number} [status=200] Semantic HTTP status code.
   * @returns {LascriptResponse} HTML response wrapper.
   * @example
   * return Response.view('posts.index', { posts: Post.all() });
   */
  view(viewName, data, status) {
    const html = View.render(viewName, data || {});
    return new LascriptResponse(html, typeof status === 'number' ? status : 200, 'html');
  },

  /**
   * Builds a raw HTML response.
   *
   * @param {string} html HTML markup string.
   * @param {number} [status=200] Semantic HTTP status code.
   * @returns {LascriptResponse} HTML response wrapper.
   * @example
   * return Response.html('<h1>Hello Lascript</h1>');
   */
  html(html, status) {
    return new LascriptResponse(String(html || ''), typeof status === 'number' ? status : 200, 'html');
  },

  /**
   * Builds a plain-text response.
   *
   * @param {string} text Plain text content.
   * @param {number} [status=200] Semantic HTTP status code.
   * @returns {LascriptResponse} Text response wrapper.
   * @example
   * return Response.text('pong', 200);
   */
  text(text, status) {
    return new LascriptResponse(String(text || ''), typeof status === 'number' ? status : 200, 'text');
  },

  /**
   * Builds an HTML client-side redirect response (since GAS cannot emit custom Location headers).
   *
   * @param {string} url Relative ('/posts') or http(s) redirect target.
   * @param {number} [status=302] Semantic redirect status code.
   * @returns {LascriptResponse} Redirect response wrapper.
   * @example
   * return Response.redirect('/posts');
   */
  redirect(url, status) {
    return new LascriptResponse('', typeof status === 'number' ? status : 302, 'redirect', url);
  }
};

/**
 * Creates a bearer/query token authentication middleware.
 * When expectedToken is omitted, reads LASCRIPT_API_TOKEN from ScriptProperties
 * (or falls back to 'lascript-secret' in Phase 1 if none is configured).
 *
 * @param {string} [expectedToken] Optional explicit expected token.
 * @returns {Function} Middleware function `(request, next) => LascriptResponse`.
 * @example
 * Route.group({ prefix: '/admin', middleware: [createTokenAuthMiddleware('top-secret')] }, () => {});
 */
function createTokenAuthMiddleware(expectedToken) {
  return function lascriptTokenAuth(request, next) {
    let requiredToken = expectedToken;
    if (!requiredToken && typeof PropertiesService !== 'undefined') {
      requiredToken = PropertiesService.getScriptProperties().getProperty('LASCRIPT_API_TOKEN');
    }
    if (!requiredToken) {
      // ponytail: fallback demo token when ScriptProperties is unconfigured; require explicit secret in Phase 2 auth.
      requiredToken = 'lascript-secret';
    }

    const provided = request.bearerToken();
    if (!provided || provided !== requiredToken) {
      return Response.json({
        status: 401,
        message: 'Unauthenticated. Provide Authorization: Bearer <token> or ?token=<token>.'
      }, 401);
    }

    return next(request);
  };
}

/**
 * Default token-auth middleware using LASCRIPT_API_TOKEN ScriptProperty (or 'lascript-secret').
 *
 * @param {LascriptRequest} request Incoming request object.
 * @param {Function} next Next handler in the middleware pipeline.
 * @returns {LascriptResponse} Pipeline response or 401 JSON error.
 * @example
 * Route.get('/admin/routes', handler).middleware(tokenAuthMiddleware);
 */
const tokenAuthMiddleware = createTokenAuthMiddleware();
