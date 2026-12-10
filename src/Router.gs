/**
 * Routing DSL and middleware pipeline for Lascript.
 * Supports GET/POST/PUT/DELETE, route parameters (/posts/{id}),
 * named routes, route groups (prefix + middleware), and global middleware.
 */

/**
 * Escapes regex metacharacters in static route segments.
 *
 * @param {string} text Static path segment.
 * @returns {string} Escaped regex literal.
 * @example
 * escapeLascriptRouteRegex('v1.0'); // 'v1\\.0'
 */
function escapeLascriptRouteRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Represents a single registered route entry.
 */
class LascriptRoute {
  /**
   * Creates a LascriptRoute definition.
   *
   * @param {string} method HTTP method ('GET', 'POST', 'PUT', 'DELETE').
   * @param {string} path Full normalized route pattern (e.g. '/posts/{id}').
   * @param {Function} handler Route handler `(request) => Response|Object|string`.
   * @param {Function[]} [middlewares=[]] Route-specific middleware list.
   * @returns {LascriptRoute} New route instance.
   * @example
   * const route = new LascriptRoute('GET', '/posts/{id}', PostController.show);
   */
  constructor(method, path, handler, middlewares) {
    this.method = String(method || 'GET').toUpperCase();
    this.path = normalizeLascriptPath(path);
    this.handler = handler;
    this.middlewares = Array.isArray(middlewares) ? middlewares.slice() : [];
    this.routeName = null;
    this.paramNames = [];
    this.regex = this._compilePattern(this.path);
  }

  /**
   * Compiles a Laravel-style pattern like '/posts/{id}' into a RegExp.
   *
   * @param {string} pattern Normalized route pattern.
   * @returns {RegExp} Compiled matcher regex.
   * @private
   */
  _compilePattern(pattern) {
    if (pattern === '/') {
      return /^\/$/;
    }

    const parts = pattern.slice(1).split('/');
    const regexParts = parts.map((segment) => {
      const paramMatch = segment.match(/^\{([a-zA-Z_][a-zA-Z0-9_]*)\}$/);
      if (paramMatch) {
        this.paramNames.push(paramMatch[1]);
        return '([^/]+)';
      }
      return escapeLascriptRouteRegex(segment);
    });

    return new RegExp('^/' + regexParts.join('/') + '$');
  }

  /**
   * Assigns a name to this route for Route.url() lookups.
   *
   * @param {string} routeName Unique route name (e.g. 'posts.show').
   * @returns {LascriptRoute} Self for fluent chaining.
   * @example
   * Route.get('/posts/{id}', PostController.show).name('posts.show');
   */
  name(routeName) {
    this.routeName = String(routeName);
    return this;
  }

  /**
   * Attaches one or more middleware functions to this route.
   *
   * @param {Function|Function[]} mw Middleware function or array of middleware functions.
   * @returns {LascriptRoute} Self for fluent chaining.
   * @example
   * Route.get('/admin', handler).middleware(tokenAuthMiddleware);
   */
  middleware(mw) {
    const list = Array.isArray(mw) ? mw : [mw];
    for (let i = 0; i < list.length; i += 1) {
      if (typeof list[i] === 'function') {
        this.middlewares.push(list[i]);
      }
    }
    return this;
  }

  /**
   * Attempts to match a request path against this route's compiled regex.
   *
   * @param {string} path Normalized request path.
   * @returns {Object|null} Extracted route params map, or null if unmatched.
   * @example
   * route.matchPath('/posts/42'); // { id: '42' }
   */
  matchPath(path) {
    const match = this.regex.exec(normalizeLascriptPath(path));
    if (!match) {
      return null;
    }
    const params = {};
    for (let i = 0; i < this.paramNames.length; i += 1) {
      params[this.paramNames[i]] = decodeURIComponent(match[i + 1]);
    }
    return params;
  }
}

/**
 * Laravel-inspired router managing route registration, groups, middleware, and dispatching.
 */
class LascriptRouter {
  /**
   * Creates an empty LascriptRouter.
   *
   * @returns {LascriptRouter} Router instance.
   * @example
   * const router = new LascriptRouter();
   */
  constructor() {
    this.routes = [];
    this.globalMiddleware = [];
    this.groupStack = [];
  }

  /**
   * Clears all registered routes, global middleware, and group state.
   *
   * @returns {void}
   * @example
   * Route.reset();
   */
  reset() {
    this.routes = [];
    this.globalMiddleware = [];
    this.groupStack = [];
  }

  /**
   * Registers a global middleware applied to every matched route.
   *
   * @param {Function} middleware Function `(request, next) => LascriptResponse`.
   * @returns {LascriptRouter} Self for chaining.
   * @example
   * Route.use((req, next) => next(req));
   */
  use(middleware) {
    if (typeof middleware === 'function') {
      this.globalMiddleware.push(middleware);
    }
    return this;
  }

  /**
   * Registers a GET route.
   *
   * @param {string} path Route URI pattern.
   * @param {Function} handler Route handler function.
   * @returns {LascriptRoute} Registered route instance.
   * @example
   * Route.get('/posts', PostController.index).name('posts.index');
   */
  get(path, handler) {
    return this.addRoute('GET', path, handler);
  }

  /**
   * Registers a POST route.
   *
   * @param {string} path Route URI pattern.
   * @param {Function} handler Route handler function.
   * @returns {LascriptRoute} Registered route instance.
   * @example
   * Route.post('/posts', PostController.store).name('posts.store');
   */
  post(path, handler) {
    return this.addRoute('POST', path, handler);
  }

  /**
   * Registers a PUT route (reachable via _method=PUT over POST in GAS Web Apps).
   *
   * @param {string} path Route URI pattern.
   * @param {Function} handler Route handler function.
   * @returns {LascriptRoute} Registered route instance.
   * @example
   * Route.put('/posts/{id}', PostController.update).name('posts.update');
   */
  put(path, handler) {
    return this.addRoute('PUT', path, handler);
  }

  /**
   * Registers a DELETE route (reachable via _method=DELETE over POST in GAS Web Apps).
   *
   * @param {string} path Route URI pattern.
   * @param {Function} handler Route handler function.
   * @returns {LascriptRoute} Registered route instance.
   * @example
   * Route.delete('/posts/{id}', PostController.destroy).name('posts.destroy');
   */
  delete(path, handler) {
    return this.addRoute('DELETE', path, handler);
  }

  /**
   * Groups routes under a shared prefix and/or middleware stack.
   * Supports arbitrary nesting.
   *
   * @param {Object} options Group options (`prefix`, `middleware`).
   * @param {Function} callback Function that registers routes inside this group.
   * @returns {void}
   * @example
   * Route.group({ prefix: '/admin', middleware: [tokenAuthMiddleware] }, () => {
   *   Route.get('/routes', handler);
   * });
   */
  group(options, callback) {
    const opts = options || {};
    const prefix = opts.prefix ? normalizeLascriptPath(opts.prefix) : '';
    const middleware = opts.middleware
      ? (Array.isArray(opts.middleware) ? opts.middleware : [opts.middleware])
      : [];

    this.groupStack.push({ prefix, middleware });
    try {
      callback();
    } finally {
      this.groupStack.pop();
    }
  }

  /**
   * Adds a route while applying any active group prefixes and middleware.
   *
   * @param {string} method HTTP verb.
   * @param {string} path Route pattern relative to active groups.
   * @param {Function} handler Route handler function.
   * @returns {LascriptRoute} Registered route instance.
   * @example
   * Route.addRoute('GET', '/health', () => Response.json({ ok: true }));
   */
  addRoute(method, path, handler) {
    const prefixes = [];
    const inheritedMiddleware = [];

    for (let i = 0; i < this.groupStack.length; i += 1) {
      const grp = this.groupStack[i];
      if (grp.prefix && grp.prefix !== '/') {
        prefixes.push(grp.prefix.replace(/^\/+|\/+$/g, ''));
      }
      for (let j = 0; j < grp.middleware.length; j += 1) {
        inheritedMiddleware.push(grp.middleware[j]);
      }
    }

    const cleanLocal = String(path || '').replace(/^\/+|\/+$/g, '');
    if (cleanLocal) {
      prefixes.push(cleanLocal);
    }

    const fullPath = prefixes.length > 0 ? '/' + prefixes.join('/') : '/';
    const route = new LascriptRoute(method, fullPath, handler, inheritedMiddleware);
    this.routes.push(route);
    return route;
  }

  /**
   * Generates a URL path for a named route, substituting any {param} tokens.
   *
   * @param {string} routeName Registered route name.
   * @param {Object} [params={}] Parameter values to substitute.
   * @returns {string} Resolved URL path.
   * @example
   * Route.url('posts.show', { id: 7 }); // '/posts/7'
   */
  url(routeName, params) {
    const values = params || {};
    let target = null;
    for (let i = 0; i < this.routes.length; i += 1) {
      if (this.routes[i].routeName === routeName) {
        target = this.routes[i];
        break;
      }
    }

    if (!target) {
      throw new Error('Route "' + routeName + '" is not defined.');
    }

    return target.path.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_, key) => {
      if (!Object.prototype.hasOwnProperty.call(values, key)) {
        throw new Error('Missing required parameter "' + key + '" for route "' + routeName + '".');
      }
      return encodeURIComponent(String(values[key]));
    });
  }

  /**
   * Returns metadata for all registered routes (used by Artisan route:list).
   *
   * @returns {Array<Object>} Array of `{ method, path, name, middlewareCount }`.
   * @example
   * const table = Route.list();
   */
  list() {
    return this.routes.map((route) => ({
      method: route.method,
      path: route.path,
      name: route.routeName || '',
      middlewareCount: route.middlewares.length
    }));
  }

  /**
   * Finds the first matching route for the given HTTP method and path.
   *
   * @param {string} method HTTP verb.
   * @param {string} path Request path.
   * @returns {{ route: LascriptRoute, params: Object }|null} Match result or null.
   * @example
   * const match = Route.match('GET', '/posts/1');
   */
  match(method, path) {
    const upperMethod = String(method || 'GET').toUpperCase();
    const normalizedPath = normalizeLascriptPath(path);

    for (let i = 0; i < this.routes.length; i += 1) {
      const route = this.routes[i];
      if (route.method !== upperMethod) {
        continue;
      }
      const params = route.matchPath(normalizedPath);
      if (params) {
        return { route, params };
      }
    }
    return null;
  }

  /**
   * Dispatches a LascriptRequest through middleware and the matched route handler.
   * Converts thrown LascriptValidationError instances into 422 JSON responses.
   *
   * @param {LascriptRequest} request Incoming request instance.
   * @returns {LascriptResponse} Resolved response object.
   * @example
   * const response = Route.dispatch(LascriptRequest.create({ method: 'GET', path: '/posts' }));
   */
  dispatch(request) {
    const matched = this.match(request.method, request.path);

    if (!matched) {
      const allowedMethods = [];
      for (let i = 0; i < this.routes.length; i += 1) {
        if (this.routes[i].matchPath(request.path)) {
          allowedMethods.push(this.routes[i].method);
        }
      }
      if (allowedMethods.length > 0) {
        return Response.json({
          status: 405,
          message: 'Method ' + request.method + ' not allowed for ' + request.path + '.',
          allowed: allowedMethods
        }, 405);
      }
      return Response.json({
        status: 404,
        message: 'Route not found: ' + request.method + ' ' + request.path
      }, 404);
    }

    request.params = matched.params;
    const pipeline = this.globalMiddleware.concat(matched.route.middlewares);

    const invokeHandler = (req) => {
      const result = matched.route.handler(req);
      return this._normalizeResponse(result);
    };

    const chain = pipeline.reduceRight((nextFn, mw) => {
      return (req) => this._normalizeResponse(mw(req, nextFn));
    }, invokeHandler);

    try {
      return chain(request);
    } catch (err) {
      if (err && err.name === 'LascriptValidationError' && err.response) {
        return err.response;
      }
      return Response.json({
        status: 500,
        message: err && err.message ? err.message : 'Internal server error.'
      }, 500);
    }
  }

  /**
   * Normalizes controller/middleware return values into a LascriptResponse.
   *
   * @param {*} result Raw handler return value.
   * @returns {LascriptResponse} Normalized response.
   * @private
   */
  _normalizeResponse(result) {
    if (result instanceof LascriptResponse) {
      return result;
    }
    if (typeof result === 'string') {
      return Response.html(result, 200);
    }
    if (result === undefined || result === null) {
      return Response.json({ status: 204, data: null }, 204);
    }
    return Response.json(result, 200);
  }
}

/**
 * Global singleton router instance matching Laravel's Route facade.
 */
const Route = new LascriptRouter();
