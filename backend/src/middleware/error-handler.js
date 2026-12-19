export default function errorHandler(error, _request, response, _next) {
  if (response.headersSent) return;

  const status = error.status || 500;
  if (status >= 500) console.error(error);

  response.status(status).json({
    error: {
      code: error.code || (status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'BAD_REQUEST'),
      message: status >= 500 ? 'An unexpected error occurred.' : error.message,
    },
  });
}
