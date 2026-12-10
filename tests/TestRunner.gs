/**
 * Zero-dependency Lascript test runner and assertion helpers.
 * Writes results to Logger and the `test_results` spreadsheet tab.
 */

/**
 * Asserts strict equality (`===`) between actual and expected values.
 *
 * @param {*} actual Actual value produced by code under test.
 * @param {*} expected Expected value.
 * @param {string} [message] Optional failure context message.
 * @returns {void}
 * @example
 * assertEqual(res.status, 200, 'Expected HTTP 200');
 */
function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error((message ? message + ' — ' : '') + 'Expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
  }
}

/**
 * Asserts deep structural equality using JSON serialization.
 *
 * @param {*} actual Actual value.
 * @param {*} expected Expected structure.
 * @param {string} [message] Optional failure context message.
 * @returns {void}
 * @example
 * assertDeepEqual({ a: 1 }, { a: 1 });
 */
function assertDeepEqual(actual, expected, message) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error((message ? message + ' — ' : '') + 'Expected ' + e + ', got ' + a);
  }
}

/**
 * Asserts that a condition is truthy.
 *
 * @param {*} condition Value expected to be truthy.
 * @param {string} [message='Expected truthy value'] Failure message.
 * @returns {void}
 * @example
 * assertTrue(Schema.hasTable('posts'), 'posts tab should exist');
 */
function assertTrue(condition, message) {
  if (!condition) {
    throw new Error(message || 'Expected condition to be truthy.');
  }
}

/**
 * Asserts that a condition is falsy.
 *
 * @param {*} condition Value expected to be falsy.
 * @param {string} [message='Expected falsy value'] Failure message.
 * @returns {void}
 * @example
 * assertFalse(Schema.hasTable('posts'), 'posts tab should be dropped');
 */
function assertFalse(condition, message) {
  if (condition) {
    throw new Error(message || 'Expected condition to be falsy.');
  }
}

/**
 * Asserts that invoking `fn` throws an error (optionally matching substring/predicate).
 *
 * @param {Function} fn Function expected to throw.
 * @param {string|Function} [matcher] Substring expected in error message, or predicate `(err) => boolean`.
 * @param {string} [message] Optional failure context message.
 * @returns {Error} Caught error instance.
 * @example
 * assertThrows(() => validate({}, { title: 'required' }), (e) => e.status === 422);
 */
function assertThrows(fn, matcher, message) {
  let caught = null;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  if (!caught) {
    throw new Error(message || 'Expected function to throw an error, but it did not.');
  }
  if (typeof matcher === 'string' && String(caught.message).indexOf(matcher) === -1) {
    throw new Error((message ? message + ' — ' : '') + 'Expected error containing "' + matcher + '", got "' + caught.message + '"');
  }
  if (typeof matcher === 'function' && !matcher(caught)) {
    throw new Error((message ? message + ' — ' : '') + 'Thrown error failed predicate: ' + caught.message);
  }
  return caught;
}

/**
 * Minimal test suite runner writing output to Logger and the `test_results` tab.
 */
class LascriptTestRunner {
  /**
   * Creates a LascriptTestRunner.
   *
   * @returns {LascriptTestRunner} New runner instance.
   * @example
   * const runner = new LascriptTestRunner();
   */
  constructor() {
    this.cases = [];
  }

  /**
   * Registers a test case under a named suite.
   *
   * @param {string} suite Suite name (e.g. 'Routing').
   * @param {string} name Test case name.
   * @param {Function} fn Zero-argument test function.
   * @returns {void}
   * @example
   * runner.add('Routing', 'matches GET /posts', () => { ... });
   */
  add(suite, name, fn) {
    this.cases.push({ suite, name, fn });
  }

  /**
   * Executes all registered tests, logs results, and writes them to `test_results`.
   *
   * @returns {{ total: number, passed: number, failed: number, results: Array<Object> }} Summary report.
   * @example
   * const summary = runner.run();
   */
  run() {
    const results = [];
    let passed = 0;
    let failed = 0;

    Logger.log('=== Lascript Test Runner (' + this.cases.length + ' tests) ===');

    for (let i = 0; i < this.cases.length; i += 1) {
      const testCase = this.cases[i];
      const start = Date.now();
      let status = 'PASS';
      let errorMsg = '';

      try {
        testCase.fn();
        passed += 1;
      } catch (err) {
        status = 'FAIL';
        failed += 1;
        errorMsg = err && err.stack ? String(err.message) : String(err);
      }

      const durationMs = Date.now() - start;
      results.push({
        suite: testCase.suite,
        name: testCase.name,
        status,
        durationMs,
        error: errorMsg
      });

      Logger.log('[' + status + '] ' + testCase.suite + ' :: ' + testCase.name + ' (' + durationMs + 'ms)' + (errorMsg ? ' -> ' + errorMsg : ''));
    }

    const summaryLine = 'Summary: ' + passed + '/' + this.cases.length + ' passed, ' + failed + ' failed.';
    Logger.log(summaryLine);
    this._writeToSheet(results, passed, failed);

    return {
      total: this.cases.length,
      passed,
      failed,
      results
    };
  }

  /**
   * Persists test results into the `test_results` spreadsheet tab.
   *
   * @param {Array<Object>} results Executed test records.
   * @param {number} passed Passed test count.
   * @param {number} failed Failed test count.
   * @returns {void}
   * @private
   */
  _writeToSheet(results, passed, failed) {
    const ss = getLascriptSpreadsheet();
    let sheet = ss.getSheetByName('test_results');
    if (!sheet) {
      sheet = ss.insertSheet('test_results');
    } else {
      sheet.clear();
    }

    const timestamp = new Date().toISOString();
    const rows = [
      ['Suite', 'Test', 'Status', 'Duration (ms)', 'Error', 'Run At']
    ];

    for (let i = 0; i < results.length; i += 1) {
      const r = results[i];
      rows.push([r.suite, r.name, r.status, r.durationMs, r.error, timestamp]);
    }

    rows.push(['TOTAL', results.length + ' tests', failed === 0 ? 'ALL PASS' : failed + ' FAILED', passed + ' passed', '', timestamp]);

    sheet.getRange(1, 1, rows.length, 6).setValues(rows);
    sheet.getRange(1, 1, 1, 6).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
}

/**
 * Registers and runs all Lascript test suites, writing results to Logger and `test_results`.
 *
 * @returns {{ total: number, passed: number, failed: number, results: Array<Object> }} Test run summary.
 * @example
 * runAllTests();
 */
function runAllTests() {
  const runner = new LascriptTestRunner();

  if (typeof registerRoutingTests === 'function') registerRoutingTests(runner);
  if (typeof registerValidationTests === 'function') registerValidationTests(runner);
  if (typeof registerModelTests === 'function') registerModelTests(runner);
  if (typeof registerMigrationTests === 'function') registerMigrationTests(runner);

  const summary = runner.run();

  // Restore clean application boot state after test suites complete.
  Lascript.reset();
  Lascript.boot();
  LascriptQueue.reset();

  return summary;
}
