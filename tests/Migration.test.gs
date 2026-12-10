/**
 * Schema DSL and migration/rollback tests.
 */

/**
 * Registers Schema and Migration tests on the provided runner.
 *
 * @param {LascriptTestRunner} runner Active test runner instance.
 * @returns {void}
 * @example
 * registerMigrationTests(runner);
 */
function registerMigrationTests(runner) {
  runner.add('Migration', 'Schema.createTable creates headers with id in column A and dropIfExists removes tab', () => {
    Schema.dropIfExists('lascript_temp_widgets');
    assertFalse(Schema.hasTable('lascript_temp_widgets'));

    const sheet = Schema.createTable('lascript_temp_widgets', ['name', 'price']);
    assertTrue(Schema.hasTable('lascript_temp_widgets'));
    const headers = sheet.getRange(1, 1, 1, 3).getValues()[0];
    assertDeepEqual(headers, ['id', 'name', 'price']);

    assertTrue(Schema.dropIfExists('lascript_temp_widgets'));
    assertFalse(Schema.hasTable('lascript_temp_widgets'));
  });

  runner.add('Migration', 'migrate() creates posts tab idempotently and migrateRollback() removes it', () => {
    Schema.dropIfExists('posts');
    Schema.dropIfExists('migrations');

    const firstRun = migrate();
    assertTrue(firstRun.migrated.indexOf('2026_01_01_000001_create_posts_table') !== -1);
    assertTrue(Schema.hasTable('posts'));
    assertTrue(Schema.hasTable('migrations'));

    const secondRun = migrate();
    assertEqual(secondRun.migrated.length, 0);

    const rollbackRun = migrateRollback();
    assertTrue(rollbackRun.rolledBack.indexOf('2026_01_01_000001_create_posts_table') !== -1);
    assertFalse(Schema.hasTable('posts'));

    // Verify migrations tab has only header row left.
    const migSheet = getLascriptSpreadsheet().getSheetByName('migrations');
    assertEqual(migSheet.getLastRow(), 1);
  });
}
