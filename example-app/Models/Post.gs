/**
 * Example Post model backed by the `posts` Google Sheets tab.
 * Also registers the `posts` table migration.
 */

/**
 * Eloquent-lite model representing a row in the `posts` tab.
 */
class Post extends Model {
  /**
   * Backing spreadsheet tab name.
   *
   * @returns {string} Table tab name ('posts').
   * @example
   * Post.table; // 'posts'
   */
  static get table() {
    return 'posts';
  }

  /**
   * Mass-assignable attributes for Post.create().
   *
   * @returns {string[]} Allowed column names.
   * @example
   * Post.fillable; // ['title', 'body', 'author', 'created_at', 'updated_at']
   */
  static get fillable() {
    return ['title', 'body', 'author', 'created_at', 'updated_at'];
  }
}

/**
 * Registers the example application's database migrations.
 * Called automatically during Lascript.boot() and migrate().
 *
 * @returns {void}
 * @example
 * registerAppMigrations();
 */
function registerAppMigrations() {
  registerMigration('2026_01_01_000001_create_posts_table', {
    up() {
      Schema.createTable('posts', [
        'id',
        'title',
        'body',
        'author',
        'created_at',
        'updated_at'
      ]);
    },
    down() {
      Schema.dropIfExists('posts');
    }
  });
}
