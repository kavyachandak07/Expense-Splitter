class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

module.exports = {
  HttpError,
  badRequest: (msg) => new HttpError(400, msg),
  unauthorized: (msg) => new HttpError(401, msg),
  forbidden: (msg, extra) => new HttpError(403, msg, extra),
  notFound: (msg) => new HttpError(404, msg),
  conflict: (msg) => new HttpError(409, msg),
  tooManyRequests: (msg) => new HttpError(429, msg),
};