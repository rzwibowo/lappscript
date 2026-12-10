/**
 * Schema DSL and database migrations tracked in a `migrations` spreadsheet tab.
 */

/**
 * Global list of registered migration definitions.
 */
const LascriptMigrations = [];

/**
 * Laravel-inspired Schema builder creating and dropping Google Sheets tabs.
 */
const Schema = {
  /**
   * Creates a sheet tab with bold, frozen column headers. Ensures `id` is column A.
   *
   * @param {string} tableName Sheet tab name.
   * @param {string[]} columns Ordered column names.
   * @returns {GoogleAppsScript.Spreadsheet.Sheet} Created or existing sheet tab.
   * @example
   * Schema.createTable('posts', ['id', 'title', 'body', 'author', 'created_at', 'updated_at']);
   */
  createTable(tableName, columns) {
    const ss = getLascriptSpreadsheet();
    const existing = ss.getSheetByName(tableName);
    if (existing) {
      return existing;
    }

    const cols = Array.isArray(columns) ? columns.slice() : [];
    const filtered = cols.filter((c) => c !== 'id');
    const finalColumns = ['id'].concat(filtered);

    const sheet = ss.insertSheet(tableName);
    const headerRange = sheet.getRange(1, 1, 1, finalColumns.length);
    headerRange.setValues([finalColumns]);
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);
    return sheet;
  },

  /**
   * Checks whether a sheet tab exists in the active spreadsheet.
   *
   * @param {string} tableName Sheet tab name.
   * @returns {boolean} True when the tab exists.
   * @example
   * if (Schema.hasTable('posts')) { ... }
   */
  hasTable(tableName) {
    const ss = getLascriptSpreadsheet();
    return Boolean(ss.getSheetByName(tableName));
  },

  /**
   * Drops a sheet tab if it exists, throwing if it does not.
   *
   * @param {string} tableName Sheet tab name.
   * @returns {void}
   * @example
   * Schema.dropTable('posts');
   */
  dropTable(tableName) {
    if (!this.hasTable(tableName)) {
      throw new Error('Cannot drop missing table "' + tableName + '".');
    }
    this.dropIfExists(tableName);
  },

  /**
   * Drops a sheet tab if it exists. Guards against deleting the last sheet in a workbook.
   *
   * @param {string} tableName Sheet tab name.
   * @returns {boolean} True if a sheet was deleted.
   * @example
   * Schema.dropIfExists('posts');
   */
  dropIfExists(tableName) {
    const ss = getLascriptSpreadsheet();
    const sheet = ss.getSheetByName(tableName);
    if (!sheet) {
      return false;
    }
    if (ss.getSheets().length <= 1) {
      // Google Sheets throws if you delete the only remaining sheet; ensure a placeholder exists.
      ss.insertSheet('Sheet1');
    }
    ss.deleteSheet(sheet);
    return true;
  }
};

/**
 * Registers a migration idempotently by name.
 *
 * @param {string} name Unique migration identifier (e.g. '2026_01_01_000001_create_posts_table').
 * @param {{ up: Function, down: Function }} definition Migration up/down handlers.
 * @returns {void}
 * @example
 * registerMigration('2026_01_01_000001_create_posts_table', {
 *   up() { Schema.createTable('posts', ['id', 'title']); },
 *   down() { Schema.dropIfExists('posts'); }
 * });
 */
function registerMigration(name, definition) {
  for (let i = 0; i < LascriptMigrations.length; i += 1) {
    if (LascriptMigrations[i].name === name) {
      LascriptMigrations[i].up = definition.up;
      LascriptMigrations[i].down = definition.down;
      return;
    }
  }
  LascriptMigrations.push({
    name,
    up: definition.up,
    down: definition.down
  });
}

/**
 * Ensures the `migrations` state-tracking tab exists and returns its metadata.
 *
 * @returns {{ sheet: GoogleAppsScript.Spreadsheet.Sheet, rows: Array<{ rowNumber: number, id: number, migration: string, batch: number }> }} Migration table state.
 * @private
 */
function ensureLascriptMigrationsTable() {
  const sheet = Schema.createTable('migrations', ['id', 'migration', 'batch', 'migrated_at']);
  const lastRow = sheet.getLastRow();
  const rows = [];

  if (lastRow > 1) {
    const values = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
    for (let i = 0; i < values.length; i += 1) {
      rows.push({
        rowNumber: i + 2,
        id: Number(values[i][0]),
        migration: String(values[i][1]),
        batch: Number(values[i][2]),
        migrated_at: String(values[i][3])
      });
    }
  }

  return { sheet, rows };
}

/**
 * Boots app migrations if `registerAppMigrations` is defined.
 *
 * @returns {void}
 * @private
 */
function bootLascriptMigrations() {
  if (typeof registerAppMigrations === 'function') {
    registerAppMigrations();
  }
}

/**
 * Runs all pending registered migrations in order and records them in the `migrations` tab.
 *
 * @returns {{ migrated: string[], batch: number }} Summary of executed migrations.
 * @example
 * const result = migrate();
 */
function migrate() {
  bootLascriptMigrations();
  const { sheet, rows } = ensureLascriptMigrationsTable();
  const completed = {};
  let maxBatch = 0;
  let maxId = 0;

  for (let i = 0; i < rows.length; i += 1) {
    completed[rows[i].migration] = true;
    if (rows[i].batch > maxBatch) {
      maxBatch = rows[i].batch;
    }
    if (rows[i].id > maxId) {
      maxId = rows[i].id;
    }
  }

  const nextBatch = maxBatch + 1;
  const migrated = [];

  for (let i = 0; i < LascriptMigrations.length; i += 1) {
    const migration = LascriptMigrations[i];
    if (completed[migration.name]) {
      continue;
    }
    migration.up();
    maxId += 1;
    sheet.appendRow([maxId, migration.name, nextBatch, new Date().toISOString()]);
    migrated.push(migration.name);
    Logger.log('[Lascript] Migrated: ' + migration.name + ' (batch ' + nextBatch + ')');
  }

  if (migrated.length === 0) {
    Logger.log('[Lascript] Nothing to migrate.');
  }

  return { migrated, batch: migrated.length > 0 ? nextBatch : maxBatch };
}

/**
 * Rolls back the latest migration batch in reverse order and removes its rows from `migrations`.
 *
 * @returns {{ rolledBack: string[], batch: number }} Summary of rolled-back migrations.
 * @example
 * const result = migrateRollback();
 */
function migrateRollback() {
  bootLascriptMigrations();
  const { sheet, rows } = ensureLascriptMigrationsTable();
  if (rows.length === 0) {
    Logger.log('[Lascript] Nothing to roll back.');
    return { rolledBack: [], batch: 0 };
  }

  let latestBatch = 0;
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i].batch > latestBatch) {
      latestBatch = rows[i].batch;
    }
  }

  const targetRows = rows.filter((r) => r.batch === latestBatch);
  const rolledBack = [];

  for (let i = targetRows.length - 1; i >= 0; i -= 1) {
    const row = targetRows[i];
    const migration = LascriptMigrations.find((m) => m.name === row.migration);
    if (migration && typeof migration.down === 'function') {
      migration.down();
    }
    sheet.deleteRow(row.rowNumber);
    rolledBack.push(row.migration);
    Logger.log('[Lascript] Rolled back: ' + row.migration + ' (batch ' + latestBatch + ')');
  }

  return { rolledBack, batch: latestBatch };
}
