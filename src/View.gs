/**
 * Blade-lite template engine (~130 lines, zero eval, zero new Function).
 * Supports {{ var }}, {!! raw !!}, @if(...) @else @endif, and @foreach(list as item) @endforeach.
 */

const LASCRIPT_BLOCKED_KEYS = { __proto__: true, constructor: true, prototype: true };

/**
 * Blade-lite templating helper mapped to HtmlService template files.
 */
const View = {
  /**
   * Escapes HTML special characters to prevent XSS in {{ expr }} output.
   *
   * @param {*} value Value to stringify and escape.
   * @returns {string} HTML-safe string.
   * @example
   * View.escapeHtml('<script>'); // '&lt;script&gt;'
   */
  escapeHtml(value) {
    if (value === undefined || value === null) {
      return '';
    }
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  /**
   * Resolves a literal or dotted property path safely against a scope object.
   *
   * @param {Object} scope Current template variable scope.
   * @param {string} expr Expression (e.g. 'post.title', 'posts.length', "'hello'", '42').
   * @returns {*} Resolved value or undefined.
   * @example
   * View.resolvePath({ post: { title: 'Hi' } }, 'post.title'); // 'Hi'
   */
  resolvePath(scope, expr) {
    const token = String(expr || '').trim();
    if (!token) {
      return undefined;
    }
    if ((token.startsWith("'") && token.endsWith("'")) || (token.startsWith('"') && token.endsWith('"'))) {
      return token.slice(1, -1);
    }
    if (token === 'true') return true;
    if (token === 'false') return false;
    if (token === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(token)) return Number(token);

    const parts = token.split('.');
    let current = scope;
    for (let i = 0; i < parts.length; i += 1) {
      const key = parts[i].trim();
      if (LASCRIPT_BLOCKED_KEYS[key] || current === undefined || current === null) {
        return undefined;
      }
      current = current[key];
    }
    return current;
  },

  /**
   * Evaluates simple Blade-lite @if conditions using a safe token parser.
   * Supports `!expr`, truthiness, and `==`, `!=`, `>=`, `<=`, `>`, `<`.
   *
   * @param {string} condition Condition expression inside @if(...).
   * @param {Object} scope Current template variable scope.
   * @returns {boolean} Evaluated boolean result.
   * @example
   * View.evaluateCondition('posts.length > 0', { posts: [1] }); // true
   */
  evaluateCondition(condition, scope) {
    const expr = String(condition || '').trim();
    const cmpMatch = expr.match(/^(.+?)\s*(===|!==|==|!=|>=|<=|>|<)\s*(.+)$/);
    if (cmpMatch) {
      const left = this.resolvePath(scope, cmpMatch[1]);
      const op = cmpMatch[2];
      const right = this.resolvePath(scope, cmpMatch[3]);
      if (op === '===' || op === '==') return left == right;
      if (op === '!==' || op === '!=') return left != right;
      if (op === '>=') return Number(left) >= Number(right);
      if (op === '<=') return Number(left) <= Number(right);
      if (op === '>') return Number(left) > Number(right);
      if (op === '<') return Number(left) < Number(right);
    }
    if (expr.startsWith('!')) {
      return !this.resolvePath(scope, expr.slice(1));
    }
    return Boolean(this.resolvePath(scope, expr));
  },

  /**
   * Finds the balanced end index for @foreach or @if blocks.
   *
   * @param {string} src Template string.
   * @param {number} startPos Index immediately after opening directive.
   * @param {string} openTag Directive prefix ('@foreach' or '@if').
   * @param {string} closeTag Closing directive ('@endforeach' or '@endif').
   * @param {boolean} trackElse Whether to record top-level '@else' position.
   * @returns {{ endStart: number, endAfter: number, elseStart: number, elseAfter: number }} Block boundaries.
   * @private
   */
  _findBlockEnd(src, startPos, openTag, closeTag, trackElse) {
    const pattern = trackElse ? /@if\s*\(|@else\b|@endif\b/g : /@foreach\s*\(|@endforeach\b/g;
    pattern.lastIndex = startPos;
    let depth = 1;
    let elseStart = -1;
    let elseAfter = -1;
    let match;

    while ((match = pattern.exec(src)) !== null) {
      const token = match[0];
      if (token.startsWith(openTag)) {
        depth += 1;
      } else if (token.startsWith('@else') && depth === 1 && elseStart === -1) {
        elseStart = match.index;
        elseAfter = pattern.lastIndex;
      } else if (token.startsWith(closeTag)) {
        depth -= 1;
        if (depth === 0) {
          return { endStart: match.index, endAfter: pattern.lastIndex, elseStart, elseAfter };
        }
      }
    }
    throw new Error('Unclosed ' + openTag + ' directive in template.');
  },

  /**
   * Compiles a Blade-lite template string against a data scope.
   *
   * @param {string} template Raw template markup.
   * @param {Object} [data={}] Scope variables.
   * @returns {string} Rendered HTML string.
   * @example
   * View.compile('@if(show)<p>{{ name }}</p>@endif', { show: true, name: 'Lascript' });
   */
  compile(template, data) {
    const scope = Object.assign({}, data || {});
    let out = String(template || '');

    // 1. Expand @foreach(collection as item) ... @endforeach
    let loopMatch;
    while ((loopMatch = /@foreach\s*\(\s*([a-zA-Z0-9_.]+)\s+as\s+([a-zA-Z0-9_]+)\s*\)/.exec(out)) !== null) {
      const afterOpen = loopMatch.index + loopMatch[0].length;
      const bounds = this._findBlockEnd(out, afterOpen, '@foreach', '@endforeach', false);
      const body = out.slice(afterOpen, bounds.endStart);
      const list = this.resolvePath(scope, loopMatch[1]);
      let rendered = '';

      if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i += 1) {
          const itemScope = Object.assign({}, scope);
          itemScope[loopMatch[2]] = list[i];
          itemScope.loop = { index: i, first: i === 0, last: i === list.length - 1 };
          rendered += this.compile(body, itemScope);
        }
      }
      out = out.slice(0, loopMatch.index) + rendered + out.slice(bounds.endAfter);
    }

    // 2. Expand @if(cond) ... [@else ...] @endif
    let ifMatch;
    while ((ifMatch = /@if\s*\(([^)]+)\)/.exec(out)) !== null) {
      const afterOpen = ifMatch.index + ifMatch[0].length;
      const bounds = this._findBlockEnd(out, afterOpen, '@if', '@endif', true);
      const truthy = this.evaluateCondition(ifMatch[1], scope);
      const branch = bounds.elseStart !== -1
        ? (truthy ? out.slice(afterOpen, bounds.elseStart) : out.slice(bounds.elseAfter, bounds.endStart))
        : (truthy ? out.slice(afterOpen, bounds.endStart) : '');
      out = out.slice(0, ifMatch.index) + this.compile(branch, scope) + out.slice(bounds.endAfter);
    }

    // 3. Interpolate {!! raw !!} and {{ escaped }}
    out = out.replace(/\{!!\s*([^}]+?)\s*!!\}/g, (_, expr) => {
      const val = this.resolvePath(scope, expr);
      return val === undefined || val === null ? '' : String(val);
    });

    return out.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, expr) => {
      return this.escapeHtml(this.resolvePath(scope, expr));
    });
  },

  /**
   * Loads an Apps Script HTML file by dot-notated view name and compiles it.
   * Checks nested clasp paths and flattened online-editor filenames.
   *
   * @param {string} viewName View name (e.g. 'posts.index').
   * @param {Object} [data={}] Template context data.
   * @returns {string} Rendered HTML output.
   * @example
   * const html = View.render('posts.index', { posts: Post.all() });
   */
  render(viewName, data) {
    const slash = String(viewName || '').replace(/\./g, '/');
    const underscore = String(viewName || '').replace(/\./g, '_');
    const base = slash.split('/').pop();
    const candidates = [
      'example-app/views/' + slash,
      'views/' + slash,
      slash,
      underscore,
      base
    ];

    let rawHtml = null;
    for (let i = 0; i < candidates.length; i += 1) {
      try {
        rawHtml = HtmlService.createHtmlOutputFromFile(candidates[i]).getContent();
        if (rawHtml !== null && rawHtml !== undefined) {
          break;
        }
      } catch (err) {
        // Try next candidate path.
      }
    }

    if (rawHtml === null) {
      throw new Error('View "' + viewName + '" not found. Tried: ' + candidates.join(', '));
    }

    return this.compile(rawHtml, data || {});
  }
};
