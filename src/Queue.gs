/**
 * Queue-lite job dispatching for Lascript.
 * Phase 1 executes ShouldQueue jobs synchronously by default so the example app
 * works with zero trigger setup. Time-driven triggers are Phase 2.
 */

/**
 * Marker base class for queueable jobs (mirrors Laravel's ShouldQueue contract).
 */
class ShouldQueue {
  /**
   * Marker property checked by LascriptQueue.dispatch().
   *
   * @returns {boolean} Always true for ShouldQueue subclasses.
   * @example
   * class SendEmailJob extends ShouldQueue {}
   */
  static get shouldQueue() {
    return true;
  }

  /**
   * Executes the job work. Subclasses must override this method.
   *
   * @returns {*} Job execution result.
   * @example
   * handle() { Logger.log('Processed job'); }
   */
  handle() {
    throw new Error(this.constructor.name + ' must implement handle().');
  }
}

/**
 * In-memory queue manager running synchronously in Phase 1 (or recording under fake()).
 */
const LascriptQueue = {
  driver: 'sync',
  jobs: [],

  /**
   * Switches the queue into recording mode (useful in tests).
   *
   * @returns {void}
   * @example
   * LascriptQueue.fake();
   */
  fake() {
    this.driver = 'fake';
    this.jobs = [];
  },

  /**
   * Restores the default synchronous queue execution driver.
   *
   * @returns {void}
   * @example
   * LascriptQueue.sync();
   */
  sync() {
    this.driver = 'sync';
  },

  /**
   * Resets recorded jobs and restores the sync driver.
   *
   * @returns {void}
   * @example
   * LascriptQueue.reset();
   */
  reset() {
    this.driver = 'sync';
    this.jobs = [];
  },

  /**
   * Returns all dispatched job records recorded since the last reset.
   *
   * @returns {Array<{ name: string, shouldQueue: boolean, status: string, dispatchedAt: string, job: Object }>} Job history.
   * @example
   * const history = LascriptQueue.pushed();
   */
  pushed() {
    return this.jobs.slice();
  },

  /**
   * Dispatches a job instance or plain `{ handle: Function }` object.
   *
   * @param {ShouldQueue|Object} job Job instance implementing `handle()`.
   * @returns {{ status: string, result: *, name: string }} Dispatch result.
   * @example
   * dispatch(new PostPublishedJob(post));
   */
  dispatch(job) {
    if (!job || typeof job.handle !== 'function') {
      throw new Error('Dispatched job must implement a handle() method.');
    }

    const isQueued = Boolean(job instanceof ShouldQueue || (job.constructor && job.constructor.shouldQueue));
    const name = (job.constructor && job.constructor.name) || 'AnonymousJob';
    const record = {
      name,
      shouldQueue: isQueued,
      status: this.driver === 'fake' ? 'queued' : 'processed',
      dispatchedAt: new Date().toISOString(),
      job
    };
    this.jobs.push(record);

    if (this.driver === 'fake') {
      return { status: 'queued', result: null, name };
    }

    const result = job.handle();
    return { status: 'processed', result, name };
  }
};

/**
 * Dispatches a queueable job (executes synchronously in Phase 1).
 *
 * @param {ShouldQueue|Object} job Job instance implementing `handle()`.
 * @returns {{ status: string, result: *, name: string }} Dispatch summary.
 * @example
 * dispatch(new PostPublishedJob(post));
 */
function dispatch(job) {
  return LascriptQueue.dispatch(job);
}
