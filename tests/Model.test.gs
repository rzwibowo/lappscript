/**
 * Model CRUD, Query builder, View Blade-lite, and Queue tests.
 */

/**
 * Registers Model, View, and Queue tests on the provided runner.
 *
 * @param {LascriptTestRunner} runner Active test runner instance.
 * @returns {void}
 * @example
 * registerModelTests(runner);
 */
function registerModelTests(runner) {
  runner.add('Model', 'supports create, auto-increment id, all, find, where, save, and delete', () => {
    // Ensure a clean `posts` table via migration for CRUD assertions.
    Schema.dropIfExists('posts');
    if (Schema.hasTable('migrations')) {
      Schema.dropIfExists('migrations');
    }
    migrate();

    const first = Post.create({
      title: 'Row Two Post',
      body: 'Stored in Google Sheets',
      author: 'ada@example.com'
    });
    const second = Post.create({
      title: 'Row Three Post',
      body: 'Another spreadsheet record',
      author: 'grace@example.com'
    });

    assertEqual(first.id, 1);
    assertEqual(second.id, 2);
    assertEqual(Post.all().length, 2);

    const found = Post.find(1);
    assertTrue(Boolean(found));
    assertEqual(found.title, 'Row Two Post');

    found.title = 'Row Two Updated';
    found.save();
    assertEqual(Post.find(1).title, 'Row Two Updated');

    const adaPosts = Post.where('author', 'ada@example.com').where('id', '>=', 1).get();
    assertEqual(adaPosts.length, 1);
    assertEqual(adaPosts[0].id, 1);

    assertTrue(second.delete());
    assertEqual(Post.all().length, 1);
    assertEqual(Post.find(2), null);

    // Next insert should advance past existing max ID (1 -> 2).
    const third = Post.create({
      title: 'Third Insert',
      body: 'Body content here',
      author: 'ada@example.com'
    });
    assertEqual(third.id, 2);
  });

  runner.add('View', 'compiles {{ }}, @if/@else, and @foreach without eval and escapes HTML', () => {
    const template =
      '<h1>{{ heading }}</h1>' +
      '@if(items.length == 0)<p>Empty</p>@else<ul>@foreach(items as item)<li>{{ item.name }}</li>@endforeach</ul>@endif';

    const emptyHtml = View.compile(template, { heading: '<Lascript>', items: [] });
    assertEqual(emptyHtml, '<h1>&lt;Lascript&gt;</h1><p>Empty</p>');

    const filledHtml = View.compile(template, {
      heading: 'Posts',
      items: [{ name: 'Alpha' }, { name: '<b>Beta</b>' }]
    });
    assertEqual(filledHtml, '<h1>Posts</h1><ul><li>Alpha</li><li>&lt;b&gt;Beta&lt;/b&gt;</li></ul>');
  });

  runner.add('Queue', 'dispatches ShouldQueue jobs synchronously by default and supports fake()', () => {
    try {
      LascriptQueue.reset();
      let handled = false;
      class TestJob extends ShouldQueue {
        handle() {
          handled = true;
          return 'ok';
        }
      }

      const syncRes = dispatch(new TestJob());
      assertTrue(handled);
      assertEqual(syncRes.status, 'processed');
      assertEqual(syncRes.result, 'ok');

      LascriptQueue.fake();
      handled = false;
      const fakeRes = dispatch(new TestJob());
      assertFalse(handled);
      assertEqual(fakeRes.status, 'queued');
      assertEqual(LascriptQueue.pushed().length, 1);
    } finally {
      LascriptQueue.reset();
    }
  });
}
