/**
 * Laravel-style input validation returning 422 JSON error bags on failure.
 * Supported rules: required, string, integer, email, min:<n>, max:<n>.
 */

/**
 * Error thrown by validate() when input fails one or more validation rules.
 * Caught automatically by Route.dispatch() to emit a 422 JSON response.
 */
class LascriptValidationError extends Error {
  /**
   * Creates a LascriptValidationError.
   *
   * @param {Object<string, string[]>} errors Laravel-style field error bag.
   * @returns {LascriptValidationError} Error instance carrying `.status` and `.response`.
   * @example
   * throw new LascriptValidationError({ title: ['The title field is required.'] });
   */
  constructor(errors) {
    super('The given data was invalid.');
    this.name = 'LascriptValidationError';
    this.status = 422;
    this.errors = errors || {};
    this.response = Response.json({
      status: 422,
      message: 'The given data was invalid.',
      errors: this.errors
    }, 422);
  }
}

/**
 * Checks whether a value is considered empty by Laravel's `required` rule.
 *
 * @param {*} value Candidate field value.
 * @returns {boolean} True when value is missing or blank.
 * @private
 */
function isLascriptValueEmpty(value) {
  if (value === undefined || value === null) {
    return true;
  }
  if (typeof value === 'string') {
    return value.trim() === '';
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  return false;
}

/**
 * Validates a single field against a parsed list of rule tokens.
 *
 * @param {string} field Field name.
 * @param {*} value Raw input value.
 * @param {string[]} ruleList Array of rule strings (e.g. ['required', 'string', 'min:3']).
 * @returns {string[]} List of validation error messages for this field.
 * @private
 */
function validateLascriptField(field, value, ruleList) {
  const messages = [];
  const isRequired = ruleList.indexOf('required') !== -1;
  const empty = isLascriptValueEmpty(value);

  if (isRequired && empty) {
    messages.push('The ' + field + ' field is required.');
    return messages;
  }

  // Non-required empty fields pass further type/length checks.
  if (empty) {
    return messages;
  }

  const expectsInteger = ruleList.indexOf('integer') !== -1;

  for (let i = 0; i < ruleList.length; i += 1) {
    const rawRule = String(ruleList[i]).trim();
    if (!rawRule || rawRule === 'required') {
      continue;
    }

    const colonIdx = rawRule.indexOf(':');
    const ruleName = colonIdx === -1 ? rawRule : rawRule.slice(0, colonIdx);
    const ruleParam = colonIdx === -1 ? null : rawRule.slice(colonIdx + 1);

    if (ruleName === 'string') {
      if (typeof value !== 'string') {
        messages.push('The ' + field + ' must be a string.');
      }
    } else if (ruleName === 'integer') {
      const isInt =
        (typeof value === 'number' && Number.isInteger(value)) ||
        (typeof value === 'string' && /^-?\d+$/.test(value.trim()));
      if (!isInt) {
        messages.push('The ' + field + ' must be an integer.');
      }
    } else if (ruleName === 'email') {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (typeof value !== 'string' || !emailRegex.test(value.trim())) {
        messages.push('The ' + field + ' must be a valid email address.');
      }
    } else if (ruleName === 'min') {
      const minVal = Number(ruleParam);
      if (expectsInteger) {
        const num = Number(value);
        if (!Number.isNaN(num) && num < minVal) {
          messages.push('The ' + field + ' must be at least ' + minVal + '.');
        }
      } else if (typeof value === 'string') {
        if (value.length < minVal) {
          messages.push('The ' + field + ' must be at least ' + minVal + ' characters.');
        }
      } else if (typeof value === 'number') {
        if (value < minVal) {
          messages.push('The ' + field + ' must be at least ' + minVal + '.');
        }
      }
    } else if (ruleName === 'max') {
      const maxVal = Number(ruleParam);
      if (expectsInteger) {
        const num = Number(value);
        if (!Number.isNaN(num) && num > maxVal) {
          messages.push('The ' + field + ' may not be greater than ' + maxVal + '.');
        }
      } else if (typeof value === 'string') {
        if (value.length > maxVal) {
          messages.push('The ' + field + ' may not be greater than ' + maxVal + ' characters.');
        }
      } else if (typeof value === 'number') {
        if (value > maxVal) {
          messages.push('The ' + field + ' may not be greater than ' + maxVal + '.');
        }
      }
    } else {
      throw new Error('Unsupported validation rule "' + ruleName + '" on field "' + field + '".');
    }
  }

  return messages;
}

/**
 * Validates a request or plain object against Laravel-style rules.
 * Throws LascriptValidationError (422) if any rule fails.
 *
 * @param {LascriptRequest|Object} requestOrData Request instance or plain data object.
 * @param {Object<string, string|string[]>} rules Rule map per field.
 * @returns {Object} Validated subset containing only the keys declared in `rules`.
 * @example
 * const data = validate(request, {
 *   title: 'required|string|min:3|max:120',
 *   author: 'required|email'
 * });
 */
function validate(requestOrData, rules) {
  const input = requestOrData && typeof requestOrData.all === 'function'
    ? requestOrData.all()
    : (requestOrData || {});
  const ruleMap = rules || {};
  const errors = {};
  const validated = {};

  const fields = Object.keys(ruleMap);
  for (let i = 0; i < fields.length; i += 1) {
    const field = fields[i];
    const rawRules = ruleMap[field];
    const ruleList = Array.isArray(rawRules)
      ? rawRules.map((r) => String(r).trim()).filter(Boolean)
      : String(rawRules || '').split('|').map((r) => r.trim()).filter(Boolean);

    const hasKey = Object.prototype.hasOwnProperty.call(input, field);
    const value = hasKey ? input[field] : undefined;
    const fieldErrors = validateLascriptField(field, value, ruleList);

    if (fieldErrors.length > 0) {
      errors[field] = fieldErrors;
    } else if (hasKey && value !== undefined) {
      validated[field] = ruleList.indexOf('integer') !== -1 && value !== '' && value !== null
        ? parseInt(value, 10)
        : value;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new LascriptValidationError(errors);
  }

  return validated;
}

/**
 * Non-throwing validation helper returning `{ valid, data, errors, response }`.
 *
 * @param {LascriptRequest|Object} requestOrData Request instance or plain data object.
 * @param {Object<string, string|string[]>} rules Rule map per field.
 * @returns {{ valid: boolean, data: Object|null, errors: Object|null, response: LascriptResponse|null }} Result object.
 * @example
 * const result = validateSafe(payload, { title: 'required|string' });
 */
function validateSafe(requestOrData, rules) {
  try {
    const data = validate(requestOrData, rules);
    return { valid: true, data, errors: null, response: null };
  } catch (err) {
    if (err && err.name === 'LascriptValidationError') {
      return { valid: false, data: null, errors: err.errors, response: err.response };
    }
    throw err;
  }
}
