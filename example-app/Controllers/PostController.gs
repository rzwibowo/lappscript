/**
 * Example PostController, queued job, and Sheet UI google.script.run bridges.
 */

/**
 * Example queued job dispatched when a post is created.
 * Runs synchronously by default in Phase 1.
 */
class PostPublishedJob extends ShouldQueue {
  /**
   * Creates a PostPublishedJob for a newly created Post.
   *
   * @param {Post} post Newly persisted Post instance.
   * @returns {PostPublishedJob} Job instance.
   * @example
   * dispatch(new PostPublishedJob(post));
   */
  constructor(post) {
    super();
    this.post = post;
  }

  /**
   * Logs post publication details.
   *
   * @returns {{ postId: number, title: string }} Logged job summary.
   * @example
   * new PostPublishedJob(post).handle();
   */
  handle() {
    const id = this.post && this.post.attributes ? this.post.attributes.id : null;
    const title = this.post && this.post.attributes ? this.post.attributes.title : '';
    Logger.log('[PostPublishedJob] Published post #' + id + ': "' + title + '"');
    return { postId: id, title };
  }
}

/**
 * Safely resolves the deployed Web App URL for view links/fetch calls.
 *
 * @returns {string} Base Web App URL or empty string when undeployed.
 * @private
 */
function getLascriptBaseUrl() {
  try {
    return ScriptApp.getService().getUrl() || '';
  } catch (err) {
    return '';
  }
}

/**
 * Controller handling JSON CRUD and Blade-lite views for Posts.
 */
const PostController = {
  /**
   * Lists all posts (with optional `?author=` exact filter).
   *
   * @param {LascriptRequest} request Incoming HTTP request.
   * @returns {LascriptResponse} JSON response containing `data` array.
   * @example
   * // GET /posts
   * PostController.index(request);
   */
  index(request) {
    const author = request.query && request.query.author;
    const records = author ? Post.where('author', author).get() : Post.all();
    return Response.json({
      status: 200,
      data: records.map((p) => p.toJSON())
    }, 200);
  },

  /**
   * Shows a single post by `{id}` route parameter.
   *
   * @param {LascriptRequest} request Incoming HTTP request with `params.id`.
   * @returns {LascriptResponse} 200 JSON post or 404 error.
   * @example
   * // GET /posts/1
   * PostController.show(request);
   */
  show(request) {
    const post = Post.find(request.params.id);
    if (!post) {
      return Response.json({
        status: 404,
        message: 'Post #' + request.params.id + ' not found.'
      }, 404);
    }
    return Response.json({
      status: 200,
      data: post.toJSON()
    }, 200);
  },

  /**
   * Validates input, creates a Post row, and dispatches PostPublishedJob.
   *
   * @param {LascriptRequest} request Incoming HTTP request.
   * @returns {LascriptResponse} 201 JSON response (or throws 422 LascriptValidationError).
   * @example
   * // POST /posts
   * PostController.store(request);
   */
  store(request) {
    const data = validate(request, {
      title: 'required|string|min:3|max:120',
      body: 'required|string|min:5|max:5000',
      author: 'required|email'
    });

    const post = Post.create(data);
    dispatch(new PostPublishedJob(post));

    return Response.json({
      status: 201,
      message: 'Post created.',
      data: post.toJSON()
    }, 201);
  },

  /**
   * Validates input and updates an existing Post row by `{id}`.
   *
   * @param {LascriptRequest} request Incoming HTTP request with `params.id`.
   * @returns {LascriptResponse} 200 JSON response, 404 if missing, or 422 on invalid input.
   * @example
   * // PUT /posts/1 (or POST /posts/1 with _method=PUT)
   * PostController.update(request);
   */
  update(request) {
    const post = Post.find(request.params.id);
    if (!post) {
      return Response.json({
        status: 404,
        message: 'Post #' + request.params.id + ' not found.'
      }, 404);
    }

    const data = validate(request, {
      title: 'required|string|min:3|max:120',
      body: 'required|string|min:5|max:5000',
      author: 'required|email'
    });

    post.title = data.title;
    post.body = data.body;
    post.author = data.author;
    post.save();

    return Response.json({
      status: 200,
      message: 'Post updated.',
      data: post.toJSON()
    }, 200);
  },

  /**
   * Deletes an existing Post row by `{id}`.
   *
   * @param {LascriptRequest} request Incoming HTTP request with `params.id`.
   * @returns {LascriptResponse} 200 JSON confirmation or 404 if missing.
   * @example
   * // DELETE /posts/1 (or POST /posts/1 with _method=DELETE)
   * PostController.destroy(request);
   */
  destroy(request) {
    const post = Post.find(request.params.id);
    if (!post) {
      return Response.json({
        status: 404,
        message: 'Post #' + request.params.id + ' not found.'
      }, 404);
    }

    post.delete();
    return Response.json({
      status: 200,
      message: 'Post deleted.',
      id: Number(request.params.id)
    }, 200);
  },

  /**
   * Renders the Blade-lite posts index page.
   *
   * @param {LascriptRequest} request Incoming HTTP request.
   * @returns {LascriptResponse} HTML view response.
   * @example
   * // GET /
   * PostController.indexView(request);
   */
  indexView(request) {
    const hasTable = Schema.hasTable('posts');
    const posts = hasTable ? Post.all().map((p) => p.toJSON()) : [];
    return Response.view('posts.index', {
      title: 'Lascript Posts',
      posts,
      hasTable,
      inSheetModal: false,
      baseUrl: getLascriptBaseUrl()
    });
  },

  /**
   * Renders a single post detail Blade-lite page.
   *
   * @param {LascriptRequest} request Incoming HTTP request with `params.id`.
   * @returns {LascriptResponse} HTML view response (404 status if missing).
   * @example
   * // GET /ui/posts/1
   * PostController.showView(request);
   */
  showView(request) {
    const post = Schema.hasTable('posts') ? Post.find(request.params.id) : null;
    return Response.view('posts.show', {
      found: Boolean(post),
      post: post ? post.toJSON() : null,
      requestedId: request.params.id,
      baseUrl: getLascriptBaseUrl()
    }, post ? 200 : 404);
  }
};

/**
 * Sheet modal UI bridge: lists all posts as JSON-serializable objects.
 *
 * @returns {{ status: number, data: Array<Object> }} Response payload for google.script.run.
 * @example
 * sheetUiListPosts();
 */
function sheetUiListPosts() {
  Lascript.boot();
  if (!Schema.hasTable('posts')) {
    return { status: 200, data: [], hasTable: false };
  }
  return {
    status: 200,
    hasTable: true,
    data: Post.all().map((p) => p.toJSON())
  };
}

/**
 * Sheet modal UI bridge: validates and creates a post via PostController.store.
 *
 * @param {Object} payload Form payload `{ title, body, author }`.
 * @returns {Object} JSON response payload (201 or 422 error bag).
 * @example
 * sheetUiCreatePost({ title: 'Hello', body: 'World!', author: 'ada@example.com' });
 */
function sheetUiCreatePost(payload) {
  Lascript.boot();
  const req = LascriptRequest.create({ method: 'POST', path: '/posts', json: payload || {} });
  return Route.dispatch(req).payload;
}

/**
 * Sheet modal UI bridge: validates and updates an existing post via PostController.update.
 *
 * @param {number|string} id Target post ID.
 * @param {Object} payload Form payload `{ title, body, author }`.
 * @returns {Object} JSON response payload (200, 404, or 422 error bag).
 * @example
 * sheetUiUpdatePost(1, { title: 'Updated', body: 'Updated body', author: 'ada@example.com' });
 */
function sheetUiUpdatePost(id, payload) {
  Lascript.boot();
  const req = LascriptRequest.create({ method: 'PUT', path: '/posts/' + id, json: payload || {} });
  return Route.dispatch(req).payload;
}

/**
 * Sheet modal UI bridge: deletes a post via PostController.destroy.
 *
 * @param {number|string} id Target post ID.
 * @returns {Object} JSON response payload (200 or 404).
 * @example
 * sheetUiDeletePost(1);
 */
function sheetUiDeletePost(id) {
  Lascript.boot();
  const req = LascriptRequest.create({ method: 'DELETE', path: '/posts/' + id });
  return Route.dispatch(req).payload;
}
