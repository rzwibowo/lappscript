/**
 * Eloquent-lite Model base class backed by Google Sheets.
 * Convention: one tab per table, row 1 = column headers, column A = auto-increment id.
 */

let lascriptSpreadsheetOverride = null;

/**
 * Resolves the active Google Spreadsheet (or test override).
 *
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet} Active spreadsheet instance.
 * @example
 * const ss = getLascriptSpreadsheet();
 */
function getLascriptSpreadsheet() {
  if (lascriptSpreadsheetOverride) {
    return lascriptSpreadsheetOverride;
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('No active spreadsheet found. Open from a bound Google Sheet or call Model.useSpreadsheet().');
  }
  return ss;
}

/**
 * Evaluates a single where() predicate against a model instance.
 *
 * @param {Object} attributes Model attribute map.
 * @param {{ column: string, operator: string, value: * }} clause Query condition.
 * @returns {boolean} True when the record matches.
 * @private
 */
function matchesLascriptClause(attributes, clause) {
  const actual = attributes[clause.column];
  const op = clause.operator;
  const expected = clause.value;

  if (op === '=' || op === '==') {
    return String(actual) === String(expected) || actual === expected;
  }
  if (op === '!=') {
    return actual !== expected && String(actual) !== String(expected);
  }
  if (op === '>') {
    return Number(actual) > Number(expected);
  }
  if (op === '>=') {
    return Number(actual) >= Number(expected);
  }
  if (op === '<') {
    return Number(actual) < Number(expected);
  }
  if (op === '<=') {
    return Number(actual) <= Number(expected);
  }
  if (op === 'contains') {
    return String(actual || '').toLowerCase().indexOf(String(expected || '').toLowerCase()) !== -1;
  }
  throw new Error('Unsupported where operator: "' + op + '".');
}

/**
 * Chainable query builder for filtering Model records in memory.
 */
class LascriptQuery {
  /**
   * Creates a query builder bound to a Model subclass.
   *
   * @param {Function} modelClass Subclass of Model.
   * @returns {LascriptQuery} Query builder instance.
   * @example
   * const q = new LascriptQuery(Post).where('author', 'ada@example.com');
   */
  constructor(modelClass) {
    this.modelClass = modelClass;
    this.clauses = [];
  }

  /**
   * Adds a filter condition. Supports 2-arg `(column, value)` or 3-arg `(column, operator, value)`.
   *
   * @param {string} column Column name.
   * @param {*} operatorOrValue Comparison operator or equality target.
   * @param {*} [value] Target value when operator is passed explicitly.
   * @returns {LascriptQuery} Self for chaining.
   * @example
   * Post.where('author', 'ada@example.com').where('id', '>', 1).get();
   */
  where(column, operatorOrValue, value) {
    let operator = '=';
    let target = operatorOrValue;
    if (arguments.length >= 3) {
      operator = String(operatorOrValue);
      target = value;
    }
    this.clauses.push({ column, operator, value: target });
    return this;
  }

  /**
   * Executes the query and returns matching Model instances.
   *
   * @returns {Model[]} Matching records.
   * @example
   * const posts = Post.where('author', 'ada@example.com').get();
   */
  get() {
    const records = this.modelClass.all();
    return records.filter((record) => {
      for (let i = 0; i < this.clauses.length; i += 1) {
        if (!matchesLascriptClause(record.attributes, this.clauses[i])) {
          return false;
        }
      }
      return true;
    });
  }

  /**
   * Returns the first matching Model instance, or null.
   *
   * @returns {Model|null} First matching record or null.
   * @example
   * const post = Post.where('title', 'Hello').first();
   */
  first() {
    const results = this.get();
    return results.length > 0 ? results[0] : null;
  }

  /**
   * Counts matching Model records.
   *
   * @returns {number} Number of matching records.
   * @example
   * const total = Post.where('author', 'ada@example.com').count();
   */
  count() {
    return this.get().length;
  }

  /**
   * Deletes all matching records from the underlying sheet tab.
   *
   * @returns {number} Number of deleted rows.
   * @example
   * const removed = Post.where('author', 'spam@example.com').delete();
   */
  delete() {
    const matches = this.get();
    // Delete from highest row index downward or re-locate by id on each delete.
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      matches[i].delete();
    }
    return matches.length;
  }
}

/**
 * Base Model class giving spreadsheet tabs an Eloquent-lite API.
 */
class Model {
  /**
   * Sheet tab name backing this model. Subclasses must override this getter.
   *
   * @returns {string} Sheet tab name.
   * @example
   * static get table() { return 'posts'; }
   */
  static get table() {
    throw new Error(this.name + ' must define static get table().');
  }

  /**
   * Optional list of mass-assignable column names (empty = all sheet columns except id).
   *
   * @returns {string[]} Fillable column names.
   * @example
   * static get fillable() { return ['title', 'body', 'author']; }
   */
  static get fillable() {
    return [];
  }

  /**
   * Overrides the target Spreadsheet instance (useful for headless testing).
   *
   * @param {GoogleAppsScript.Spreadsheet.Spreadsheet|null} spreadsheet Mock or target spreadsheet, or null to reset.
   * @returns {void}
   * @example
   * Model.useSpreadsheet(mockSpreadsheet);
   */
  static useSpreadsheet(spreadsheet) {
    lascriptSpreadsheetOverride = spreadsheet || null;
  }

  /**
   * Creates a new Model instance from an attribute map.
   *
   * @param {Object} [attributes={}] Initial column values.
   * @returns {Model} New model instance.
   * @example
   * const post = new Post({ title: 'Hello', body: 'World' });
   */
  constructor(attributes) {
    this.attributes = Object.assign({}, attributes || {});
    this._syncOwnProperties();
  }

  /**
   * Exposes keys in `this.attributes` as direct properties on the model instance.
   *
   * @returns {void}
   * @private
   */
  _syncOwnProperties() {
    const keys = Object.keys(this.attributes);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (key === 'attributes' || key === '_syncOwnProperties' || typeof this[key] === 'function') {
        continue;
      }
      Object.defineProperty(this, key, {
        configurable: true,
        enumerable: true,
        get: () => this.attributes[key],
        set: (val) => {
          this.attributes[key] = val;
        }
      });
    }
  }

  /**
   * Resolves the Sheet tab and row-1 header column names for this model.
   *
   * @returns {{ sheet: GoogleAppsScript.Spreadsheet.Sheet, headers: string[] }} Sheet and headers.
   * @example
   * const meta = Post._tableMeta();
   */
  static _tableMeta() {
    const ss = getLascriptSpreadsheet();
    const sheet = ss.getSheetByName(this.table);
    if (!sheet) {
      throw new Error('Table "' + this.table + '" does not exist. Run Migrate first.');
    }
    const lastCol = sheet.getLastColumn();
    if (lastCol < 1) {
      throw new Error('Table "' + this.table + '" has no header row.');
    }
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h).trim());
    return { sheet, headers };
  }

  /**
   * Returns all rows from this model's sheet tab as Model instances.
   *
   * @returns {Model[]} All records in table order.
   * @example
   * const posts = Post.all();
   */
  static all() {
    const { sheet, headers } = this._tableMeta();
    const lastRow = sheet.getLastRow();
    // Guard against GAS error when getRange is called with 0 rows.
    if (lastRow <= 1) {
      return [];
    }

    const rows = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    return rows.map((row) => {
      const attrs = {};
      for (let c = 0; c < headers.length; c += 1) {
        const col = headers[c];
        let val = row[c];
        if (col === 'id' && val !== '' && val !== null) {
          val = Number(val);
        }
        attrs[col] = val;
      }
      return new this(attrs);
    });
  }

  /**
   * Finds a single record by primary key `id` (column A).
   *
   * @param {number|string} id Record ID.
   * @returns {Model|null} Found model instance or null.
   * @example
   * const post = Post.find(1);
   */
  static find(id) {
    const targetId = Number(id);
    if (Number.isNaN(targetId)) {
      return null;
    }
    const records = this.all();
    for (let i = 0; i < records.length; i += 1) {
      if (Number(records[i].attributes.id) === targetId) {
        return records[i];
      }
    }
    return null;
  }

  /**
   * Mass-assigns fillable attributes, persists a new row, and returns the saved Model.
   *
   * @param {Object} attributes Column values to store.
   * @returns {Model} Saved model instance with assigned `id`.
   * @example
   * const post = Post.create({ title: 'First', body: 'Hello Sheets', author: 'ada@example.com' });
   */
  static create(attributes) {
    const input = attributes || {};
    const fillable = this.fillable;
    const filtered = {};

    if (fillable.length > 0) {
      for (let i = 0; i < fillable.length; i += 1) {
        const key = fillable[i];
        if (Object.prototype.hasOwnProperty.call(input, key)) {
          filtered[key] = input[key];
        }
      }
    } else {
      const keys = Object.keys(input);
      for (let i = 0; i < keys.length; i += 1) {
        if (keys[i] !== 'id') {
          filtered[keys[i]] = input[keys[i]];
        }
      }
    }

    const instance = new this(filtered);
    return instance.save();
  }

  /**
   * Starts a chainable query filtered by `where`.
   *
   * @param {string} column Column name.
   * @param {*} operatorOrValue Operator or equality value.
   * @param {*} [value] Value when operator is given explicitly.
   * @returns {LascriptQuery} Chainable query builder.
   * @example
   * const posts = Post.where('author', 'ada@example.com').get();
   */
  static where(column, operatorOrValue, value) {
    const query = new LascriptQuery(this);
    if (arguments.length >= 3) {
      return query.where(column, operatorOrValue, value);
    }
    return query.where(column, operatorOrValue);
  }

  /**
   * Inserts a new row (assigning auto-increment `id` in column A) or updates an existing row.
   *
   * @returns {Model} Self with updated `id` and timestamps.
   * @example
   * post.title = 'Updated';
   * post.save();
   */
  save() {
    const ModelClass = this.constructor;
    const { sheet, headers } = ModelClass._tableMeta();
    const nowIso = new Date().toISOString();
    const lastRow = sheet.getLastRow();

    const currentId = this.attributes.id;
    const hasId = currentId !== undefined && currentId !== null && currentId !== '';

    if (hasId && lastRow > 1) {
      const idColumn = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let r = 0; r < idColumn.length; r += 1) {
        if (Number(idColumn[r][0]) === Number(currentId)) {
          if (headers.indexOf('updated_at') !== -1) {
            this.attributes.updated_at = nowIso;
          }
          const updatedRow = headers.map((col) =>
            Object.prototype.hasOwnProperty.call(this.attributes, col) ? this.attributes[col] : ''
          );
          sheet.getRange(r + 2, 1, 1, headers.length).setValues([updatedRow]);
          this._syncOwnProperties();
          return this;
        }
      }
    }

    // ponytail: max(id)+1 scan without LockService; wrap with LockService.getScriptLock() if concurrent writes grow.
    let nextId = 1;
    if (lastRow > 1) {
      const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      let maxId = 0;
      for (let i = 0; i < ids.length; i += 1) {
        const numeric = Number(ids[i][0]);
        if (!Number.isNaN(numeric) && numeric > maxId) {
          maxId = numeric;
        }
      }
      nextId = maxId + 1;
    }

    this.attributes.id = hasId ? Number(currentId) : nextId;
    if (headers.indexOf('created_at') !== -1 && !this.attributes.created_at) {
      this.attributes.created_at = nowIso;
    }
    if (headers.indexOf('updated_at') !== -1) {
      this.attributes.updated_at = nowIso;
    }

    const rowValues = headers.map((col) =>
      Object.prototype.hasOwnProperty.call(this.attributes, col) ? this.attributes[col] : ''
    );
    sheet.appendRow(rowValues);
    this._syncOwnProperties();
    return this;
  }

  /**
   * Deletes this record's row from the underlying sheet tab.
   *
   * @returns {boolean} True if a matching row was found and deleted.
   * @example
   * post.delete();
   */
  delete() {
    const currentId = this.attributes.id;
    if (currentId === undefined || currentId === null || currentId === '') {
      return false;
    }
    const { sheet } = this.constructor._tableMeta();
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      return false;
    }
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let r = 0; r < ids.length; r += 1) {
      if (Number(ids[r][0]) === Number(currentId)) {
        sheet.deleteRow(r + 2);
        return true;
      }
    }
    return false;
  }

  /**
   * Serializes the model's attributes to a plain object for JSON responses.
   *
   * @returns {Object} Plain attribute object.
   * @example
   * JSON.stringify(post);
   */
  toJSON() {
    return Object.assign({}, this.attributes);
  }
}
