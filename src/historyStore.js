const { MongoClient } = require('mongodb');

let clientPromise;
let indexesReadyPromise;

function getMongoClient(mongodbUri) {
  if (!clientPromise) {
    const client = new MongoClient(mongodbUri);
    clientPromise = client.connect().catch((error) => {
      clientPromise = undefined;
      indexesReadyPromise = undefined;
      throw error;
    });
  }

  return clientPromise;
}

async function closeMongoClient() {
  if (!clientPromise) {
    return;
  }

  const activeClientPromise = clientPromise;
  clientPromise = undefined;
  indexesReadyPromise = undefined;

  const client = await activeClientPromise;
  await client.close();
}

async function getHistoryCollection(config) {
  const client = await getMongoClient(config.mongodbUri);
  const collection = client
    .db(config.mongodbDbName)
    .collection(config.mongodbCollectionName);

  if (!indexesReadyPromise) {
    indexesReadyPromise = Promise.all([
      collection.createIndex({ fingerprint: 1 }, { unique: true }),
      collection.createIndex({ createdAt: -1 })
    ]);
  }

  await indexesReadyPromise;
  return collection;
}

async function readHistory(config) {
  const collection = await getHistoryCollection(config);
  const items = await collection
    .find({}, { projection: { _id: 0 } })
    .sort({ createdAt: -1 })
    .limit(config.maxHistoryItems)
    .toArray();

  return {
    updatedAt: items[0]?.createdAt || null,
    items
  };
}

async function readPublicHistory(config, { source, limit, before }) {
  const collection = await getHistoryCollection(config);
  const filter = {};

  if (source) {
    filter.sourceName = source;
  }

  if (before) {
    filter.createdAt = { $lt: before };
  }

  const [itemsWithExtra, sources] = await Promise.all([
    collection
      .find(filter, {
        projection: {
          _id: 0,
          name: 1,
          summary: 1,
          highlight: 1,
          publishedAt: 1,
          sourceUrl: 1,
          sourceName: 1,
          createdAt: 1
        }
      })
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .toArray(),
    collection.distinct('sourceName', { sourceName: { $type: 'string', $ne: '' } })
  ]);

  const hasMore = itemsWithExtra.length > limit;
  const items = itemsWithExtra.slice(0, limit);

  return {
    updatedAt: items[0]?.createdAt || null,
    sources: sources.sort((left, right) => left.localeCompare(right)),
    items,
    nextBefore: hasMore ? items.at(-1)?.createdAt || null : null
  };
}

function createFingerprint(item) {
  return `${item.name || ''}|${item.publishedAt || ''}|${item.sourceUrl || ''}`.trim().toLowerCase();
}

async function appendHistory(config, items) {
  if (!items.length) {
    return readHistory(config);
  }

  const collection = await getHistoryCollection(config);
  const now = new Date().toISOString();

  for (const item of items) {
    const fingerprint = createFingerprint(item);

    if (!fingerprint) {
      continue;
    }

    await collection.updateOne(
      { fingerprint },
      {
        $setOnInsert: {
          fingerprint,
          name: item.name,
          summary: item.summary || '',
          highlight: item.highlight || '',
          publishedAt: item.publishedAt || '',
          sourceUrl: item.sourceUrl,
          sourceName: item.sourceName || '',
          createdAt: now
        }
      },
      { upsert: true }
    );
  }

  const overflowItems = await collection
    .find({}, { projection: { _id: 1 } })
    .sort({ createdAt: -1 })
    .skip(config.maxHistoryItems)
    .toArray();

  if (overflowItems.length) {
    await collection.deleteMany({
      _id: {
        $in: overflowItems.map((item) => item._id)
      }
    });
  }

  return readHistory(config);
}

module.exports = {
  appendHistory,
  closeMongoClient,
  createFingerprint,
  readHistory,
  readPublicHistory
};
