require('dotenv').config();

const { closeMongoClient } = require('./historyStore');
const { runRadar } = require('./radarRunner');

async function main() {
  try {
    await runRadar();
  } finally {
    await closeMongoClient();
  }
}

main().catch((error) => {
  console.error(`[fatal] ${error.message}`);
  process.exitCode = 1;
});
