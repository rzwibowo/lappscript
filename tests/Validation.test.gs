/**
 * Validation unit tests and end-to-end 422 Laravel error bag tests.
 */

/**
 * Registers validation tests on the provided runner.
 *
 * @param {LascriptTestRunner} runner Active test runner instance.
 * @returns {void}
 * @example
 * registerValidationTests(runner);
 */
function registerValidationTests(runner) {
  runner.add('Validation', 'passes valid payload and extracts declared fields', () => {
    const req = LascriptRequest.create({
      method: 'POST',
      path: '/posts',
      json: {
        title: 'Hello Sheets',
        body: 'Valid body content',
        author: 'ada@example.com',
        views: '42',
        ignored: 'extra-field'
      }
    });

    const data = validate(req, {
      title: 'required|string|min:3|max:120',
      body: 'required|string|min:5',
      author: 'required|email',
      views: 'integer|min:1|max:100'
    });

    assertEqual(data.title, 'Hello Sheets');
    assertEqual(data.views, 42);
    assertFalse(Object.prototype.hasOwnProperty.call(data, 'ignored'));
  });

  runner.add('Validation', 'throws LascriptValidationError with 422 Laravel error bag for invalid rules', () => {
    const err = assertThrows(() => {
      validate({
        title: 'Hi',
        author: 'not-an-email',
        age: 'abc'
      }, {
        title: 'required|string|min:3',
        body: 'required|string',
        author: 'required|email',
        age: 'required|integer'
      });
    }, (e) => e.status === 422);

    assertEqual(err.response.status, 422);
    assertTrue(Array.isArray(err.errors.title), 'title errors array');
    assertTrue(Array.isArray(err.errors.body), 'body errors array');
    assertTrue(Array.isArray(err.errors.author), 'author errors array');
    assertTrue(Array.isArray(err.errors.age), 'age errors array');
  });

  runner.add('Validation', 'enforces min and max on strings and integers', () => {
    const res = validateSafe({
      code: 'abcdef',
      score: 150
    }, {
      code: 'required|string|max:4',
      score: 'required|integer|max:100'
    });

    assertFalse(res.valid);
    assertEqual(res.response.status, 422);
    assertTrue(res.errors.code[0].indexOf('4 characters') !== -1);
    assertTrue(res.errors.score[0].indexOf('100') !== -1);
  });

  runner.add('Validation', 'PostController.store returns 422 error bag via Route.dispatch', () => {
    try {
      Lascript.reset();
      Lascript.boot();

      const res = Route.dispatch(LascriptRequest.create({
        method: 'POST',
        path: '/posts',
        json: { title: 'x', body: 'no', author: 'bad' }
      }));

      assertEqual(res.status, 422);
      assertEqual(res.payload.status, 422);
      assertEqual(res.payload.message, 'The given data was invalid.');
      assertTrue(Boolean(res.payload.errors.title));
      assertTrue(Boolean(res.payload.errors.body));
      assertTrue(Boolean(res.payload.errors.author));
    } finally {
      Lascript.reset();
    }
  });
}
