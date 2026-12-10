/**
 * Routing, middleware, _method spoofing, and named route tests.
 */

/**
 * Registers routing and middleware tests on the provided runner.
 *
 * @param {LascriptTestRunner} runner Active test runner instance.
 * @returns {void}
 * @example
 * registerRoutingTests(runner);
 */
function registerRoutingTests(runner) {
  runner.add('Routing', 'matches GET, POST, PUT, DELETE and extracts {id} params', () => {
    try {
      Route.reset();
      Route.get('/items', () => Response.json({ action: 'index' }));
      Route.post('/items', (req) => Response.json({ action: 'store', title: req.input('title') }, 201));
      Route.put('/items/{id}', (req) => Response.json({ action: 'update', id: req.params.id }));
      Route.delete('/items/{id}', (req) => Response.json({ action: 'destroy', id: req.params.id }));

      const getRes = Route.dispatch(LascriptRequest.create({ method: 'GET', path: '/items' }));
      assertEqual(getRes.status, 200);
      assertEqual(getRes.payload.action, 'index');

      const postRes = Route.dispatch(LascriptRequest.create({ method: 'POST', path: '/items', json: { title: 'Cell' } }));
      assertEqual(postRes.status, 201);
      assertEqual(postRes.payload.title, 'Cell');

      const putRes = Route.dispatch(LascriptRequest.create({ method: 'PUT', path: '/items/42' }));
      assertEqual(putRes.status, 200);
      assertEqual(putRes.payload.id, '42');

      const delRes = Route.dispatch(LascriptRequest.create({ method: 'DELETE', path: '/items/99' }));
      assertEqual(delRes.status, 200);
      assertEqual(delRes.payload.id, '99');
    } finally {
      Lascript.reset();
    }
  });

  runner.add('Routing', 'spoofs PUT and DELETE over POST via _method', () => {
    const putReq = LascriptRequest.fromEvent({
      pathInfo: 'posts/7',
      parameter: {},
      postData: { contents: JSON.stringify({ _method: 'PUT', title: 'Edited' }) }
    }, 'POST');
    assertEqual(putReq.method, 'PUT');
    assertEqual(putReq.path, '/posts/7');

    const delReq = LascriptRequest.fromEvent({
      pathInfo: '/posts/7/',
      parameter: { _method: 'DELETE' }
    }, 'POST');
    assertEqual(delReq.method, 'DELETE');
    assertEqual(delReq.path, '/posts/7');
  });

  runner.add('Routing', 'supports named routes, nested groups, and global + route middleware', () => {
    try {
      Route.reset();
      const trace = [];
      Route.use((req, next) => {
        trace.push('global');
        return next(req);
      });

      const groupMw = (req, next) => {
        trace.push('group');
        return next(req);
      };

      const routeMw = (req, next) => {
        trace.push('route');
        return next(req);
      };

      Route.group({ prefix: '/api/v1', middleware: [groupMw] }, () => {
        Route.get('/posts/{id}', (req) => {
          trace.push('handler:' + req.params.id);
          return Response.json({ id: req.params.id });
        }).name('api.posts.show').middleware(routeMw);
      });

      assertEqual(Route.url('api.posts.show', { id: 15 }), '/api/v1/posts/15');
      const res = Route.dispatch(LascriptRequest.create({ method: 'GET', path: '/api/v1/posts/15' }));
      assertEqual(res.status, 200);
      assertDeepEqual(trace, ['global', 'group', 'route', 'handler:15']);
    } finally {
      Lascript.reset();
    }
  });

  runner.add('Routing', 'tokenAuthMiddleware blocks unauthenticated requests with 401 and allows valid bearer token', () => {
    try {
      Route.reset();
      const auth = createTokenAuthMiddleware('my-secret-token');
      Route.get('/secret', () => Response.json({ ok: true })).middleware(auth);

      const denied = Route.dispatch(LascriptRequest.create({ method: 'GET', path: '/secret' }));
      assertEqual(denied.status, 401);

      const allowed = Route.dispatch(LascriptRequest.create({
        method: 'GET',
        path: '/secret',
        headers: { Authorization: 'Bearer my-secret-token' }
      }));
      assertEqual(allowed.status, 200);
      assertTrue(allowed.payload.ok);
    } finally {
      Lascript.reset();
    }
  });

  runner.add('Routing', 'returns 404 for unknown paths, 405 for wrong method, and lists routes', () => {
    try {
      Route.reset();
      Route.get('/ping', () => Response.text('pong')).name('ping');

      const notFound = Route.dispatch(LascriptRequest.create({ method: 'GET', path: '/nope' }));
      assertEqual(notFound.status, 404);

      const wrongMethod = Route.dispatch(LascriptRequest.create({ method: 'POST', path: '/ping' }));
      assertEqual(wrongMethod.status, 405);

      const list = Route.list();
      assertEqual(list.length, 1);
      assertEqual(list[0].name, 'ping');
    } finally {
      Lascript.reset();
    }
  });
}
