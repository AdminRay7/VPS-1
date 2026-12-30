require('dotenv').config();
const express = require('express');
const axios = require('axios');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ── ENV ─────────────────────────────
const HEROKU_API_KEY = process.env.HEROKU_API_KEY;
const OWNER_KEY = process.env.OWNER_KEY;

const ORIGINAL_REPO = 'ALI-INXIDE/STARK-MD';
const BASE_REPO_TARBALL = `https://codeload.github.com/${ORIGINAL_REPO}/tar.gz/main`;

// ── MIDDLEWARE ──────────────────────
app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// ── LOG SYSTEM ──────────────────────
const log = (msg) => {
  console.log(`\x1b[36m[STARK]\x1b[0m ${msg}`);
};

const success = (msg) => {
  console.log(`\x1b[32m[SUCCESS]\x1b[0m ${msg}`);
};

const errorLog = (msg) => {
  console.log(`\x1b[31m[ERROR]\x1b[0m ${msg}`);
};

const warn = (msg) => {
  console.log(`\x1b[33m[WARNING]\x1b[0m ${msg}`);
};

// ── STARTUP CHECK ───────────────────
console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('🚀 STARK-MD VPS STARTING');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

if (!HEROKU_API_KEY) {
  errorLog('HEROKU_API_KEY missing in .env');
} else {
  success('HEROKU_API_KEY loaded');
}

if (!OWNER_KEY) {
  warn('OWNER_KEY missing');
} else {
  success('OWNER_KEY loaded');
}

// ── HOME ────────────────────────────
app.get('/', (req, res) => {
  log(`🌐 Home page loaded | IP: ${req.ip}`);
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ── HEROKU HEADERS ──────────────────
const herokuHeaders = {
  Authorization: `Bearer ${HEROKU_API_KEY}`,
  Accept: 'application/vnd.heroku+json; version=3',
  'Content-Type': 'application/json',
};

// ── HEROKU AUTH CHECK ───────────────
async function validateHeroku() {
  try {
    log('🔑 Checking Heroku API key...');

    const res = await axios.get(
      'https://api.heroku.com/account',
      { headers: herokuHeaders }
    );

    success(`Heroku connected: ${res.data.email}`);
    return true;

  } catch (err) {
    errorLog('Invalid Heroku API key');

    console.log({
      status: err.response?.status,
      data: err.response?.data,
    });

    return false;
  }
}

// ── FORK CHECK ──────────────────────
async function isForked(username) {
  try {
    log(`🔍 Checking fork: ${username}`);

    const res = await axios.get(
      `https://api.github.com/repos/${username}/STARK-MD`
    );

    const valid =
      res.data.fork &&
      res.data.parent?.full_name === ORIGINAL_REPO;

    if (valid) {
      success(`Valid fork found: ${username}/STARK-MD`);
    } else {
      warn(`Fork invalid: ${username}`);
    }

    return valid;

  } catch (err) {
    errorLog(`Fork check failed: ${username}`);

    console.log({
      status: err.response?.status,
      data: err.response?.data,
    });

    return false;
  }
}

// ── FIXED APP NAME ──────────────────
function buildAppName(githubUsername, isOwner) {

  if (isOwner) {
    const ownerApp = 'stark-owner';
    log(`👑 Owner mode app: ${ownerApp}`);
    return ownerApp;
  }

  const cleaned = (githubUsername || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/--+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);

  const appName = `${cleaned}-stark-mbot`;

  log(`📦 Generated app name: ${appName}`);

  return appName;
}

// ── DEPLOY ROUTE ────────────────────
app.post('/deploy', async (req, res) => {

  log('━━━━━━━━━━━━━━━━━━━━━━');
  log('🚀 NEW DEPLOY REQUEST');
  log('━━━━━━━━━━━━━━━━━━━━━━');

  const {
    githubUsername,
    sessionId,
    prefix,
    statusReact,
    antiDelete,
    statusViews,
    antiLink,
    autoReact,
    botPic,
    ownerKey,
  } = req.body;

  console.log({
    githubUsername,
    prefix,
    antiDelete,
    antiLink,
    autoReact,
  });

  // ── SESSION CHECK ─────────────────
  if (!sessionId) {
    errorLog('SESSION_ID missing');

    return res.status(400).json({
      error: 'SESSION_ID is required',
    });
  }

  if (!sessionId.startsWith('STARK-MD')) {
    errorLog('Invalid SESSION_ID');

    return res.status(400).json({
      error: 'Invalid SESSION_ID',
    });
  }

  success('SESSION_ID valid');

  // ── HEROKU CHECK ──────────────────
  const herokuValid = await validateHeroku();

  if (!herokuValid) {
    return res.status(500).json({
      error: 'Invalid HEROKU_API_KEY',
    });
  }

  // ── OWNER CHECK ───────────────────
  const isOwner =
    !!(ownerKey && OWNER_KEY && ownerKey === OWNER_KEY);

  if (isOwner) {
    success('OWNER MODE ENABLED');
  }

  // ── USER VALIDATION ───────────────
  if (!isOwner) {

    if (!githubUsername) {
      errorLog('GitHub username missing');

      return res.status(400).json({
        error: 'GitHub username required',
      });
    }

    const forked = await isForked(githubUsername);

    if (!forked) {
      errorLog('Fork validation failed');

      return res.status(403).json({
        error: 'Please fork STARK-MD first',
      });
    }
  }

  const herokuAppName = buildAppName(
    githubUsername,
    isOwner
  );

  try {

    log(`☁️ Checking Heroku app: ${herokuAppName}`);

    // ── CHECK APP EXISTS ────────────
    let appExists = true;

    try {

      await axios.get(
        `https://api.heroku.com/apps/${herokuAppName}`,
        { headers: herokuHeaders }
      );

      success('App exists → UPDATE MODE');

    } catch (err) {

      if (err.response?.status === 404) {

        appExists = false;

        warn('App not found → CREATE MODE');

      } else {
        throw err;
      }
    }

    // ── CREATE APP ──────────────────
    if (!appExists) {

      log('🆕 Creating Heroku app...');

      const createApp = await axios.post(
        'https://api.heroku.com/apps',
        {
          name: herokuAppName,
          region: 'us',
        },
        {
          headers: herokuHeaders,
        }
      );

      success(`App created: ${createApp.data.name}`);
    }

    // ── CONFIG VARS ─────────────────
    const configVars = {

      SESSION_ID: sessionId,

      PREFIX: prefix || '.',

      AUTO_STATUS_REACTS:
        statusReact || 'false',

      ANTI_DELETE:
        antiDelete || 'false',

      AUTO_STATUS_VIEWS:
        statusViews || 'false',

      ANTI_LINK:
        antiLink || 'warn',

      AUTO_REACT:
        autoReact || 'false',

      BOT_PIC:
        botPic ||
        'https://files.catbox.moe/yw18bv.jpg',

      SUDO_NUMBERS:
        process.env.SUDO_NUMBERS || '',

      HEROKU_APP_NAME:
        herokuAppName,
    };

    log('⚙️ Setting config vars...');

    await axios.patch(
      `https://api.heroku.com/apps/${herokuAppName}/config-vars`,
      configVars,
      {
        headers: herokuHeaders,
      }
    );

    success('Config vars updated');

    // ── DEPLOY BUILD ────────────────
    log('📦 Starting deploy build...');

    const buildRes = await axios.post(
      `https://api.heroku.com/apps/${herokuAppName}/builds`,
      {
        source_blob: {
          url: BASE_REPO_TARBALL,
          version: 'main',
        },
      },
      {
        headers: herokuHeaders,
      }
    );

    success('Deploy build started');

    console.log({
      buildId: buildRes.data.id,
      status: buildRes.data.status,
    });

    log('🎉 DEPLOY SUCCESS');

    return res.json({

      success: true,

      message: isOwner
        ? '👑 Owner deploy successful!'
        : appExists
        ? 'Bot updated successfully!'
        : 'Bot deployed successfully!',

      appName: herokuAppName,

      appUrl:
        `https://${herokuAppName}.herokuapp.com`,
    });

  } catch (error) {

    errorLog('DEPLOY FAILED');

    console.log('\n━━━━━━━━ ERROR LOG ━━━━━━━━');

    console.log({
      message: error.message,
      status: error.response?.status,
      data: error.response?.data,
    });

    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    return res.status(500).json({

      success: false,

      error: 'Deployment failed',

      message: error.message,

      status: error.response?.status,

      details:
        error.response?.data || error.message,
    });
  }
});

// ── START SERVER ────────────────────
app.listen(PORT, async () => {

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('🚀 STARK-MD SERVER STARTED');
  console.log(`📡 Port: ${PORT}`);
  console.log(`🌐 http://localhost:${PORT}`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  await validateHeroku();
});
