const { handlePublicHistory } = require('../../src/httpHandlers');

module.exports = async function publicHistoryHandler(request, response) {
  await handlePublicHistory(request, response);
};
