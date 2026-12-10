/**
 * Example application route definitions.
 * Loaded lazily by Lascript.boot() so file order across folders does not race.
 */

/**
 * Registers all routes for the Lascript Post CRUD example application.
 *
 * @returns {void}
 * @example
 * registerAppRoutes();
 */
function registerAppRoutes() {
  Route.get('/', PostController.indexView).name('home');
  Route.get('/ui/posts', PostController.indexView).name('posts.ui.index');
  Route.get('/ui/posts/{id}', PostController.showView).name('posts.ui.show');

  Route.get('/posts', PostController.index).name('posts.index');
  Route.get('/posts/{id}', PostController.show).name('posts.show');
  Route.post('/posts', PostController.store).name('posts.store');
  Route.put('/posts/{id}', PostController.update).name('posts.update');
  Route.delete('/posts/{id}', PostController.destroy).name('posts.destroy');

  Route.group({ prefix: '/admin', middleware: [tokenAuthMiddleware] }, () => {
    Route.get('/routes', () => {
      return Response.json({
        status: 200,
        routes: Route.list()
      });
    }).name('admin.routes');
  });
}
