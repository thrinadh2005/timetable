const app = require('../server');

module.exports = async function handler(req, res) {
  try {
    await app.bootstrap();
  } catch (err) {
    console.error('[Vercel Bootstrap Error]', err.message);
    return res.status(503).json({
      success: false,
      error: 'SERVICE_INITIALIZING',
      message:
        process.env.NODE_ENV === 'production'
          ? 'Institutional database is initializing. Please verify DATABASE_URL and retry.'
          : err.message
    });
  }
  return app(req, res);
};
